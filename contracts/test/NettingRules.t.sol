// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Vm} from "forge-std/Vm.sol";
import {externalEuint64, euint64, ebool} from "encrypted-types/EncryptedTypes.sol";
import {NettingHouse} from "../src/NettingHouse.sol";
import {NettingBase} from "./NettingBase.sol";

/// Who can read what, what happens when someone does not pay, and who may do what when.
contract NettingRulesTest is NettingBase {
    function _toFunding(uint256 count) internal {
        _open(count, false);
        _owe(0, 1, 100e6);
        _owe(1, 2, 60e6);
        _sealAll();
        _clearAll();
    }

    function readU64(euint64 v, uint256 key) external returns (uint64) {
        return decrypt(v, address(house), key);
    }

    function readBool(ebool v, uint256 key) external returns (bool) {
        return decrypt(v, address(house), key);
    }

    function readPublic(euint64 v) external returns (uint64) {
        return decryptPublic(v);
    }

    function readPublicBool(ebool v) external returns (bool) {
        return decryptPublic(v);
    }

    // ---- privacy

    function test_aMemberReadsOnlyItsOwnSeat() public {
        _toFunding(4);
        _fundAll();
        for (uint256 i; i < n; ++i) {
            NettingHouse.Seat memory s = house.seatOf(id, members[i]);
            euint64[5] memory amounts = [s.owes, s.owed, s.toPay, s.toReceive, s.deposited];
            for (uint256 a; a < 5; ++a) {
                for (uint256 who; who < n; ++who) {
                    if (who == i) {
                        assertEq(this.readU64(amounts[a], keys[who]), plaintextOf(amounts[a]));
                    } else {
                        vm.expectRevert();
                        this.readU64(amounts[a], keys[who]);
                    }
                }
                vm.expectRevert();
                this.readPublic(amounts[a]);
            }
        }
    }

    function test_onlyTheTwoPartiesLearnWhetherADebtMatched() public {
        _toFunding(4);
        ebool m = house.matchOf(id, members[0], members[1]);
        assertTrue(this.readBool(m, keys[0]));
        assertTrue(this.readBool(m, keys[1]));
        vm.expectRevert();
        this.readBool(m, keys[2]);
        vm.expectRevert();
        this.readPublicBool(m);
    }

    function _shape() internal view returns (bytes32 shape, uint256 count) {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            shape = keccak256(abi.encode(shape, logs[i].emitter, logs[i].topics[0], logs[i].data.length));
        }
        return (shape, logs.length);
    }

    function _traceOfFund(uint256 i) internal returns (bytes32 shape) {
        uint256 before = vm.snapshotState();
        vm.recordLogs();
        _fund(i);
        uint256 count;
        (shape, count) = _shape();
        assertGt(count, 0);
        vm.revertToState(before);
    }

    function _traceOfRelease(uint256 i) internal returns (bytes32 shape) {
        uint256 before = vm.snapshotState();
        vm.recordLogs();
        house.release(id, members[i]);
        uint256 count;
        (shape, count) = _shape();
        assertGt(count, 0);
        vm.revertToState(before);
    }

    /// From the same starting state, a debtor (0), a creditor (2) and a member with no debts (3) emit the same events
    /// in the same order, so a round's trace does not show who owed.
    function test_debtorsCreditorsAndIdleMembersLeaveTheSameTrace() public {
        _toFunding(4);
        bytes32 debtor = _traceOfFund(0);
        assertEq(_traceOfFund(2), debtor, "fund: creditor");
        assertEq(_traceOfFund(3), debtor, "fund: idle");
        _fundAll();
        _settle();
        debtor = _traceOfRelease(0);
        assertEq(_traceOfRelease(2), debtor, "release: creditor");
        assertEq(_traceOfRelease(3), debtor, "release: idle");
    }

    function test_smallRoundsNeverPublishTotals() public {
        _open(4, true);
        _randomDebts(1);
        _sealAll();
        _clearAll();
        _fundAll();
        _settle();
        assertEq(euint64.unwrap(house.round(id).gross), bytes32(0));
    }

    function test_totalsStaySealedUnlessTheRoundAskedForThem() public {
        _open(6, false);
        _randomDebts(1);
        _sealAll();
        _clearAll();
        assertEq(euint64.unwrap(house.round(id).gross), bytes32(0));
    }

    function test_totalsStaySealedUntilTheRoundSettles() public {
        _open(6, true);
        _sealAll();
        _clearAll();
        euint64 gross = house.round(id).gross;
        vm.expectRevert();
        this.readPublic(gross);
    }

    // ---- when someone does not pay

    function test_aShortMemberIsToldPrivatelyAndCanPayLater() public {
        _toFunding(3);
        vm.prank(members[0]);
        usd.setOperator(address(house), type(uint48).max);
        _drain(0);
        _fundAll();
        assertFalse(decrypt(house.seatOf(id, members[0]).fullyFunded, address(house), keys[0]));
        (bool yes, bytes memory proof) = _outcome();
        assertFalse(yes);
        vm.expectRevert();
        house.settle(id, proof);

        usd.mint(members[0], 100e6);
        _fund(0);
        _fund(0); // paying again once paid in full moves nothing
        assertEq(house.round(id).fundedCount, 3);
        _settle();
        _releaseAll();
        assertEq(_balance(members[0]), 0);
        assertEq(_balance(members[1]), START + 40e6);
        assertEq(_balance(members[2]), START + 60e6);
    }

    function test_aRoundThatIsNotFundedRefundsEveryone() public {
        _toFunding(4);
        _fund(0);
        _fund(1);
        vm.expectRevert(NettingHouse.NotEveryoneFunded.selector);
        house.requestOutcome(id);
        skip(1 days);
        vm.expectRevert(NettingHouse.TooEarly.selector);
        house.cancel(id);
        skip(house.SETTLE_GRACE() + 1);
        house.cancel(id);
        house.release(id, members[0]);
        house.release(id, members[1]);
        vm.expectRevert(NettingHouse.NothingToDo.selector);
        house.release(id, members[2]);
        for (uint256 i; i < n; ++i) {
            assertEq(_balance(members[i]), START);
        }
        assertEq(_balance(address(house)), 0);
    }

    function test_aFundedRoundCanSettleInTheGracePeriod() public {
        _toFunding(3);
        _fundAll();
        skip(1 days + 5 minutes);
        _settle();
    }

    function test_nobodyIsPaidTwice() public {
        _toFunding(3);
        _fundAll();
        _settle();
        house.release(id, members[2]);
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.AlreadyReleased.selector, members[2]));
        house.release(id, members[2]);
    }

    function test_nothingIsPaidBeforeTheRoundSettles() public {
        _toFunding(3);
        _fundAll();
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.WrongPhase.selector, NettingHouse.Phase.Funding));
        house.release(id, members[2]);
        vm.expectRevert(NettingHouse.NotEveryoneFunded.selector);
        house.settle(id, "");
    }

    function test_aMadeUpProofDoesNotSettle() public {
        _toFunding(3);
        _drain(0);
        _fundAll();
        house.requestOutcome(id);
        vm.expectRevert();
        house.settle(id, hex"00");
    }

    function test_aYesFromAnotherRoundDoesNotSettleThisOne() public {
        _toFunding(3);
        _fundAll();
        (, bytes memory yesProof) = _outcome();
        house.settle(id, yesProof);
        id = house.open(members, 1 days, 1 days, false);
        _owe(0, 1, START); // more than member 0 has left
        _sealAll();
        _clearAll();
        _fundAll();
        house.requestOutcome(id);
        vm.expectRevert();
        house.settle(id, yesProof);
    }

    function _drain(uint256 i) internal {
        euint64 all = usd.confidentialBalanceOf(members[i]);
        vm.prank(members[i]);
        usd.confidentialTransfer(address(0xdead), all);
        assertEq(_balance(members[i]), 0);
    }

    // ---- who may do what, when

    function test_openRejectsBadLists() public {
        address[] memory two = new address[](2);
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.BadMemberCount.selector, 2));
        house.open(two, 1 days, 1 days, false);
        address[] memory many = new address[](17);
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.BadMemberCount.selector, 17));
        house.open(many, 1 days, 1 days, false);
        address[] memory a = new address[](3);
        (a[0], a[1], a[2]) = (address(1), address(2), address(1));
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.BadMember.selector, address(1)));
        house.open(a, 1 days, 1 days, false);
        a[2] = address(0);
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.BadMember.selector, address(0)));
        house.open(a, 1 days, 1 days, false);
        a[2] = address(3);
        vm.expectRevert(NettingHouse.BadWindow.selector);
        house.open(a, 59, 1 days, false);
        vm.expectRevert(NettingHouse.BadWindow.selector);
        house.open(a, 1 days, 31 days, false);
    }

    function test_outsidersCannotSealOrFund() public {
        _toFunding(3);
        address outsider = makeAddr("outsider");
        externalEuint64[] memory none = new externalEuint64[](2);
        vm.startPrank(outsider);
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.NotAMember.selector, outsider));
        house.fund(id);
        id = house.open(members, 1 days, 1 days, false);
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.NotAMember.selector, outsider));
        house.seal(id, none, none, "");
        vm.stopPrank();
    }

    function test_aRowMustCoverEveryOtherMember() public {
        _open(4, false);
        externalEuint64[] memory two = new externalEuint64[](2);
        externalEuint64[] memory three = new externalEuint64[](3);
        vm.startPrank(members[0]);
        vm.expectRevert(NettingHouse.BadRowLength.selector);
        house.seal(id, two, three, "");
        vm.expectRevert(NettingHouse.BadRowLength.selector);
        house.seal(id, three, two, "");
        vm.stopPrank();
    }

    function test_sealingClosesOnTime() public {
        _open(3, false);
        _seal(0);
        _seal(1);
        skip(1 days + 1);
        externalEuint64[] memory two = new externalEuint64[](2);
        vm.prank(members[2]);
        vm.expectRevert(NettingHouse.TooLate.selector);
        house.seal(id, two, two, "");
    }

    function test_tooFewSealedRowsCancelsTheRound() public {
        _open(4, false);
        _seal(0);
        _seal(1);
        skip(1 days + 1);
        house.clear(id, 4);
        assertEq(uint8(house.round(id).phase), uint8(NettingHouse.Phase.Cancelled));
    }

    function test_aMemberWhoDidNotSealCannotFund() public {
        _open(4, false);
        absent[3] = true;
        _sealAll();
        skip(1 days + 1);
        _clearAll();
        vm.prank(members[3]);
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.DidNotSeal.selector, members[3]));
        house.fund(id);
    }

    function test_fundingClosesOnTime() public {
        _toFunding(3);
        skip(1 days + 1);
        vm.prank(members[0]);
        vm.expectRevert(NettingHouse.TooLate.selector);
        house.fund(id);
    }

    function test_clearNeedsWork() public {
        _open(3, false);
        _sealAll();
        vm.expectRevert(NettingHouse.NothingToDo.selector);
        house.clear(id, 0);
        _clearAll();
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.WrongPhase.selector, NettingHouse.Phase.Funding));
        house.clear(id, 1);
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.WrongPhase.selector, NettingHouse.Phase.None));
        house.clear(99, 1);
    }
}
