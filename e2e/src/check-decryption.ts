// Takes values other contracts have already made public on BSC testnet, decrypts them with
// Zama's live service, and asks the chain's own verifier to judge the proofs. Read-only calls,
// so this needs no BNB. Settling a round relies on exactly this proof.
//
//   node src/check-decryption.ts
import { encodeAbiParameters, parseAbi, parseAbiItem, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { ACL, publicClient, zamaFor } from "./zama.ts";

const KMS_VERIFIER: Address = "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB";
const abi = parseAbi([
  "function verifyDecryptionEIP712KMSSignatures(bytes32[] handles, bytes cleartexts, bytes proof) returns (bool)",
]);
/** The type of an encrypted value is the second-to-last byte of its handle. */
const typeOf = (handle: Hex) => Number.parseInt(handle.slice(-4, -2), 16);
const EBOOL = 0;

const { sdk } = zamaFor(privateKeyToAccount(generatePrivateKey()));

async function accepted(handles: Hex[], cleartexts: Hex, proof: Hex) {
  try {
    const { result } = await publicClient.simulateContract({
      address: KMS_VERIFIER,
      abi,
      functionName: "verifyDecryptionEIP712KMSSignatures",
      args: [handles, cleartexts, proof],
    });
    return result;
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

const latest = await publicClient.getBlockNumber();
const logs = await publicClient.getLogs({
  address: ACL,
  event: parseAbiItem("event AllowedForDecryption(address indexed caller, bytes32[] handlesList)"),
  fromBlock: latest - 9_000n,
  // Leave the newest blocks out: their values may still be computing.
  toBlock: latest - 200n,
});
const handles = [...new Set(logs.flatMap((log) => log.args.handlesList ?? []))].reverse();
const yesNo = handles.find((h) => typeOf(h) === EBOOL);
const number = handles.find((h) => typeOf(h) !== EBOOL);
const samples = [yesNo, number].filter((h) => h !== undefined);
console.log(`${handles.length} public values found, checking ${samples.length}`);
expect("there is something to check", samples.length > 0);
if (!yesNo) console.log("  note: no yes/no value among them, which is the kind a round settles on");

for (const handle of samples) {
  const start = performance.now();
  const { clearValues, abiEncodedClearValues, decryptionProof } = await sdk.decryption.decryptPublicValues([handle]);
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  const value = clearValues[handle]!;
  console.log(`${typeOf(handle) === EBOOL ? "yes/no" : "number"}: decrypted to ${value} in ${seconds}s`);
  expect("the chain accepts the answer", await accepted([handle], abiEncodedClearValues, decryptionProof));
  if (typeof value === "boolean") {
    const encoded = encodeAbiParameters([{ type: "bool" }], [value]);
    expect("the answer is encoded the way NettingHouse encodes it", abiEncodedClearValues === encoded);
  }
  const lie = encodeAbiParameters([{ type: "uint256" }], [BigInt(abiEncodedClearValues) ^ 1n]);
  expect("the chain refuses a different answer", !(await accepted([handle], lie, decryptionProof)));
}

console.log(failures === 0 ? "All good." : `${failures} checks failed.`);
// The SDK's encryption threads would otherwise keep the process alive.
process.exit(failures === 0 ? 0 : 1);
