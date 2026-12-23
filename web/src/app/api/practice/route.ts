// Starts a practice round for a visitor with no wallet. The key here can do nothing else, and only so often a day:
// PracticeTable enforces both onchain.
import { BaseError, ContractFunctionRevertedError, createWalletClient, getAddress, http, isAddress, parseAbi, parseEventLogs, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { chain, network, PRACTICE, RPC_URL } from "../../../lib/chain.ts";

export const maxDuration = 60;

const abi = parseAbi([
  "function start(address[] desks, uint256 player) returns (uint256)",
  "event PracticeStarted(uint256 indexed roundId)",
  "error NoneLeftToday()",
]);
const no = (problem: "closed" | "used" | "busy" | "bad", status: number) => Response.json({ problem }, { status });

function readDesks(body: unknown): { desks: Address[]; player: number } | undefined {
  const { desks, player } = (body ?? {}) as { desks?: unknown; player?: unknown };
  if (!Array.isArray(desks) || desks.length !== 5 || !desks.every((d) => typeof d === "string" && isAddress(d))) return undefined;
  if (typeof player !== "number" || !Number.isInteger(player) || player < 0 || player > 4) return undefined;
  const all = desks.map((d: string) => getAddress(d));
  return new Set(all).size === 5 ? { desks: all, player } : undefined;
}

/** Visitors who arrive together take turns, so that each transaction gets its own number. */
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(send: () => Promise<T>): Promise<T> => {
  const mine = turn.then(send, send);
  turn = mine.catch(() => {});
  return mine;
};

export async function POST(request: Request) {
  const key = process.env.PRACTICE_HOST_KEY;
  if (!PRACTICE || !key) return no("closed", 503);
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return no("bad", 403);
  const asked = readDesks(await request.json().catch(() => undefined));
  if (!asked) return no("bad", 400);

  const account = privateKeyToAccount(key as Hex);
  const wallet = createWalletClient({ account, chain: network, transport: http(RPC_URL) });
  const start = { address: PRACTICE, abi, functionName: "start", args: [asked.desks, BigInt(asked.player)], account } as const;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const hash = await inTurn(async () => {
        const [gas, price, nonce] = await Promise.all([
          chain.estimateContractGas(start),
          chain.getGasPrice(),
          chain.getTransactionCount({ address: account.address, blockTag: "pending" }),
        ]);
        return wallet.writeContract({ ...start, nonce, type: "legacy", gas: (gas * 13n) / 10n, gasPrice: (price * 12n) / 10n });
      });
      const receipt = await chain.waitForTransactionReceipt({ hash, timeout: 45_000 });
      const [started] = parseEventLogs({ abi, logs: receipt.logs, eventName: "PracticeStarted" });
      if (started) return Response.json({ round: String(started.args.roundId) });
      console.error(`Practice round not started: ${hash} ${receipt.status}, ${receipt.gasUsed} gas`);
      return no("busy", 503);
    } catch (error) {
      const refusal = error instanceof BaseError ? error.walk((e) => e instanceof ContractFunctionRevertedError) : undefined;
      if (refusal instanceof ContractFunctionRevertedError && refusal.data?.errorName === "NoneLeftToday") return no("used", 429);
      // Another copy of this server may have taken the same transaction number. Only that is worth another try.
      if (!/nonce|underpriced|already known/i.test(String(error))) {
        console.error(error);
        return no("busy", 503);
      }
      await new Promise((done) => setTimeout(done, 400 * (attempt + 1)));
    }
  }
  return no("busy", 503);
}
