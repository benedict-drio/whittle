// A practice round: this browser holds the keys of all five desks. The visitor plays one, and this file plays the others.
// The keys are made here, stay here, and only ever hold test money.
import { concatHex, createWalletClient, http, keccak256, numberToHex, type Abi, type Address, type EIP1193Provider, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { chain, CUSDC, HOUSE, network, PRACTICE, practiceGasPrice, RPC_URL } from "./chain.ts";
import { dollarAbi } from "./dollars.ts";
import { call, isSet, type Round } from "./house.ts";
import { DESKS, EXAMPLE_ROWS } from "./round.ts";
import { PRACTICE_WALLET, Told, use, type Found } from "./wallet.ts";

const KEEP = "whittle.practice.round";
/** Desk D: it owes, it is owed, and it disagrees with desk E about one debt. */
export const HOME = 3;

type Kept = { seed: Hex; round: string };
type Table = { round: string; accounts: readonly PrivateKeyAccount[] };
const deal = ({ seed, round }: Kept): Table => ({
  round,
  accounts: DESKS.map((_, i) => privateKeyToAccount(keccak256(concatHex([seed, numberToHex(i, { size: 1 })])))),
});

const recall = (): Table | undefined => {
  try {
    const kept = localStorage.getItem(KEEP);
    return kept ? deal(JSON.parse(kept) as Kept) : undefined;
  } catch {
    return undefined;
  }
};
const keep = (kept: Kept) => {
  try {
    localStorage.setItem(KEEP, JSON.stringify(kept));
  } catch {
    // Without storage the round still works until this page is closed.
  }
};
export const lastRound = () => recall()?.round;

// ------------------------------------------------------------- the five desks

let table: Table | undefined;
let seat = HOME;
let tell: ((accounts: Address[]) => void) | undefined;

/** Answers the app the way a browser wallet does, but signs with the desk the visitor sits at. */
function practiceWallet({ accounts }: Table): Found {
  const request = async ({ method, params }: { method: string; params?: unknown }): Promise<unknown> => {
    const me = accounts[seat]!;
    switch (method) {
      case "eth_accounts":
      case "eth_requestAccounts":
        return [me.address];
      case "eth_chainId":
        return numberToHex(network.id);
      case "wallet_switchEthereumChain":
        return null;
      case "eth_signTypedData_v4":
        return me.signTypedData(JSON.parse((params as [string, string])[1]));
      case "eth_sendTransaction": {
        const [tx] = params as [{ to: Address; data?: Hex; gas: Hex; gasPrice: Hex }];
        return clientFor(me).sendTransaction({ to: tx.to, data: tx.data, gas: BigInt(tx.gas), gasPrice: BigInt(tx.gasPrice), type: "legacy" });
      }
      default:
        throw Object.assign(new Error(`A practice desk cannot do ${method}`), { code: 4200 });
    }
  };
  return {
    id: PRACTICE_WALLET,
    name: "Practice",
    seats: accounts.map((a) => a.address),
    provider: {
      request,
      on: (event: string, listener: (accounts: Address[]) => void) => void (event === "accountsChanged" && (tell = listener)),
      removeListener: () => void (tell = undefined),
    } as unknown as EIP1193Provider,
    gasPrice: practiceGasPrice,
    // Only the visitor's own desk starts with enough to net and settle. Whoever does it instead gets the money from there.
    refuel: async (to, wei) => {
      const from = accounts.find((a) => a.address !== to && a === accounts[HOME]) ?? accounts.find((a) => a.address !== to)!;
      const hash = await clientFor(from).sendTransaction({ to, value: wei, type: "legacy", gasPrice: await practiceGasPrice() });
      await chain.waitForTransactionReceipt({ hash });
    },
  };
}
const clientFor = (account: PrivateKeyAccount) => createWalletClient({ account, chain: network, transport: http(RPC_URL) });

export function sitAt(desk: number) {
  if (!table) return;
  seat = desk;
  tell?.([table.accounts[desk]!.address]);
}

async function sitDown(next: Table) {
  table = next;
  seat = HOME;
  await use(practiceWallet(next), next.accounts[HOME]!.address);
}

/** Goes back to the round this browser was playing, if there is one. */
export async function resumePractice(): Promise<string | undefined> {
  const kept = recall();
  if (!kept) return undefined;
  await sitDown(kept);
  return kept.round;
}

const REFUSED: Record<string, string> = {
  used: "Today’s practice rounds have all been played. More open at midnight UTC.",
  closed: "Practice rounds are not open yet.",
};

/** Five new desks, with gas and test dollars, and a round open for them. */
export async function startPractice(): Promise<string> {
  const before = recall();
  if (before) void sweep(before).catch(() => {});
  const seed = generatePrivateKey();
  const { accounts } = deal({ seed, round: "" });
  const response = await fetch("/api/practice", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ desks: accounts.map((a) => a.address), player: HOME }),
  }).catch(() => undefined);
  const answer = (await response?.json().catch(() => undefined)) as { round?: string; problem?: string } | undefined;
  if (!answer?.round) throw new Told(REFUSED[answer?.problem ?? ""] ?? "The round did not start. Try again in a moment.");
  const kept = { seed, round: answer.round };
  keep(kept);
  await sitDown(deal(kept));
  return kept.round;
}

// --------------------------------------------------------- playing the others

export type Play = { doing: ReadonlyMap<Address, "Sealing" | "Funding">; stuck: boolean };
let play: Play = { doing: new Map(), stuck: false };
const listeners = new Set<() => void>();
const show = (next: Partial<Play>) => {
  play = { ...play, ...next };
  for (const listener of listeners) listener();
};
const mark = (who: Address, what?: "Sealing" | "Funding") => {
  const doing = new Map(play.doing);
  if (what) doing.set(who, what);
  else doing.delete(who);
  show({ doing });
};
export const playStore = {
  get: () => play,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

async function sendAs(account: PrivateKeyAccount, request: { address: Address; abi: Abi; functionName: string; args: readonly unknown[] }) {
  const [gasPrice, gas] = await Promise.all([practiceGasPrice(), chain.estimateContractGas({ ...request, account })]);
  const hash = await clientFor(account).writeContract({ ...request, type: "legacy", gasPrice, gas: (gas * 13n) / 10n } as never);
  const receipt = await chain.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (receipt.status !== "success") throw new Error("The transaction failed onchain");
}

async function sealFor(desk: number, account: PrivateKeyAccount, id: bigint) {
  const { sealRow } = await import("./zama.ts");
  const { owes, owed } = EXAMPLE_ROWS[desk]!;
  const row = await sealRow([...owes, ...owed], { member: account.address, house: HOUSE! });
  await sendAs(account, call("seal", id, row.handles.slice(0, owes.length), row.handles.slice(owes.length), row.proof));
}

async function fundFor(account: PrivateKeyAccount, round: Round) {
  await sendAs(account, { address: CUSDC, abi: dollarAbi, functionName: "setOperator", args: [HOUSE!, round.fundBy] });
  await sendAs(account, call("fund", round.id));
}

/** Steps already taken here. The page may still be showing the round from before them. */
const taken = new Set<string>();
let playing = false;

/** Takes the next step for every desk but the visitor's. Safe to call often: it does each step once. */
export async function playOthers(round: Round, refresh: () => Promise<void>) {
  const at = table;
  if (!at || at.round !== String(round.id) || playing || play.stuck) return;
  const step = round.phase === "Open" && round.now <= round.sealBy ? "Sealing" : round.phase === "Funding" && round.now <= round.fundBy ? "Funding" : undefined;
  const over = (round.phase === "Settled" || round.phase === "Cancelled") && round.desks.every((d) => d.released || !isSet(d.deposited));
  const todo = step ? at.accounts.flatMap((account, desk) => {
    const seen = round.desks[desk]!;
    const done = desk === HOME || (step === "Sealing" ? seen.isSealed : seen.hasFunded || !seen.isSealed) || taken.has(step + account.address);
    return done ? [] : [{ account, desk }];
  }) : [];
  if (!over && todo.length === 0) return;
  playing = true;
  try {
    // One tab at a time: two would send the same transactions.
    await navigator.locks.request(KEEP, { ifAvailable: true }, async (lock) => {
      if (!lock) return;
      if (over) return sweep(at);
      const results = await Promise.allSettled(
        todo.map(async ({ account, desk }) => {
          mark(account.address, step);
          try {
            await (step === "Sealing" ? sealFor(desk, account, round.id) : fundFor(account, round));
            taken.add(step + account.address);
            await refresh();
          } finally {
            mark(account.address);
          }
        }),
      );
      const failed = results.find((r) => r.status === "rejected");
      if (failed) {
        console.warn(failed.reason);
        show({ stuck: true });
      }
    });
  } finally {
    playing = false;
  }
}
export const tryAgain = () => show({ stuck: false });

/** Sends the gas money that was not used back, so somebody else can play. */
async function sweep({ round, accounts }: Table) {
  if (!PRACTICE || taken.has(`Sweeping${round}`)) return;
  taken.add(`Sweeping${round}`);
  const gasPrice = await practiceGasPrice();
  await Promise.allSettled(
    accounts.map(async (account) => {
      const [balance, gas] = await Promise.all([chain.getBalance({ address: account.address }), chain.estimateGas({ account, to: PRACTICE, value: 1n })]);
      const left = balance - gas * gasPrice;
      if (left > gas * gasPrice) await clientFor(account).sendTransaction({ to: PRACTICE!, value: left, gas, gasPrice, type: "legacy" });
    }),
  );
}
