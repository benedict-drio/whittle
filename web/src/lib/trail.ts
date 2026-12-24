import { parseAbi, parseEventLogs, type Hex } from "viem";
import { chain, HOUSE } from "./chain.ts";

const events = parseAbi([
  "event RoundOpened(uint256 indexed roundId, address indexed openedBy, address[] members, uint40 sealBy)",
  "event RowSealed(uint256 indexed roundId, address indexed member)",
  "event NettingStarted(uint256 indexed roundId, uint256 sealedCount)",
  "event FundingStarted(uint256 indexed roundId, uint40 fundBy)",
  "event Funded(uint256 indexed roundId, address indexed member)",
  "event OutcomeRequested(uint256 indexed roundId, bytes32 handle)",
  "event RoundSettled(uint256 indexed roundId)",
  "event RoundCancelled(uint256 indexed roundId)",
  "event Released(uint256 indexed roundId, address indexed member)",
]);

const STEPS: readonly (readonly [step: string, ...events: string[]])[] = [
  ["Open", "RoundOpened"],
  ["Seal", "RowSealed"],
  ["Net", "NettingStarted", "FundingStarted"],
  ["Fund", "Funded"],
  ["Ask if everyone paid", "OutcomeRequested"],
  ["Settle", "RoundSettled"],
  ["Cancel", "RoundCancelled"],
  ["Pay out", "Released"],
];

export type Happened = readonly (readonly [event: string, transaction: Hex])[];
export type Trail = readonly { step: string; transactions: readonly Hex[] }[];

/** A round's transactions, step by step. One transaction can do several things, and is listed once for each step. */
export function byStep(happened: Happened): Trail {
  return STEPS.map(([step, ...names]) => ({
    step,
    transactions: [...new Set(happened.filter(([event]) => names.includes(event)).map(([, transaction]) => transaction))],
  })).filter(({ transactions }) => transactions.length > 0);
}

/** The most blocks our node searches at once is 10,000, a little over an hour. */
const SEARCHED = 9_500n;

/** The round's events so far, oldest first. */
async function readEvents(roundId: bigint) {
  const toBlock = await chain.getBlockNumber({ cacheTime: 0 });
  const logs = await chain.getLogs({ address: HOUSE!, fromBlock: toBlock > SEARCHED ? toBlock - SEARCHED : 0n, toBlock });
  return parseEventLogs({ abi: events, logs }).filter((log) => log.args.roundId === roundId);
}

/** Whether these events reach back to the round's start and on to its last payment. */
export const isWhole = (names: readonly string[], paidOut: number) => names[0] === "RoundOpened" && names.filter((name) => name === "Released").length >= paidOut;

/**
 * Reads a finished round's transactions. Null when it opened too long ago to find all of them. A node can know that the
 * money went out a few seconds before it lists the event, so this asks again until every payment is there.
 */
export async function readTrail(roundId: bigint, paidOut: number): Promise<Trail | null> {
  for (let tries = 0; tries < 6; tries++) {
    if (tries) await new Promise((done) => setTimeout(done, 3_000));
    const mine = await readEvents(roundId);
    if (mine.length > 0 && mine[0]!.eventName !== "RoundOpened") return null;
    if (isWhole(mine.map((log) => log.eventName), paidOut)) return byStep(mine.map((log) => [log.eventName, log.transactionHash]));
    if (mine.length === 0) return null;
  }
  return null;
}
