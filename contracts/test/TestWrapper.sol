// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {
    ERC7984ERC20Wrapper
} from "@openzeppelin/confidential-contracts/token/ERC7984/extensions/ERC7984ERC20Wrapper.sol";

/// @dev A plain dollar with an open mint, capped like the one on BSC testnet. Tests only.
contract TestPlainDollar is ERC20("Test Plain Dollar", "tpUSD") {
    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        require(amount <= 1_000_000e6, "too much at once");
        _mint(to, amount);
    }
}

/// @dev OpenZeppelin's confidential wrapper around it. Tests only.
contract TestWrappedDollar is ZamaMultiChainConfig, ERC7984ERC20Wrapper {
    constructor(IERC20 plain) ERC7984("Test Wrapped Dollar", "twUSD", "") ERC7984ERC20Wrapper(plain) {}
}
