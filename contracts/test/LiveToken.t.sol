// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {euint64} from "encrypted-types/EncryptedTypes.sol";
import {NettingHouse} from "../src/NettingHouse.sol";
import {NettingBase} from "./NettingBase.sol";

interface IMintable {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
}

interface IWrapper {
    function confidentialTotalSupply() external view returns (euint64);
    function wrap(address to, uint256 amount) external;
}

/// A whole round with the confidential test dollar that is deployed on BSC testnet, on a fork of that chain.
/// Needs a network, so it runs only with BSC_FORK=true.
contract LiveTokenTest is NettingBase {
    address internal constant USDC = 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC;
    IERC7984 internal constant CUSDC = IERC7984(0xbD875FBC6048461f703691793049Da082CeF9e78);
    uint256 internal constant EACH = 1_000e6;

    function setUp() public override {
        if (!vm.envOr("BSC_FORK", false)) return;
        super.setUp();
        // Set BSC_FORK_BLOCK to a recent block to let repeat runs read from Foundry's cache.
        uint256 at = vm.envOr("BSC_FORK_BLOCK", uint256(0));
        if (at == 0) fhevm.createSelectFork(getFhevmChain("testnet", "bnb_smart_chain_testnet"));
        else fhevm.createSelectFork(getFhevmChain("testnet", "bnb_smart_chain_testnet"), at);
        disableHCULimits();
        house = new NettingHouse(CUSDC);
    }

    function test_aRoundSettlesInTheDeployedTestDollar() public {
        vm.skip(!vm.envOr("BSC_FORK", false));
        // Encrypted before the fork, so the test has to give it a value. Balances do not depend on it.
        forkUnknown(IWrapper(address(CUSDC)).confidentialTotalSupply(), 1_000_000e6);
        n = 3;
        for (uint256 i; i < n; ++i) {
            (address a, uint256 k) = makeAddrAndKey(string.concat("fork member", vm.toString(i)));
            members.push(a);
            keys.push(k);
            vm.startPrank(a);
            IMintable(USDC).mint(a, EACH);
            IMintable(USDC).approve(address(CUSDC), EACH);
            IWrapper(address(CUSDC)).wrap(a, EACH);
            CUSDC.setOperator(address(house), type(uint48).max);
            vm.stopPrank();
        }
        id = house.open(members, 1 days, 1 days, false);
        _owe(0, 1, 500e6);
        _owe(1, 2, 450e6);
        _owe(2, 0, 400e6);
        _sealAll();
        _clearAll();
        _fundAll();
        _settle();
        _releaseAll();
        assertEq(decrypt(CUSDC.confidentialBalanceOf(members[0]), address(CUSDC), keys[0]), 900e6);
        assertEq(decrypt(CUSDC.confidentialBalanceOf(members[1]), address(CUSDC), keys[1]), 1_050e6);
        assertEq(decrypt(CUSDC.confidentialBalanceOf(members[2]), address(CUSDC), keys[2]), 1_050e6);
    }
}
