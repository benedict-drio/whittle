// Encrypts rows with Zama's live testnet service and asks the chain's own verifier to judge
// them. Everything onchain is a read-only call, so this needs no BNB.
//
//   node src/check-encryption.ts [runs]
import { parseAbi, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { publicClient, zamaFor } from "./zama.ts";

const EXECUTOR: Address = "0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08";
const EUINT64 = 5;
const abi = parseAbi([
  "function verifyInput(bytes32 inputHandle, address userAddress, bytes inputProof, uint8 inputType) returns (bytes32)",
]);

const runs = Number(process.argv[2] ?? 1);
// Throwaway accounts: a member, and an address standing in for the contract.
const member = privateKeyToAccount(generatePrivateKey());
const house = privateKeyToAccount(generatePrivateKey()).address;
const stranger = privateKeyToAccount(generatePrivateKey()).address;
const { sdk } = zamaFor(member);

async function accepted(handle: Hex, user: Address, proof: Hex, contract: Address) {
  try {
    const { result } = await publicClient.simulateContract({
      address: EXECUTOR,
      abi,
      functionName: "verifyInput",
      args: [handle, user, proof, EUINT64],
      account: contract,
    });
    return result === handle;
  } catch (error) {
    // Only a revert is the verifier saying no. Anything else is a failed check.
    if (error instanceof Error && error.name === "ContractFunctionExecutionError" && /revert/i.test(error.message)) {
      return false;
    }
    throw error;
  }
}

let failures = 0;
const expect = (label: string, ok: boolean) => {
  if (!ok) failures++;
  console.log(`  ${ok ? "ok  " : "FAIL"} ${label}`);
};

for (const members of [3, 6, 16]) {
  const row = Array.from({ length: 2 * (members - 1) }, (_, i) => ({
    type: "euint64" as const,
    value: i % 2 === 0 ? 0n : BigInt(i) * 1_000_000n,
  }));
  for (let run = 1; run <= runs; run++) {
    const start = performance.now();
    const { encryptedValues, inputProof } = await sdk.encrypt({
      values: row,
      contractAddress: house,
      userAddress: member.address,
    });
    const seconds = ((performance.now() - start) / 1000).toFixed(1);
    console.log(`${members} members, run ${run}: ${row.length} numbers in ${seconds}s, proof ${(inputProof.length - 2) / 2} bytes`);

    const first = encryptedValues[0]!;
    const verdicts = await Promise.all(encryptedValues.map((h) => accepted(h, member.address, inputProof, house)));
    expect("every number has its own handle", new Set(encryptedValues).size === row.length);
    expect("the chain accepts every number", verdicts.length === row.length && verdicts.every(Boolean));
    expect("the chain refuses them from another account", !(await accepted(first, stranger, inputProof, house)));
    expect("the chain refuses them for another contract", !(await accepted(first, member.address, inputProof, stranger)));
  }
}

console.log(failures === 0 ? "All good." : `${failures} checks failed.`);
// The SDK's encryption threads would otherwise keep the process alive.
process.exit(failures === 0 ? 0 : 1);
