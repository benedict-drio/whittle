// Encryption, done in the browser. The numbers never leave this page; what Zama and the chain get is
// the encrypted version and a proof that it is well formed.
import type { ZamaSDK } from "@zama-fhe/sdk";
import { parseAbi, type Address, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { chain, EXECUTOR, RPC_URL } from "./chain.ts";

export type SealedRow = { handles: Hex[]; proof: Hex };
/** Whose row it is, and the contract it is for. The encryption is useless to anyone else, or anywhere else. */
export type Binding = { member: Address; house: Address };

let started: Promise<ZamaSDK> | undefined;

/** Loads Zama's library and public key, about 8 MB, once. Call it early: it is most of the wait. */
export function warmUp(): Promise<ZamaSDK> {
  started ??= loadPatiently().catch((error) => {
    started = undefined;
    throw error;
  });
  return started;
}

/** One dropped connection in 8 MB is common, so it is worth two more tries before saying so. */
async function loadPatiently(tries = 3): Promise<ZamaSDK> {
  try {
    return await load();
  } catch (error) {
    if (tries <= 1) throw error;
    await new Promise((done) => setTimeout(done, 1_000));
    return loadPatiently(tries - 1);
  }
}

async function load() {
  const [{ ZamaSDK, MemoryStorage, createConfig }, { ViemProvider }, { web }, { bscTestnet: preset }] = await Promise.all([
    import("@zama-fhe/sdk"),
    import("@zama-fhe/sdk/viem"),
    import("@zama-fhe/sdk/web"),
    import("@zama-fhe/sdk/chains"),
  ]);
  const sdk = new ZamaSDK(
    createConfig({
      chains: [{ ...preset, network: RPC_URL }],
      provider: new ViemProvider({ publicClient: chain }),
      storage: new MemoryStorage(),
      // The worker is a large file. Its ten-second default is too short for a slow connection.
      relayers: { [bscTestnet.id]: web({ timeout: 180_000, offloadTimeouts: { spawn: 120_000 } }) },
      telemetry: false,
    }),
  );
  await sdk.relayer.fetchFheEncryptionKeyBytes();
  return sdk;
}

/** Encrypts one desk's row under a single proof. */
export async function sealRow(row: readonly bigint[], { member, house }: Binding): Promise<SealedRow> {
  const sdk = await warmUp();
  const { encryptedValues, inputProof } = await sdk.encrypt({
    values: row.map((value) => ({ type: "euint64" as const, value })),
    contractAddress: house,
    userAddress: member,
  });
  return { handles: [...encryptedValues], proof: inputProof };
}

const verifier = parseAbi([
  "function verifyInput(bytes32 inputHandle, address userAddress, bytes inputProof, uint8 inputType) returns (bytes32)",
]);
const EUINT64 = 5;

/** Asks the verifier on BSC testnet to judge a sealed row, the way our contract would. Reading is free, so no wallet. */
export async function chainAccepts({ handles, proof }: SealedRow, { member, house }: Binding): Promise<boolean> {
  const verdicts = await Promise.all(
    handles.map(async (handle) => {
      try {
        const { result } = await chain.simulateContract({
          address: EXECUTOR,
          abi: verifier,
          functionName: "verifyInput",
          args: [handle, member, proof, EUINT64],
          account: house,
        });
        return result === handle;
      } catch (error) {
        // Only a revert is the verifier saying no. Anything else means nobody answered.
        if (error instanceof Error && error.name === "ContractFunctionExecutionError" && /revert/i.test(error.message)) return false;
        throw error;
      }
    }),
  );
  return verdicts.every(Boolean);
}
