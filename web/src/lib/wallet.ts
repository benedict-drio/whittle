// One browser wallet, found the standard way (EIP-6963), on BSC testnet.
import {
  BaseError,
  ContractFunctionRevertedError,
  createWalletClient,
  custom,
  getAddress,
  InsufficientFundsError,
  type Abi,
  type Address,
  type EIP1193Provider,
  type TransactionReceipt,
} from "viem";
import { bscTestnet } from "viem/chains";
import { chain, EXPLORER, RPC_URL } from "./chain.ts";

export type Found = { id: string; name: string; icon?: string; provider: EIP1193Provider };
export type Wallet = { found: readonly Found[]; name?: string; account?: Address; rightChain: boolean };

const RABBY = "io.rabby";
const REMEMBER = "whittle.wallet";
const CHAIN_HEX = `0x${bscTestnet.id.toString(16)}` as const;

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

async function use(wallet: Found, account: Address) {
  unwatch();
  active = wallet;
  // Wallets differ in letter case, and contract reads come back in mixed case. Keep one form.
  const accounts = (list: readonly Address[]) => (list[0] ? set({ account: getAddress(list[0]) }) : forget());
  const chainId = (id: string) => set({ rightChain: Number(id) === bscTestnet.id });
  wallet.provider.on("accountsChanged", accounts);
  wallet.provider.on("chainChanged", chainId);
  unwatch = () => {
    wallet.provider.removeListener("accountsChanged", accounts);
    wallet.provider.removeListener("chainChanged", chainId);
  };
  remember(wallet.id);
  const id = await wallet.provider.request({ method: "eth_chainId" });
  set({ name: wallet.name, account: getAddress(account), rightChain: Number(id) === bscTestnet.id });
}

export function forget() {
  unwatch();
  unwatch = () => {};
  active = undefined;
  remember(undefined);
  set({ name: undefined, account: undefined, rightChain: false });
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
        { chainId: CHAIN_HEX, chainName: "BNB Smart Chain Testnet", nativeCurrency: bscTestnet.nativeCurrency, rpcUrls: [RPC_URL], blockExplorerUrls: [EXPLORER] },
      ],
    });
    await go();
  }
  const id = await provider.request({ method: "eth_chainId" });
  set({ rightChain: Number(id) === bscTestnet.id });
}

class NoGas extends Error {}

let queue: Promise<unknown> = Promise.resolve();

/** Sends one contract call and waits for it. One at a time: two at once would take the same nonce. */
export function send(call: { address: Address; abi: Abi; functionName: string; args: readonly unknown[] }): Promise<TransactionReceipt> {
  const run = async () => {
    const account = state.account;
    if (!active || !account) throw new Error("No wallet is connected");
    if (!state.rightChain) await switchChain();
    // Simulating first turns a refusal into a named error before the wallet opens.
    const { request } = await chain.simulateContract({ ...call, account });
    // Some wallets offer several times what this chain charges, so name the price: today's, and a fifth more.
    const [price, gas, balance] = await Promise.all([chain.getGasPrice(), chain.estimateContractGas({ ...call, account }), chain.getBalance({ address: account })]);
    const gasPrice = (price * 12n) / 10n;
    if (balance < gas * gasPrice) throw new NoGas();
    const wallet = createWalletClient({ account, chain: bscTestnet, transport: custom(active.provider) });
    const hash = await wallet.writeContract({ ...request, type: "legacy", gasPrice } as Parameters<typeof wallet.writeContract>[0]);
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
  BadMember: "One of those addresses cannot take part, or is listed twice.",
  BadMemberCount: "A round needs between 3 and 16 members.",
};

/** What went wrong, and what to do about it, in words. */
export function explain(error: unknown): string {
  const chainOf = (e: unknown): unknown[] => (e && typeof e === "object" ? [e, ...chainOf((e as { cause?: unknown }).cause)] : []);
  const codes = chainOf(error).map((e) => (e as { code?: unknown }).code);
  if (codes.includes(4001)) return "You declined it in your wallet. Nothing was sent.";
  if (codes.includes(4100)) return "Your wallet is refusing this site. MetaMask does this to many vercel.app addresses. Rabby works.";
  if (codes.includes(-32002)) return "Your wallet already has a request open. Finish it there first.";
  const noGas = "This wallet needs a little test BNB for the network fee.";
  if (error instanceof NoGas) return noGas;
  if (error instanceof BaseError) {
    const refusal = error.walk((e) => e instanceof ContractFunctionRevertedError);
    const name = refusal instanceof ContractFunctionRevertedError ? refusal.data?.errorName : undefined;
    if (name && REFUSALS[name]) return REFUSALS[name];
    if (error.walk((e) => e instanceof InsufficientFundsError)) return noGas;
  }
  console.warn(error);
  return "BSC testnet did not answer. Check your connection and try again.";
}
