// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script} from "forge-std/Script.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {NettingHouse} from "../src/NettingHouse.sol";
import {ITestDollar, PracticeTable} from "../src/PracticeTable.sol";

/// Deploys NettingHouse for the confidential test dollar (cUSDCMock) on BSC testnet, and the table for practice rounds.
/// The practice table starts closed: its owner opens it with `set`, and sends it gas money.
contract Deploy is Script {
    address internal constant CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;

    address internal constant USDC_MOCK = 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC;

    function run() external returns (NettingHouse house, PracticeTable table) {
        require(block.chainid == 97, "BSC testnet only");
        vm.startBroadcast();
        house = new NettingHouse(IERC7984(CUSDC_MOCK));
        table = new PracticeTable(house, ITestDollar(USDC_MOCK));
        vm.stopBroadcast();
    }
}
