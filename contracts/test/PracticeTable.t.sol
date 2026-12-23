// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {NettingHouse} from "../src/NettingHouse.sol";
import {ITestDollar, PracticeTable} from "../src/PracticeTable.sol";
import {NettingBase} from "./NettingBase.sol";
import {TestPlainDollar, TestWrappedDollar} from "./TestWrapper.sol";

contract Spender {
    uint256 private _count;

    receive() external payable {
        ++_count;
    }
}

/// Practice rounds: what one call gives a visitor, and how little the key that makes the call can do.
contract PracticeTableTest is NettingBase {
    uint96 internal constant PLAYER = 0.002 ether;
    uint96 internal constant OTHERS = 0.0005 ether;
    uint256 internal constant EACH = PLAYER + 4 * uint256(OTHERS);

    PracticeTable internal table;
    TestWrappedDollar internal wrapped;
    address internal host = makeAddr("host");

    receive() external payable {}

    function setUp() public override {
        super.setUp();
        TestPlainDollar plain = new TestPlainDollar();
        wrapped = new TestWrappedDollar(IERC20(address(plain)));
        house = new NettingHouse(IERC7984(address(wrapped)));
        table = new PracticeTable{value: 1 ether}(house, ITestDollar(address(plain)));
        table.set(host, 3, PLAYER, OTHERS);
        n = 5;
        for (uint256 i; i < 5; ++i) {
            (address a, uint256 k) = makeAddrAndKey(string.concat("desk", vm.toString(i)));
            members.push(a);
            keys.push(k);
        }
    }

    function _start() internal {
        vm.prank(host);
        id = table.start(members, 3);
    }

    function test_oneCallIsEnoughToPlayAWholeRound() public {
        _start();
        assertEq(house.membersOf(id), members);
        for (uint256 i; i < 5; ++i) {
            assertEq(members[i].balance, i == 3 ? PLAYER : OTHERS, "gas money");
            assertEq(plaintextOf(wrapped.confidentialBalanceOf(members[i])), table.DOLLARS(), "test dollars");
        }
        _owe(0, 1, 1_200e6);
        _owe(1, 2, 1_100e6);
        _owe(3, 1, 600e6);
        _sealAll();
        _netAll();
        for (uint256 i; i < 5; ++i) {
            vm.prank(members[i]);
            wrapped.setOperator(address(house), type(uint48).max);
        }
        _fundAll();
        _settle();
        _releaseAll();
        for (uint256 i; i < 5; ++i) {
            int256 change =
                int256(uint256(plaintextOf(wrapped.confidentialBalanceOf(members[i])))) - int256(table.DOLLARS());
            assertEq(change, _expected(i), "member net");
        }
    }

    function test_onlyTheHostStartsRounds() public {
        vm.expectRevert(PracticeTable.NotTheHost.selector);
        table.start(members, 3);
    }

    function test_theDailyLimitHoldsAndComesBackTheNextDay() public {
        assertEq(table.left(), 3);
        for (uint256 i; i < 3; ++i) {
            _start();
        }
        assertEq(table.left(), 0);
        vm.prank(host);
        vm.expectRevert(PracticeTable.NoneLeftToday.selector);
        table.start(members, 3);
        vm.warp(block.timestamp + 1 days);
        assertEq(table.left(), 3);
        _start();
        assertEq(table.left(), 2);
    }

    function test_leftCountsTheMoneyToo() public {
        table.withdraw();
        assertEq(table.left(), 0);
        (bool ok,) = address(table).call{value: 2 * EACH}("");
        assertTrue(ok);
        assertEq(table.left(), 2);
    }

    function test_aBadListOfDesksCostsNothing() public {
        address[] memory desks = members;
        desks[4] = desks[0];
        vm.prank(host);
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.BadMember.selector, desks[0]));
        table.start(desks, 3);
        vm.prank(host);
        vm.expectRevert(abi.encodeWithSelector(NettingHouse.BadMemberCount.selector, 3));
        table.start(new address[](3), 0);
        assertEq(table.left(), 3);
    }

    function test_aContractAmongTheDesksCannotRunCode() public {
        members[2] = address(new Spender());
        vm.prank(host);
        vm.expectRevert(abi.encodeWithSelector(PracticeTable.GasMoneyRefused.selector, members[2]));
        table.start(members, 3);
    }

    function test_onlyTheOwnerSetsAndWithdraws() public {
        vm.startPrank(host);
        vm.expectRevert(PracticeTable.NotTheOwner.selector);
        table.set(host, 100, PLAYER, OTHERS);
        vm.expectRevert(PracticeTable.NotTheOwner.selector);
        table.withdraw();
        vm.stopPrank();
        uint256 before = address(this).balance;
        table.withdraw();
        assertEq(address(this).balance, before + 1 ether);
        assertEq(address(table).balance, 0);
    }
}
