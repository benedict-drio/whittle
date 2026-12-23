// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {NettingHouse} from "./NettingHouse.sol";

interface ITestDollar is IERC20 {
    function mint(address to, uint256 amount) external;
}

interface IWrappedDollar {
    function wrap(address to, uint256 amount) external;
}

/// @title PracticeTable
/// @notice Lets a visitor with no wallet play a real round. One call gives five fresh desks gas and test dollars and
///         opens a round for them. Testnet only: it depends on a dollar that anyone can mint.
/// @dev The host is a key on a web server, so it is trusted with little: it can start `perDay` rounds a day and nothing
///      else. The owner keeps everything else. Practice rounds get no special treatment from NettingHouse.
contract PracticeTable {
    uint256 public constant DESKS = 5;
    /// @dev The most the test dollar mints at once. The same for every desk, because wrapping shows its amount.
    uint256 public constant DOLLARS = 1_000_000e6;
    uint32 public constant WINDOW = 1 hours;

    NettingHouse public immutable HOUSE;
    ITestDollar public immutable DOLLAR;
    IWrappedDollar public immutable WRAPPED;
    address public immutable OWNER;

    address public host;
    uint32 public perDay;
    /// @notice Gas money for the visitor's own desk, which nets and settles, and for each of the others.
    uint96 public gasForPlayer;
    uint96 public gasForOthers;

    uint256 private _day;
    uint256 private _startedToday;

    event PracticeStarted(uint256 indexed roundId);
    event Changed(address indexed host, uint32 perDay, uint96 gasForPlayer, uint96 gasForOthers);

    error NotTheOwner();
    error NotTheHost();
    error NoneLeftToday();
    error ApprovalRefused();
    error GasMoneyRefused(address desk);

    modifier onlyOwner() {
        _onlyOwner();
        _;
    }

    constructor(NettingHouse house, ITestDollar dollar) payable {
        HOUSE = house;
        DOLLAR = dollar;
        WRAPPED = IWrappedDollar(address(house.TOKEN()));
        OWNER = msg.sender;
        if (!dollar.approve(address(house.TOKEN()), type(uint256).max)) revert ApprovalRefused();
    }

    /// @notice Gas left over from a practice round comes back here.
    receive() external payable {}

    /// @notice Open a round for five desks, each with gas money and the same test dollars.
    /// @param player Which of the five the visitor sits at first.
    function start(address[] calldata desks, uint256 player) external returns (uint256 roundId) {
        if (msg.sender != host) revert NotTheHost();
        if (left() == 0) revert NoneLeftToday();
        if (desks.length != DESKS) revert NettingHouse.BadMemberCount(desks.length);
        uint256 today = block.timestamp / 1 days;
        if (_day != today) (_day, _startedToday) = (today, 0);
        ++_startedToday;

        // Opening first checks the desks: no zero address and none twice.
        roundId = HOUSE.open(desks, WINDOW, WINDOW, true);
        for (uint256 i; i < DESKS; ++i) {
            // Five desks, always, and both dollars are fixed when this is deployed.
            // forge-lint: disable-next-item(calls-loop)
            DOLLAR.mint(address(this), DOLLARS);
            // forge-lint: disable-next-item(calls-loop)
            WRAPPED.wrap(desks[i], DOLLARS);
        }
        emit PracticeStarted(roundId);
        for (uint256 i; i < DESKS; ++i) {
            // Desks are plain accounts. The gas limit keeps a contract among them from doing anything.
            // forge-lint: disable-next-item(calls-loop, return-bomb)
            (bool ok,) = desks[i].call{value: i == player ? gasForPlayer : gasForOthers, gas: 2300}("");
            if (!ok) revert GasMoneyRefused(desks[i]);
        }
    }

    /// @notice How many more practice rounds can start today (UTC), by the limit and by the money here.
    function left() public view returns (uint256) {
        uint256 started = _day == block.timestamp / 1 days ? _startedToday : 0;
        uint256 byLimit = perDay > started ? perDay - started : 0;
        uint256 each = uint256(gasForPlayer) + (DESKS - 1) * gasForOthers;
        uint256 byMoney = each == 0 ? byLimit : address(this).balance / each;
        return byLimit < byMoney ? byLimit : byMoney;
    }

    function set(address newHost, uint32 newPerDay, uint96 player, uint96 others) external onlyOwner {
        (host, perDay, gasForPlayer, gasForOthers) = (newHost, newPerDay, player, others);
        emit Changed(newHost, newPerDay, player, others);
    }

    function withdraw() external onlyOwner {
        (bool ok,) = OWNER.call{value: address(this).balance}("");
        if (!ok) revert GasMoneyRefused(OWNER);
    }

    function _onlyOwner() private view {
        if (msg.sender != OWNER) revert NotTheOwner();
    }
}
