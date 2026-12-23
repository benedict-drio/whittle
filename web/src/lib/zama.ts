// Zama's library in the browser. Encryption: the numbers never leave this page, only the encrypted version and a proof
// that it is well formed. Decryption: a desk signs once to read its own numbers, and they are opened here.
import type { ZamaSDK } from "@zama-fhe/sdk";
import { parseAbi, type Account, type Address, type Chain, type Hex, type Transport, type WalletClient } from "viem";
import { chain, EXECUTOR, zamaNetwork } from "./chain.ts";

export type SealedRow = { handles: Hex[]; proof: Hex };
/** Whose row it is, and the contract it is for. The encryption is useless to anyone else, or anywhere else. */
export type Binding = { member: Address; house: Address };

let started: Promise<ZamaSDK> | undefined;

/** Loads Zama's library and public key, about 8 MB, once. Call it early: it is most of the wait. */
export function warmUp(): Promise<ZamaSDK> {
  started ??= patiently(async () => {
    const sdk = await load();
    await sdk.relayer.fetchFheEncryptionKeyBytes();
    return sdk;
  }).catch((error) => {
    started = undefined;
    throw error;
  });
  return started;
}

/** One dropped connection in 8 MB is common, so it is worth two more tries before saying so. */
async function patiently<T>(attempt: () => Promise<T>, tries = 3): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (tries <= 1) throw error;
    await new Promise((done) => setTimeout(done, 1_000));
    return patiently(attempt, tries - 1);
  }
}

async function load(wallet?: WalletClient<Transport, Chain, Account>) {
  const [{ ZamaSDK, MemoryStorage, createConfig }, { ViemProvider, ViemSigner }, settings] = await Promise.all([
    import("@zama-fhe/sdk"),
    import("@zama-fhe/sdk/viem"),
    zamaNetwork(),
  ]);
  return new ZamaSDK(
    createConfig({
      ...settings,
      provider: new ViemProvider({ publicClient: chain }),
      ...(wallet && { signer: new ViemSigner({ walletClient: wallet }) }),
      // In memory only: closing the page forgets the key that opens a desk's numbers, and the numbers.
      storage: new MemoryStorage(),
      telemetry: false,
    }),
  );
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

/** Zama computes a little behind the chain, so a fresh number may need a moment before it can be read. */
async function whenReady<T>(attempt: () => Promise<T>): Promise<T> {
  const giveUp = Date.now() + 120_000;
  for (;;) {
    try {
      return await attempt();
    } catch (error) {
      if (Date.now() > giveUp) throw error;
      console.info("Not readable yet, trying again.", error);
      await new Promise((done) => setTimeout(done, 3_000));
    }
  }
}

let reader: { account: Address; sdk: Promise<ZamaSDK> } | undefined;

/** Reads numbers only this desk may read. The first time, the wallet asks for a signature. It costs nothing. */
export async function readMine(
  wallet: WalletClient<Transport, Chain, Account>,
  sources: readonly Address[],
  wanted: readonly { encryptedValue: Hex; contractAddress: Address }[],
  signed: () => void,
): Promise<(handle: Hex) => bigint | boolean> {
  const account = wallet.account.address;
  if (reader?.account !== account) reader = { account, sdk: patiently(() => load(wallet)) };
  const mine = reader;
  const sdk = await mine.sdk.catch((error) => {
    if (reader === mine) reader = undefined;
    throw error;
  });
  await sdk.permits.grantPermit([...sources]);
  signed();
  const values = await whenReady(() => sdk.decryption.decryptValues([...wanted]));
  return (handle) => values[handle] as bigint | boolean;
}

let onlooker: Promise<ZamaSDK> | undefined;
const watch = () =>
  (onlooker ??= patiently(() => load()).catch((error) => {
    onlooker = undefined;
    throw error;
  }));

/** Reads one public yes or no, with the proof the contract asks for. */
export async function readAnswer(handle: Hex): Promise<{ yes: boolean; proof: Hex }> {
  const sdk = await watch();
  const { clearValues, decryptionProof } = await whenReady(() => sdk.decryption.decryptPublicValues([handle]));
  return { yes: clearValues[handle] === true, proof: decryptionProof };
}

/** Reads amounts the round agreed to publish. */
export async function readPublished(handles: readonly Hex[]): Promise<bigint[]> {
  const sdk = await watch();
  const values = await whenReady(() => sdk.decryption.decryptPublicValues([...handles], { proof: false }));
  return handles.map((handle) => values[handle] as bigint);
}
