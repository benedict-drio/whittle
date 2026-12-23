import { parseAbi } from "viem";

/** The parts of NettingHouse the app uses. e2e/src/check-abi.ts compares them with the built contract. */
export const houseAbi = parseAbi([
  "struct Round { uint8 phase; bool publishTotals; uint8 sealedCount; uint8 fundedCount; uint8 cursor; uint40 sealBy; uint40 fundBy; uint32 fundWindow; bytes32 gross; bytes32 moved; bytes32 outcome; }",
  "struct Seat { bool isSealed; bool hasFunded; bool released; bytes32 owes; bytes32 owed; bytes32 toPay; bytes32 toReceive; bytes32 deposited; bytes32 fullyFunded; }",
  "function open(address[] members, uint32 sealWindow, uint32 fundWindow, bool publishTotals) returns (uint256)",
  "function seal(uint256 roundId, bytes32[] owes, bytes32[] owed, bytes inputProof)",
  "function round(uint256 roundId) view returns (Round)",
  "function membersOf(uint256 roundId) view returns (address[])",
  "function seatOf(uint256 roundId, address member) view returns (Seat)",
  "event RoundOpened(uint256 indexed roundId, address indexed openedBy, address[] members, uint40 sealBy)",
  "error WrongPhase(uint8 current)",
  "error BadMemberCount(uint256 count)",
  "error BadMember(address member)",
  "error NotAMember(address caller)",
  "error TooLate()",
]);

export const MIN_MEMBERS = 3;
export const MAX_MEMBERS = 16;
export const MIN_FOR_TOTALS = 5;
export const PHASES = ["None", "Open", "Netting", "Funding", "Settled", "Cancelled"] as const;
