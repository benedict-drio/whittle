// One browser wallet, found the standard way (EIP-6963). Or a practice wallet, which holds all five desks (practice.ts).
import {
  BaseError,
  ContractFunctionRevertedError,
  createWalletClient,
  custom,
  getAddress,
  HttpRequestError,
  InsufficientFundsError,
  TimeoutError,
  type Abi,
  type Address,
  type EIP1193Provider,
  type TransactionReceipt,
} from "viem";
import { chain, EXPLORER, network, RPC_URL } from "./chain.ts";

export type Found = {
  id: string;
  name: string;
  icon?: string;
  provider: EIP1193Provider;
  /** Practice only: the desks this browser plays, in order. */
  seats?: readonly Address[];
  /** Practice only: brings gas money over from another desk. */
  refuel?: (to: Address, wei: bigint) => Promise<void>;
  /** Practice only: what its desks pay for gas. */
  gasPrice?: () => Promise<bigint>;
};
export type Wallet = { found: readonly Found[]; name?: string; account?: Address; rightChain: boolean; seats?: readonly Address[] };

const RABBY = "io.rabby";
const REMEMBER = "whittle.wallet";
export const PRACTICE_WALLET = "whittle.practice";
const CHAIN_HEX = `0x${network.id.toString(16)}` as const;

let state: Wallet = { found: [], rightChain: false };
let active: Found | undefined;
let unwatch = () => {};
const listeners = new Set<() => void>();
const set = (next: Partial<Wallet>) => {
  state = { ...state, ...next };
  for (const tell of listeners) tell();
};

export const walletStore = {
  get: () => state,
  server: ((empty: Wallet) => () => empty)(state),
  subscribe(tell: () => void) {
    if (listeners.size === 0) discover();
    listeners.add(tell);
    return () => void listeners.delete(tell);
  },
};

let looking = false;
function discover() {
  if (looking) return;
  looking = true;
  addEventListener("eip6963:announceProvider", (event) => {
    const { info, provider } = (event as CustomEvent).detail as {
      info: { rdns: string; name: string; icon: string };
      provider: EIP1193Provider;
    };
    if (state.found.some((w) => w.id === info.rdns)) return;
    const wallet = { id: info.rdns, name: info.name, icon: info.icon, provider };
    // Rabby first: it is the wallet this app is tested with.
    set({ found: [...state.found, wallet].sort((a, b) => Number(b.id === RABBY) - Number(a.id === RABBY)) });
    if (!active && recall() === wallet.id) void resume(wallet);
  });
  dispatchEvent(new Event("eip6963:requestProvider"));
  if (recall() === PRACTICE_WALLET) void import("./practice.ts").then(async ({ resumePractice }) => void (active || (await resumePractice())));
}

const recall = () => {
  try {
    return localStorage.getItem(REMEMBER);
  } catch {
    return null;
  }
};
const remember = (id: string | undefined) => {
  try {
    if (id) localStorage.setItem(REMEMBER, id);
    else localStorage.removeItem(REMEMBER);
  } catch {
    // Private windows may refuse storage. The wallet still works, it just is not remembered.
  }
};

async function resume(wallet: Found) {
  // eth_accounts answers without opening the wallet, and is empty if permission was taken back.
  const [first] = await wallet.provider.request({ method: "eth_accounts" }).catch(() => []);
  if (first && !active) await use(wallet, first);
}

export async function use(wallet: Found, account: Address) {
  unwatch();
  active = wallet;
  // Wallets differ in letter case, and contract reads come back in mixed case. Keep one form.
  const accounts = (list: readonly Address[]) => (list[0] ? set({ account: getAddress(list[0]) }) : forget());
  const chainId = (id: string) => set({ rightChain: Number(id) === network.id });
  wallet.provider.on("accountsChanged", accounts);
  wallet.provider.on("chainChanged", chainId);
  unwatch = () => {
    wallet.provider.removeListener("accountsChanged", accounts);
    wallet.provider.removeListener("chainChanged", chainId);
  };
  remember(wallet.id);
  const id = await wallet.provider.request({ method: "eth_chainId" });
  set({ name: wallet.name, account: getAddress(account), rightChain: Number(id) === network.id, seats: wallet.seats });
}

export function forget() {
  unwatch();
  unwatch = () => {};
  active = undefined;
  remember(undefined);
  set({ name: undefined, account: undefined, rightChain: false, seats: undefined });
}

export async function connect(wallet: Found) {
  const [first] = await wallet.provider.request({ method: "eth_requestAccounts" });
  if (!first) throw new Error("The wallet shared no account");
  await use(wallet, first);
  if (!state.rightChain) await switchChain();
}

export async function switchChain() {
  const provider = active!.provider;
  const go = () => provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CHAIN_HEX }] });
  try {
    await go();
  } catch (error) {
    // 4902 means the wallet does not know this chain. Rabby says so with -32603 and a sentence instead.
    const { code, message = "" } = error as { code?: number; message?: string };
    if (code !== 4902 && !/unrecognized chain|wallet_addEthereumChain|adding the chain/i.test(message)) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        { chainId: CHAIN_HEX, chainName: network.name, nativeCurrency: network.nativeCurrency, rpcUrls: [RPC_URL], blockExplorerUrls: [EXPLORER] },
      ],
    });
    await go();
  }
  const id = await provider.request({ method: "eth_chainId" });
  set({ rightChain: Number(id) === network.id });
}

/** Says what is about to happen. With a real wallet it has to be confirmed there; a practice desk signs by itself. */
export const asking = (what: string) => (state.seats ? what : `Confirm in your wallet: ${what[0]!.toLowerCase()}${what.slice(1)}`);

/** Something went wrong that the page can already say in words. */
export class Told extends Error {}

/** For signing, and for the library that asks for signatures. Sending goes through `send`. */
export function walletClient() {
  if (!active || !state.account) throw new Told("Your wallet is no longer connected. Connect it and try again.");
  return createWalletClient({ account: state.account, chain: network, transport: custom(active.provider) });
}

type Call = { address: Address; abi: Abi; functionName: string; args: readonly unknown[] };
/** Some chains cap one transaction near 16.7 million gas (EIP-7825). This stays well under it. */
const GAS_LIMIT = 12_000_000n;

/** The largest `n` whose call fits in one transaction. Zama limits how much encrypted work one may do. */
export async function largest(most: number, make: (n: number) => Call): Promise<number> {
  for (let n = most; n > 1; n = Math.ceil(n / 2)) {
    const gas = await chain.estimateContractGas({ ...make(n), account: state.account }).catch((error: unknown) => {
      // Only a refusal means it was too much. No answer says nothing about size, and shrinking would cost more confirmations.
      if (error instanceof BaseError && error.walk((e) => e instanceof HttpRequestError || e instanceof TimeoutError)) throw error;
      return undefined;
    });
    if (gas !== undefined && gas <= GAS_LIMIT) return n;
  }
  return 1;
}

let queue: Promise<unknown> = Promise.resolve();

/** Sends one contract call and waits for it. One at a time: two at once would take the same nonce. */
export function send(call: Call): Promise<TransactionReceipt> {
  const run = async () => {
    const wallet = walletClient();
    const account = wallet.account.address;
    if (!state.rightChain) await switchChain();
    // Simulating first turns a refusal into a named error before the wallet opens.
    const { request } = await chain.simulateContract({ ...call, account });
    // Some wallets offer several times what this chain charges, so name the price: today's, and a fifth more.
    const [gasPrice, gas, balance] = await Promise.all([active?.gasPrice?.() ?? chain.getGasPrice().then((price) => (price * 12n) / 10n), chain.estimateContractGas({ ...call, account }), chain.getBalance({ address: account })]);
    // What a step costs depends on what other desks did in the same block, so an exact estimate can fall short.
    const limit = (gas * 13n) / 10n;
    if (balance < limit * gasPrice && active?.refuel) await active.refuel(account, limit * gasPrice * 2n - balance);
    else if (balance < limit * gasPrice) throw new Told("This wallet needs a little test BNB for the network fee.");
    const hash = await wallet.writeContract({ ...request, type: "legacy", gasPrice, gas: limit } as Parameters<typeof wallet.writeContract>[0]);
    const receipt = await chain.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (receipt.status !== "success") throw new Error("The transaction failed onchain");
    return receipt;
  };
  const result = queue.then(run, run);
  queue = result.catch(() => {});
  return result;
}

const REFUSALS: Record<string, string> = {
  WrongPhase: "This round has moved past that step.",
  TooLate: "The time for that step has run out.",
  NotAMember: "This wallet is not in the round. Switch to an account that is.",
  DidNotSeal: "This desk did not seal in time, so it was left out of the round.",
  TooEarly: "It is too early for that step.",
  NotEveryoneFunded: "Not every desk has funded yet.",
  AlreadyReleased: "That desk has already been paid out.",
  BadMember: "One of those addresses cannot take part, or is listed twice.",
  BadMemberCount: "A round needs between 3 and 16 desks.",
};

/** What went wrong, and what to do about it, in words. */
export function explain(error: unknown): string {
  const chainOf = (e: unknown): unknown[] => (e && typeof e === "object" ? [e, ...chainOf((e as { cause?: unknown }).cause)] : []);
  const codes = chainOf(error).map((e) => (e as { code?: unknown }).code);
  if (codes.includes(4001) || (error instanceof Error && error.name === "SigningRejectedError")) return "You declined it in your wallet. Nothing was sent.";
  if (codes.includes(4100)) return "Your wallet is refusing this site. MetaMask does this to many vercel.app addresses. Rabby works.";
  if (codes.includes(-32002)) return "Your wallet already has a request open. Finish it there first.";
  if (error instanceof Told) return error.message;
  if (error instanceof BaseError) {
    const refusal = error.walk((e) => e instanceof ContractFunctionRevertedError);
    const name = refusal instanceof ContractFunctionRevertedError ? refusal.data?.errorName : undefined;
    if (name && REFUSALS[name]) return REFUSALS[name];
    if (error.walk((e) => e instanceof InsufficientFundsError)) return "This wallet needs a little test BNB for the network fee.";
  }
  console.warn(error);
  return "The network did not answer. Check your connection and try again.";
}
