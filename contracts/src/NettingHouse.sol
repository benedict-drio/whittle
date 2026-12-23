// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";

/// @title NettingHouse
/// @notice Firms that owe each other cancel their debts under encryption and move only the difference.
///
/// Who can read what:
/// - Public: the member list, who sealed or funded and when, and whether a round settled.
/// - A member: its own totals, its own position, and which of its own debts matched.
/// - Nobody else, including whoever opened the round: any amount, or which members owe each other.
///
/// Three rules keep it that way:
/// 1. A member seals one number for every other member, zeros included, so a sealed row does not show who it trades with.
/// 2. A debt counts only when both sides sealed the same number.
/// 3. Every member takes the same steps, even when it has nothing to pay or receive, so the steps do not show who owed.
contract NettingHouse is ZamaMultiChainConfig, ReentrancyGuardTransient {
    enum Phase {
        None,
        Open, // members seal their rows
        Clearing, // anyone cranks the encrypted arithmetic
        Funding, // members pay in
        Settled, // everyone funded: positions are paid out
        Cancelled // deposits go back
    }

    struct Round {
        Phase phase;
        bool publishTotals;
        uint8 sealedCount;
        uint8 fundedCount;
        uint8 cursor;
        uint40 sealBy;
        uint40 fundBy;
        uint32 fundWindow;
        euint64 gross;
        euint64 moved;
        ebool outcome;
    }

    struct Seat {
        bool isSealed;
        bool hasFunded;
        bool released;
        euint64 owes; // total this member owes across matched debts
        euint64 owed; // total owed to this member across matched debts
        euint64 toPay;
        euint64 toReceive;
        euint64 deposited;
        ebool fullyFunded;
    }

    /// @dev Two numbers for each of 15 other members is 1,920 bits, inside the 2,048 one input proof allows.
    uint256 public constant MAX_MEMBERS = 16;
    /// @dev With two members, each side's row already is the other's.
    uint256 public constant MIN_MEMBERS = 3;
    /// @dev With fewer, a published total would give away the debts between the others.
    uint256 public constant MIN_FOR_TOTALS = 5;
    /// @dev 15 debts of this size still fit in 64 bits, so colluding members cannot wrap a total back to zero.
    uint64 public constant MAX_DEBT = 1 << 59;
    uint32 public constant MIN_WINDOW = 1 minutes;
    uint32 public constant MAX_WINDOW = 30 days;
    /// @dev Time after `fundBy` in which a fully funded round can still settle before anyone may cancel it.
    uint32 public constant SETTLE_GRACE = 15 minutes;

    IERC7984 public immutable TOKEN;
    uint256 public roundCount;

    mapping(uint256 roundId => Round) private _rounds;
    mapping(uint256 roundId => address[]) private _members;
    mapping(uint256 roundId => mapping(address => uint256)) private _seatNumber; // 1-based
    mapping(uint256 roundId => mapping(uint256 seat => Seat)) private _seats;
    mapping(uint256 roundId => mapping(uint256 debtor => mapping(uint256 creditor => euint64))) private _debtorSays;
    mapping(uint256 roundId => mapping(uint256 debtor => mapping(uint256 creditor => euint64))) private _creditorSays;
    mapping(uint256 roundId => mapping(uint256 debtor => mapping(uint256 creditor => ebool))) private _matched;

    event RoundOpened(uint256 indexed roundId, address indexed openedBy, address[] members, uint40 sealBy);
    event RowSealed(uint256 indexed roundId, address indexed member);
    event ClearingStarted(uint256 indexed roundId, uint256 sealedCount);
    event FundingStarted(uint256 indexed roundId, uint40 fundBy);
    event Funded(uint256 indexed roundId, address indexed member);
    event OutcomeRequested(uint256 indexed roundId, bytes32 handle);
    event RoundSettled(uint256 indexed roundId);
    event RoundCancelled(uint256 indexed roundId);
    event Released(uint256 indexed roundId, address indexed member);

    error WrongPhase(Phase current);
    error BadMemberCount(uint256 count);
    error BadMember(address member);
    error BadWindow();
    error BadRowLength();
    error NotAMember(address caller);
    error DidNotSeal(address member);
    error TooEarly();
    error TooLate();
    error NothingToDo();
    error NotEveryoneFunded();
    error AlreadyReleased(address member);

    constructor(IERC7984 token) {
        TOKEN = token;
    }

    // ------------------------------------------------------------------ open

    /// @notice Open a round for a fixed list of members. The opener gets no special rights.
    /// @param publishTotals Whether the round's two totals (debts cleared, dollars moved) become public when it settles.
    ///        Fixed before anyone seals, so sealing a row is agreeing to it. Ignored below `MIN_FOR_TOTALS` sealed rows.
    function open(address[] calldata members, uint32 sealWindow, uint32 fundWindow, bool publishTotals)
        external
        returns (uint256 roundId)
    {
        uint256 n = members.length;
        if (n < MIN_MEMBERS || n > MAX_MEMBERS) revert BadMemberCount(n);
        if (sealWindow < MIN_WINDOW || sealWindow > MAX_WINDOW || fundWindow < MIN_WINDOW || fundWindow > MAX_WINDOW) {
            revert BadWindow();
        }

        roundId = ++roundCount;
        for (uint256 i; i < n; ++i) {
            address member = members[i];
            if (member == address(0) || member == address(this) || _seatNumber[roundId][member] != 0) {
                revert BadMember(member);
            }
            _seatNumber[roundId][member] = i + 1;
        }
        _members[roundId] = members;

        Round storage r = _rounds[roundId];
        r.phase = Phase.Open;
        r.publishTotals = publishTotals;
        r.sealBy = uint40(block.timestamp) + sealWindow;
        r.fundWindow = fundWindow;
        emit RoundOpened(roundId, msg.sender, members, r.sealBy);
    }

    // ------------------------------------------------------------------ seal

    /// @notice Seal what you owe, and are owed by, every other member. Sealing again replaces the row.
    /// @param owes One number per other member, in round order, skipping yourself. Seal a zero where there is no debt.
    /// @param owed Same order: what each of them owes you.
    function seal(
        uint256 roundId,
        externalEuint64[] calldata owes,
        externalEuint64[] calldata owed,
        bytes calldata inputProof
    ) external {
        Round storage r = _rounds[roundId];
        if (r.phase != Phase.Open) revert WrongPhase(r.phase);
        if (block.timestamp > r.sealBy) revert TooLate();
        uint256 me = _seatOf(roundId, msg.sender);
        uint256 n = _members[roundId].length;
        if (owes.length != n - 1 || owed.length != n - 1) revert BadRowLength();

        for (uint256 k; k < n - 1; ++k) {
            uint256 them = k < me ? k : k + 1;
            _debtorSays[roundId][me][them] = FHE.allowThis(FHE.fromExternal(owes[k], inputProof));
            _creditorSays[roundId][them][me] = FHE.allowThis(FHE.fromExternal(owed[k], inputProof));
        }

        Seat storage seat = _seats[roundId][me];
        if (!seat.isSealed) {
            seat.isSealed = true;
            ++r.sealedCount;
        }
        emit RowSealed(roundId, msg.sender);
    }

    // ----------------------------------------------------------------- clear

    /// @notice Run up to `maxSteps` steps of the encrypted arithmetic. Anyone may call it; it reveals nothing.
    /// @dev One step per member to match its debts, then one per member to work out its position. Members who did not
    ///      seal are left out, so a no-show cannot stall the others.
    function clear(uint256 roundId, uint256 maxSteps) external {
        Round storage r = _rounds[roundId];
        uint256 n = _members[roundId].length;

        if (r.phase == Phase.Open) {
            if (r.sealedCount < n && block.timestamp <= r.sealBy) revert TooEarly();
            if (r.sealedCount < MIN_MEMBERS) {
                r.phase = Phase.Cancelled;
                emit RoundCancelled(roundId);
                return;
            }
            r.phase = Phase.Clearing;
            emit ClearingStarted(roundId, r.sealedCount);
        }
        if (r.phase != Phase.Clearing) revert WrongPhase(r.phase);
        if (maxSteps == 0) revert NothingToDo();

        uint256 step = r.cursor;
        uint256 last = 2 * n;
        for (; maxSteps > 0 && step < last; ++step) {
            uint256 seat = step < n ? step : step - n;
            if (!_seats[roundId][seat].isSealed) continue;
            if (step < n) _matchRow(roundId, seat, n);
            else _position(roundId, seat);
            --maxSteps;
        }
        // Members left out at the end cost no step, so do not make anyone call again for them.
        while (step < last && !_seats[roundId][step < n ? step : step - n].isSealed) ++step;
        r.cursor = uint8(step);

        if (step == last) {
            r.phase = Phase.Funding;
            r.fundBy = uint40(block.timestamp) + r.fundWindow;
            emit FundingStarted(roundId, r.fundBy);
        }
    }

    /// @dev Everything `debtor` owes: a debt counts when both sides sealed the same number and it is within `MAX_DEBT`.
    function _matchRow(uint256 roundId, uint256 debtor, uint256 n) private {
        euint64 zero = FHE.asEuint64(0);
        euint64 total = zero;
        for (uint256 creditor; creditor < n; ++creditor) {
            if (creditor == debtor || !_seats[roundId][creditor].isSealed) continue;
            euint64 amount = _debtorSays[roundId][debtor][creditor];
            ebool ok = FHE.and(FHE.eq(amount, _creditorSays[roundId][debtor][creditor]), FHE.le(amount, MAX_DEBT));
            FHE.allowThis(ok);
            FHE.allow(ok, _members[roundId][debtor]);
            FHE.allow(ok, _members[roundId][creditor]);
            _matched[roundId][debtor][creditor] = ok;

            euint64 counted = FHE.select(ok, amount, zero);
            total = FHE.add(total, counted);
            Seat storage c = _seats[roundId][creditor];
            c.owed = FHE.allowThis(FHE.isInitialized(c.owed) ? FHE.add(c.owed, counted) : counted);
        }
        _seats[roundId][debtor].owes = FHE.allowThis(total);
    }

    function _position(uint256 roundId, uint256 seatIndex) private {
        Round storage r = _rounds[roundId];
        Seat storage s = _seats[roundId][seatIndex];
        address member = _members[roundId][seatIndex];

        ebool pays = FHE.gt(s.owes, s.owed);
        euint64 zero = FHE.asEuint64(0);
        s.toPay = FHE.allowThis(FHE.select(pays, FHE.sub(s.owes, s.owed), zero));
        s.toReceive = FHE.allowThis(FHE.select(pays, zero, FHE.sub(s.owed, s.owes)));
        FHE.allow(s.owes, member);
        FHE.allow(s.owed, member);
        FHE.allow(s.toPay, member);
        FHE.allow(s.toReceive, member);

        if (r.publishTotals && r.sealedCount >= MIN_FOR_TOTALS) {
            r.gross = FHE.allowThis(FHE.isInitialized(r.gross) ? FHE.add(r.gross, s.owes) : s.owes);
            r.moved = FHE.allowThis(FHE.isInitialized(r.moved) ? FHE.add(r.moved, s.toPay) : s.toPay);
        }
    }

    // ------------------------------------------------------------------ fund

    /// @notice Pay in your position. Members with nothing to pay call this too; from outside the calls look alike.
    /// @dev The caller must first make this contract an operator on the token. A confidential transfer that is short of
    ///      balance moves zero instead of reverting, so the caller should decrypt `fullyFunded` afterwards, and may
    ///      call again to pay what is missing.
    function fund(uint256 roundId) external nonReentrant {
        Round storage r = _rounds[roundId];
        if (r.phase != Phase.Funding) revert WrongPhase(r.phase);
        if (block.timestamp > r.fundBy) revert TooLate();
        Seat storage s = _seats[roundId][_seatOf(roundId, msg.sender)];
        if (!s.isSealed) revert DidNotSeal(msg.sender);

        bool again = s.hasFunded;
        euint64 due = again ? FHE.sub(s.toPay, s.deposited) : s.toPay;
        if (!again) {
            s.hasFunded = true;
            ++r.fundedCount;
        }

        emit Funded(roundId, msg.sender);

        FHE.allowTransient(due, address(TOKEN));
        euint64 received = TOKEN.confidentialTransferFrom(msg.sender, address(this), due);

        s.deposited = FHE.allowThis(again ? FHE.add(s.deposited, received) : received);
        s.fullyFunded = FHE.allowThis(FHE.eq(s.deposited, s.toPay));
        FHE.allow(s.deposited, msg.sender);
        FHE.allow(s.fullyFunded, msg.sender);
    }

    // ---------------------------------------------------------------- settle

    /// @notice Ask for the one public answer: did everyone pay in full? It does not say who fell short.
    /// @dev A "no" is not final. A member can pay the rest before `fundBy` and anyone can ask again.
    function requestOutcome(uint256 roundId) external {
        Round storage r = _rounds[roundId];
        if (r.phase != Phase.Funding) revert WrongPhase(r.phase);
        if (r.fundedCount < r.sealedCount) revert NotEveryoneFunded();

        ebool all = ebool.wrap(0);
        uint256 n = _members[roundId].length;
        for (uint256 i; i < n; ++i) {
            Seat storage s = _seats[roundId][i];
            if (!s.isSealed) continue;
            all = FHE.isInitialized(all) ? FHE.and(all, s.fullyFunded) : s.fullyFunded;
        }
        r.outcome = FHE.makePubliclyDecryptable(FHE.allowThis(all));
        emit OutcomeRequested(roundId, ebool.unwrap(all));
    }

    /// @notice Settle with the decryption network's signed "yes" to the last `requestOutcome`.
    function settle(uint256 roundId, bytes calldata decryptionProof) external {
        Round storage r = _rounds[roundId];
        if (r.phase != Phase.Funding) revert WrongPhase(r.phase);
        if (!FHE.isInitialized(r.outcome)) revert NotEveryoneFunded();

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(r.outcome);
        FHE.checkSignatures(handles, abi.encode(true), decryptionProof);

        r.phase = Phase.Settled;
        if (FHE.isInitialized(r.gross)) {
            FHE.makePubliclyDecryptable(r.gross);
            FHE.makePubliclyDecryptable(r.moved);
        }
        emit RoundSettled(roundId);
    }

    /// @notice Give up on a round that was not fully funded in time. Every deposit can then be released back.
    function cancel(uint256 roundId) external {
        Round storage r = _rounds[roundId];
        if (r.phase != Phase.Funding) revert WrongPhase(r.phase);
        if (block.timestamp <= uint256(r.fundBy) + SETTLE_GRACE) revert TooEarly();
        r.phase = Phase.Cancelled;
        emit RoundCancelled(roundId);
    }

    /// @notice Send a member what it is due: its position if the round settled, its deposit if it was cancelled.
    /// @dev Anyone may call it, for anyone, so nobody has to claim and a claim cannot show who was owed.
    function release(uint256 roundId, address member) external nonReentrant {
        Round storage r = _rounds[roundId];
        if (r.phase != Phase.Settled && r.phase != Phase.Cancelled) revert WrongPhase(r.phase);
        Seat storage s = _seats[roundId][_seatOf(roundId, member)];
        if (s.released) revert AlreadyReleased(member);
        euint64 amount = r.phase == Phase.Settled ? s.toReceive : s.deposited;
        if (!FHE.isInitialized(amount)) revert NothingToDo();

        s.released = true;
        emit Released(roundId, member);
        FHE.allowTransient(amount, address(TOKEN));
        // Matched debts are counted once for each side, so what a settled round pays out is exactly what it took in.
        // forge-lint: disable-next-line(unused-return)
        TOKEN.confidentialTransfer(member, amount);
    }

    // ----------------------------------------------------------------- views

    function round(uint256 roundId) external view returns (Round memory) {
        return _rounds[roundId];
    }

    function membersOf(uint256 roundId) external view returns (address[] memory) {
        return _members[roundId];
    }

    /// @notice A member's seat. The amounts are ciphertext handles that only that member can decrypt.
    function seatOf(uint256 roundId, address member) external view returns (Seat memory) {
        return _seats[roundId][_seatOf(roundId, member)];
    }

    /// @notice Whether a debt counted. Only its two parties can decrypt the answer.
    function matchOf(uint256 roundId, address debtor, address creditor) external view returns (ebool) {
        return _matched[roundId][_seatOf(roundId, debtor)][_seatOf(roundId, creditor)];
    }

    function _seatOf(uint256 roundId, address member) private view returns (uint256) {
        uint256 number = _seatNumber[roundId][member];
        if (number == 0) revert NotAMember(member);
        return number - 1;
    }
}
