import { parseAbi, zeroHash, type Address, type Hex } from "viem";
import { chain, HOUSE } from "./chain.ts";

/** The parts of NettingHouse the app uses. e2e/src/check-abi.ts compares them with the built contract. */
export const houseAbi = parseAbi([
  "struct Round { uint8 phase; bool publishTotals; uint8 sealedCount; uint8 fundedCount; uint8 cursor; uint40 sealBy; uint40 fundBy; uint32 fundWindow; bytes32 gross; bytes32 moved; bytes32 outcome; }",
  "struct Seat { bool isSealed; bool hasFunded; bool released; bytes32 owes; bytes32 owed; bytes32 toPay; bytes32 toReceive; bytes32 deposited; bytes32 fullyFunded; }",
  "function open(address[] members, uint32 sealWindow, uint32 fundWindow, bool publishTotals) returns (uint256)",
  "function seal(uint256 roundId, bytes32[] owes, bytes32[] owed, bytes inputProof)",
  "function net(uint256 roundId, uint256 maxSteps)",
  "function fund(uint256 roundId)",
  "function requestOutcome(uint256 roundId)",
  "function settle(uint256 roundId, bytes decryptionProof)",
  "function cancel(uint256 roundId)",
  "function release(uint256 roundId, address member)",
  "function round(uint256 roundId) view returns (Round)",
  "function membersOf(uint256 roundId) view returns (address[])",
  "function seatOf(uint256 roundId, address member) view returns (Seat)",
  "function matchOf(uint256 roundId, address debtor, address creditor) view returns (bytes32)",
  "event RoundOpened(uint256 indexed roundId, address indexed openedBy, address[] members, uint40 sealBy)",
  "error WrongPhase(uint8 current)",
  "error BadMemberCount(uint256 count)",
  "error BadMember(address member)",
  "error NotAMember(address caller)",
  "error DidNotSeal(address member)",
  "error TooEarly()",
  "error TooLate()",
  "error NothingToDo()",
  "error NotEveryoneFunded()",
  "error AlreadyReleased(address member)",
]);

export const MIN_MEMBERS = 3;
export const MAX_MEMBERS = 16;
export const MIN_FOR_TOTALS = 5;
/** SETTLE_GRACE in the contract: how long a fully funded round can still settle before anyone may cancel it. */
export const SETTLE_GRACE = 15 * 60;
export const PHASES = ["None", "Open", "Netting", "Funding", "Settled", "Cancelled"] as const;

/** A desk's seat. The amounts are references to encrypted numbers, never the numbers. */
export type Desk = {
  address: Address;
  isSealed: boolean;
  hasFunded: boolean;
  released: boolean;
  owes: Hex;
  owed: Hex;
  toPay: Hex;
  toReceive: Hex;
  deposited: Hex;
  fullyFunded: Hex;
};
export type Round = {
  id: bigint;
  phase: (typeof PHASES)[number];
  publishTotals: boolean;
  cursor: number;
  sealBy: number;
  fundBy: number;
  gross: Hex;
  moved: Hex;
  outcome: Hex;
  desks: readonly Desk[];
  /** The chain's clock, which is the one the deadlines follow. */
  now: number;
};

/** An encrypted value the contract has not written yet. */
export const isSet = (handle: Hex) => handle !== zeroHash;
/** Who still has money coming. A desk whose payment never arrived has nothing to get back. */
export const unpaid = (round: Round): Desk[] =>
  round.desks.filter((d) => !d.released && isSet(round.phase === "Settled" ? d.toReceive : d.deposited));
/** Settled or cancelled, with all the money sent on. */
export const isOver = (round: Round) => (round.phase === "Settled" || round.phase === "Cancelled") && unpaid(round).length === 0;
export const call = (functionName: string, ...args: readonly unknown[]) => ({ address: HOUSE!, abi: houseAbi, functionName, args });

export async function readRound(id: bigint): Promise<Round | null> {
  const at = { address: HOUSE!, abi: houseAbi } as const;
  const [round, members, block] = await Promise.all([
    chain.readContract({ ...at, functionName: "round", args: [id] }),
    chain.readContract({ ...at, functionName: "membersOf", args: [id] }),
    chain.getBlock(),
  ]);
  if (members.length === 0) return null;
  const seats = await Promise.all(members.map((m) => chain.readContract({ ...at, functionName: "seatOf", args: [id, m] })));
  return {
    id,
    phase: PHASES[round.phase]!,
    publishTotals: round.publishTotals,
    cursor: round.cursor,
    sealBy: Number(round.sealBy),
    fundBy: Number(round.fundBy),
    gross: round.gross,
    moved: round.moved,
    outcome: round.outcome,
    desks: members.map((address, i) => ({ address, ...seats[i]! })),
    now: Number(block.timestamp),
  };
}
