# Context
Facts about what this project depends on, each checked on 2026-12-23. Read before touching an integration.

## Network
BNB Smart Chain testnet, chain ID 97. RPC: https://bsc-testnet-rpc.publicnode.com. Explorer: https://testnet.bscscan.com.
Zama testnet relayer: https://relayer.testnet.zama.org.

## Packages (contracts/package.json, exact pins)
@fhevm/solidity 0.14.9 · @fhevm/forge 0.14.2 · @openzeppelin/confidential-contracts 0.5.3 · @openzeppelin/contracts 5.6.1 · forge-std 1.11.0 · forge 1.8.3 · solc 0.8.27

## Contracts we call
| Name | Address | Checked |
|---|---|---|
| cUSDCMock (ERC-7984, 6 decimals) | 0xbD875FBC6048461f703691793049Da082CeF9e78 | address published by Zama for BSC testnet; name, decimals, rate 1 and ERC-7984 support read onchain |
| USDCMock (open mint) | 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC | the token cUSDCMock wraps; mint used in the fork test |
| Zama FHEVM executor | 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08 | Zama docs, chains and RPC page |

## Compute caps (read onchain)
20,000,000 HCU per transaction and 5,000,000 per dependent chain. Costs at 16 members: one row 9,645,032 · request outcome 375,000. At any size: position 586,032 · fund 706,064 · release 586,032 (measured with our test token).

## Traps
- @fhevm/solidity's `latest` tag is 0.13.4. The version Zama's install guide uses is 0.14.9, under `next`.
- OpenZeppelin 0.5.3 declares a peer on @fhevm/solidity 0.11.1. We override it; the tests cover the pair.
- Encrypted integers wrap silently on overflow (D-003).
- A confidential transfer that is short of balance moves zero and does not revert (D-004).
- @fhevm/forge's built-in BSC testnet RPC now needs an API key; foundry.toml overrides it.
- In a fork test, encrypted values from before the fork need `forkUnknown`, the token's total supply included.
- The first deposit a contract ever receives emits one event fewer. That depends on order, not on who sends it.
