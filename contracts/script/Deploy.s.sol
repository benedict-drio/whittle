// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script} from "forge-std/Script.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {NettingHouse} from "../src/NettingHouse.sol";

/// Deploys NettingHouse for the confidential test dollar (cUSDCMock) on BSC testnet.
contract Deploy is Script {
    address internal constant CUSDC_MOCK = 0xbD875FBC6048461f703691793049Da082CeF9e78;

    function run() external returns (NettingHouse house) {
        require(block.chainid == 97, "BSC testnet only");
        vm.startBroadcast();
        house = new NettingHouse(IERC7984(CUSDC_MOCK));
        vm.stopBroadcast();
    }
}
