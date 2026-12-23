import { parseAbi } from "viem";

/** The parts of NettingHouse the scripts use, copied from contracts/src/NettingHouse.sol. */
export const houseAbi = parseAbi([
  "struct Round { uint8 phase; bool publishTotals; uint8 sealedCount; uint8 fundedCount; uint8 cursor; uint40 sealBy; uint40 fundBy; uint32 fundWindow; bytes32 gross; bytes32 moved; bytes32 outcome; }",
  "struct Seat { bool isSealed; bool hasFunded; bool released; bytes32 owes; bytes32 owed; bytes32 toPay; bytes32 toReceive; bytes32 deposited; bytes32 fullyFunded; }",
  "function TOKEN() view returns (address)",
  "function roundCount() view returns (uint256)",
  "function SETTLE_GRACE() view returns (uint32)",
  "function open(address[] members, uint32 sealWindow, uint32 fundWindow, bool publishTotals) returns (uint256)",
  "function seal(uint256 roundId, bytes32[] owes, bytes32[] owed, bytes inputProof)",
  "function clear(uint256 roundId, uint256 maxSteps)",
  "function fund(uint256 roundId)",
  "function requestOutcome(uint256 roundId)",
  "function settle(uint256 roundId, bytes decryptionProof)",
  "function cancel(uint256 roundId)",
  "function release(uint256 roundId, address member)",
  "function round(uint256 roundId) view returns (Round)",
  "function seatOf(uint256 roundId, address member) view returns (Seat)",
  "function matchOf(uint256 roundId, address debtor, address creditor) view returns (bytes32)",
  "event RoundOpened(uint256 indexed roundId, address indexed openedBy, address[] members, uint40 sealBy)",
  "error WrongPhase(uint8 current)",
  "error TooEarly()",
  "error TooLate()",
  "error NothingToDo()",
  "error NotEveryoneFunded()",
  "error AlreadyReleased(address member)",
]);

export const Phase = { Open: 1, Clearing: 2, Funding: 3, Settled: 4, Cancelled: 5 } as const;

export const tokenAbi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function setOperator(address operator, uint48 until)",
  "function isOperator(address holder, address spender) view returns (bool)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
]);

export const aclAbi = parseAbi(["function persistAllowed(bytes32 handle, address account) view returns (bool)"]);
