// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {EncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {ebool, externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {NettingHouse} from "../src/NettingHouse.sol";
import {TestDollar} from "./TestDollar.sol";

abstract contract NettingBase is TestFhevm {
    uint64 internal constant START = 50_000_000e6;
    uint256 internal constant HCU_PER_TX = 20_000_000;
    uint256 internal constant HCU_DEPTH = 5_000_000;

    NettingHouse internal house;
    TestDollar internal usd;
    address[] internal members;
    uint256[] internal keys;
    uint256 internal id;
    uint256 internal n;

    // The clear-text truth the encrypted result is checked against.
    mapping(uint256 debtor => mapping(uint256 creditor => uint64)) internal debtorSays;
    mapping(uint256 debtor => mapping(uint256 creditor => uint64)) internal creditorSays;
    mapping(uint256 => bool) internal absent;

    function setUp() public virtual override {
        super.setUp();
        // A forge test is one transaction. The per-call cost is asserted in test_everyCallFitsTheLiveComputeCaps.
        disableHCULimits();
        usd = new TestDollar();
        house = new NettingHouse(IERC7984(address(usd)));
    }

    function _open(uint256 count, bool totals) internal {
        n = count;
        for (uint256 i; i < count; ++i) {
            (address a, uint256 k) = makeAddrAndKey(string.concat("member", vm.toString(i)));
            members.push(a);
            keys.push(k);
            usd.mint(a, START);
            vm.prank(a);
            usd.setOperator(address(house), type(uint48).max);
        }
        id = house.open(members, 1 days, 1 days, totals);
    }

    function _owe(uint256 debtor, uint256 creditor, uint64 amount) internal {
        debtorSays[debtor][creditor] = amount;
        creditorSays[debtor][creditor] = amount;
    }

    function _randomDebts(uint256 seed) internal {
        for (uint256 i; i < n; ++i) {
            for (uint256 j; j < n; ++j) {
                uint256 h = uint256(keccak256(abi.encode(seed, i, j)));
                // Up to $900k each, so 15 of them stay inside a member's opening balance.
                if (i != j && h % 3 != 0) _owe(i, j, uint64((h >> 8) % 900_000e6));
            }
        }
    }

    function _seal(uint256 me) internal {
        TypedValue[] memory v = new TypedValue[](2 * (n - 1));
        for (uint256 k; k < n - 1; ++k) {
            uint256 them = k < me ? k : k + 1;
            v[k] = tvUint64(debtorSays[me][them]);
            v[n - 1 + k] = tvUint64(creditorSays[them][me]);
        }
        EncryptedInput memory e = encryptValues(v, address(house), members[me]);
        externalEuint64[] memory owes = new externalEuint64[](n - 1);
        externalEuint64[] memory owed = new externalEuint64[](n - 1);
        for (uint256 k; k < n - 1; ++k) {
            owes[k] = e.externalEuint64At(k);
            owed[k] = e.externalEuint64At(n - 1 + k);
        }
        bytes memory proof = e.inputProof();
        vm.prank(members[me]);
        house.seal(id, owes, owed, proof);
    }

    function _sealAll() internal {
        for (uint256 i; i < n; ++i) {
            if (!absent[i]) _seal(i);
        }
    }

    function _clearAll() internal {
        while (house.round(id).phase != NettingHouse.Phase.Funding) house.clear(id, 4);
    }

    function _fund(uint256 i) internal {
        vm.prank(members[i]);
        house.fund(id);
    }

    function _fundAll() internal {
        for (uint256 i; i < n; ++i) {
            if (!absent[i]) _fund(i);
        }
    }

    function _outcome() internal returns (bool yes, bytes memory proof) {
        house.requestOutcome(id);
        (yes, proof) = decryptPublicWithSignatures(house.round(id).outcome);
    }

    function _settle() internal {
        (bool yes, bytes memory proof) = _outcome();
        assertTrue(yes, "everyone funded");
        house.settle(id, proof);
    }

    function _releaseAll() internal {
        for (uint256 i; i < n; ++i) {
            if (!absent[i]) house.release(id, members[i]);
        }
    }

    function _balance(address who) internal returns (uint64) {
        return plaintextOf(usd.confidentialBalanceOf(who));
    }

    function _counts(uint256 debtor, uint256 creditor) internal view returns (bool) {
        return debtor != creditor && !absent[debtor] && !absent[creditor]
            && debtorSays[debtor][creditor] == creditorSays[debtor][creditor]
            && debtorSays[debtor][creditor] <= house.MAX_DEBT();
    }

    /// @dev What member `i` should end up ahead (+) or behind (-), from the clear-text numbers alone.
    function _expected(uint256 i) internal view returns (int256 net) {
        for (uint256 j; j < n; ++j) {
            if (_counts(j, i)) net += int256(uint256(debtorSays[j][i]));
            if (_counts(i, j)) net -= int256(uint256(debtorSays[i][j]));
        }
    }

    function _assertBalancesMatchPlainNetting() internal {
        for (uint256 i; i < n; ++i) {
            assertEq(int256(uint256(_balance(members[i]))) - int256(uint256(START)), _expected(i), "member net");
        }
        assertEq(_balance(address(house)), 0, "nothing left behind");
    }
}
