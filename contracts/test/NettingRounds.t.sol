// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {NettingHouse} from "../src/NettingHouse.sol";
import {NettingBase} from "./NettingBase.sol";

/// Whole rounds, checked against ordinary arithmetic on the clear-text debts.
contract NettingRoundsTest is NettingBase {
    function _runRound() internal {
        _sealAll();
        _clearAll();
        _fundAll();
        _settle();
        _releaseAll();
        _assertBalancesMatchPlainNetting();
    }

    function test_aCircleOfEqualDebtsMovesNothing() public {
        _open(3, false);
        _owe(0, 1, 500_000e6);
        _owe(1, 2, 500_000e6);
        _owe(2, 0, 500_000e6);
        _runRound();
        for (uint256 i; i < 3; ++i) {
            assertEq(_balance(members[i]), START);
        }
    }

    function test_sixMembers() public {
        _open(6, false);
        _randomDebts(1);
        _runRound();
    }

    function test_sixteenMembers() public {
        _open(16, false);
        _randomDebts(2);
        _runRound();
    }

    function testFuzz_anyWebOfDebtsSettlesToPlainNetting(uint256 seed, uint8 size) public {
        _open(3 + (uint256(size) % 4), false);
        _randomDebts(seed);
        _runRound();
    }

    function test_aDebtTheTwoSidesDisagreeOnIsLeftOut() public {
        _open(4, false);
        _owe(0, 1, 100e6);
        _owe(1, 2, 70e6);
        creditorSays[0][1] = 105e6;
        _sealAll();
        _clearAll();
        assertFalse(decrypt(house.matchOf(id, members[0], members[1]), address(house), keys[0]), "debtor told");
        assertFalse(decrypt(house.matchOf(id, members[0], members[1]), address(house), keys[1]), "creditor told");
        assertTrue(decrypt(house.matchOf(id, members[1], members[2]), address(house), keys[2]));
        _fundAll();
        _settle();
        _releaseAll();
        _assertBalancesMatchPlainNetting();
        assertEq(_balance(members[0]), START);
    }

    function test_anInventedClaimCollectsNothing() public {
        _open(3, false);
        creditorSays[0][2] = 1_000_000e6;
        _runRound();
        assertEq(_balance(members[2]), START);
    }

    /// Members 0, 1 and 2 collude: 0 "owes" two debts that add up to exactly 2^64, so an unguarded total wraps to
    /// zero, 0 pays nothing, and 1 collects the honest member's deposit.
    function test_colludersCannotWrapATotalToStealDeposits() public {
        _open(5, false);
        _owe(3, 4, 40_000_000e6);
        _owe(0, 1, 40_000_000e6);
        _owe(0, 2, type(uint64).max - 40_000_000e6 + 1);
        _sealAll();
        _clearAll();
        assertFalse(plaintextOf(house.matchOf(id, members[0], members[2])), "over the cap");
        _fundAll();
        _settle();
        _releaseAll();
        _assertBalancesMatchPlainNetting();
        assertEq(_balance(members[4]), START + 40_000_000e6, "the honest creditor is paid");
    }

    function test_theLargestDebtsStillAddUp() public {
        _open(16, false);
        uint64 max = house.MAX_DEBT();
        for (uint256 j = 1; j < 16; ++j) {
            _owe(0, j, max);
        }
        _sealAll();
        _clearAll();
        assertEq(plaintextOf(house.seatOf(id, members[0]).toPay), uint256(max) * 15);
    }

    function test_noShowsAreLeftOutAndCannotStallTheRest() public {
        _open(5, false);
        _randomDebts(3);
        absent[0] = true;
        absent[4] = true;
        _sealAll();
        vm.expectRevert(NettingHouse.TooEarly.selector);
        house.clear(id, 1);
        skip(1 days + 1);
        _clearAll();
        _fundAll();
        _settle();
        _releaseAll();
        _assertBalancesMatchPlainNetting();
    }

    function test_sealingAgainReplacesTheRow() public {
        _open(3, false);
        _owe(0, 1, 10e6);
        _seal(0);
        _owe(0, 1, 25e6);
        assertEq(house.round(id).sealedCount, 1);
        _runRound();
        assertEq(house.round(id).sealedCount, 3);
        assertEq(_balance(members[1]), START + 25e6);
    }

    function test_twoRoundsAtOnceDoNotMix() public {
        _open(3, false);
        _owe(0, 1, 10e6);
        _sealAll();
        _clearAll();
        _fundAll();
        uint256 first = id;
        id = house.open(members, 1 days, 1 days, false);
        _owe(0, 1, 0);
        _owe(1, 2, 40e6);
        _sealAll();
        _clearAll();
        _fundAll();
        _settle();
        _releaseAll();
        assertEq(_balance(address(house)), 10e6, "the first round's deposit is untouched");
        id = first;
        _settle();
        _releaseAll();
        assertEq(_balance(members[0]), START - 10e6);
        assertEq(_balance(members[1]), START + 10e6 - 40e6);
        assertEq(_balance(members[2]), START + 40e6);
    }

    function test_publishedTotalsAreRight() public {
        _open(6, true);
        _randomDebts(4);
        _runRound();
        uint256 gross;
        uint256 moved;
        for (uint256 i; i < n; ++i) {
            for (uint256 j; j < n; ++j) {
                if (_counts(i, j)) gross += debtorSays[i][j];
            }
            int256 net = _expected(i);
            if (net < 0) moved += uint256(-net);
        }
        assertEq(decryptPublic(house.round(id).gross), gross);
        assertEq(decryptPublic(house.round(id).moved), moved);
    }

    function _meter(string memory what) internal {
        FhevmHCUMeter memory h = lastHCU();
        assertLt(h.transaction, HCU_PER_TX, what);
        assertLt(h.maxHandle, HCU_DEPTH, what);
        emit log_named_uint(what, h.transaction);
        resetHCU();
    }

    /// Every call at the largest size, against the caps read from BSC testnet (docs/CONTEXT.md).
    function test_everyCallFitsTheLiveComputeCaps() public {
        _open(16, true);
        _randomDebts(5);
        _sealAll();
        resetHCU();
        while (house.round(id).cursor < 16) {
            house.clear(id, 1);
            if (house.round(id).cursor == 16) _meter("match one row, 16 members");
            else resetHCU();
        }
        house.clear(id, 1);
        _meter("one position");
        _clearAll();
        resetHCU();
        _fund(0);
        _meter("fund");
        for (uint256 i = 1; i < 16; ++i) {
            _fund(i);
        }
        resetHCU();
        house.requestOutcome(id);
        _meter("request outcome, 16 members");
        (, bytes memory proof) = decryptPublicWithSignatures(house.round(id).outcome);
        house.settle(id, proof);
        resetHCU();
        house.release(id, members[0]);
        _meter("release");
    }
}
