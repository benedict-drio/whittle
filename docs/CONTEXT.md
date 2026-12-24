# Context
Facts about what this project depends on, each checked on 2026-12-23. Read before touching an integration.

## Network
BNB Smart Chain testnet, chain ID 97. RPC: https://bsc-testnet-rpc.publicnode.com. Explorer: https://testnet.bscscan.com.
Zama testnet relayer: https://relayer.testnet.zama.org.

## Packages (contracts/package.json, exact pins)
@fhevm/solidity 0.14.9 · @fhevm/forge 0.14.2 · @openzeppelin/confidential-contracts 0.5.3 · @openzeppelin/contracts 5.6.1 · forge-std 1.11.0 · forge 1.8.3 · solc 0.8.27

e2e/package.json, exact pins: @zama-fhe/sdk 3.10.0 · viem 2.58.15 · typescript 7.1.2. Zama's testnet relayer needs no API key.

## Zama's live service, timed from Node on one connection
| Step | Time |
|---|---|
| First encryption in a process | 12 to 13 s, of which about 8 s is setup: 18 requests in sequence and a 4.6 MB download |
| Every row after that, from 4 to 30 numbers | 3.5 to 5 s |
| Public decryption with proof | 2.7 to 4.2 s |

In Chrome, on the same connection: the first row took 12 to 14 s, of which 5 to 6 s was fetching the library and key (7.6 MB). Later rows took about 5 s. These are with the page isolated (COOP `same-origin`, COEP `credentialless`), which lets the encryption use several threads.
Safari's engine ignores `credentialless` and falls back to one thread, so the app sends `require-corp` instead (2026-12-24). In WebKit 27.2 encrypting the first row went from 18 s to 8 s on a local build and 12 s on the public site. Chrome and Firefox took 8 s on the local build. With `require-corp`, anything loaded from another site must allow it (CORS or CORP); the RPC, the relayer and Zama's files do.

Input proofs are 326 bytes for 4 numbers, 518 for 10 and 1,158 for 30.

## Contracts we call
| Name | Address | Checked |
|---|---|---|
| cUSDCMock (ERC-7984, 6 decimals) | 0xbD875FBC6048461f703691793049Da082CeF9e78 | address published by Zama for BSC testnet; name, decimals, rate 1 and ERC-7984 support read onchain |
| USDCMock (open mint) | 0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC | the token cUSDCMock wraps; mint used in the fork test |
| Zama ACL | 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36 | SDK's BSC testnet preset; permissions read by the round script |
| Zama KMS verifier | 0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB | SDK's BSC testnet preset; accepted live proofs |
| Zama FHEVM executor | 0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08 | Zama docs, chains and RPC page |

## Compute caps (read onchain)
20,000,000 HCU per transaction and 5,000,000 per dependent chain. Costs at 16 members: one row 9,645,032 · request outcome 375,000. At any size: position 586,032 · fund 706,064 · release 586,032 (measured with our test token).

Gas on Zama's deployed contracts, measured on a fork of BSC testnet: one row 1.43M at 6 desks and 4.05M at 16; every position 2.57M at 6 and 6.78M at 16. At 16 desks two rows fit in one transaction, and the compute cap refuses three, so netting takes 9 transactions.

## Traps
- @fhevm/solidity's `latest` tag is 0.13.4. The version Zama's install guide uses is 0.14.9, under `next`.
- OpenZeppelin 0.5.3 declares a peer on @fhevm/solidity 0.11.1. We override it; the tests cover the pair.
- Encrypted integers wrap silently on overflow (D-003).
- A confidential transfer that is short of balance moves zero and does not revert (D-004).
- @fhevm/forge's built-in BSC testnet RPC now needs an API key; foundry.toml overrides it.
- In a fork test, encrypted values from before the fork need `forkUnknown`, the token's total supply included.
- The first deposit a contract ever receives emits one event fewer. That depends on order, not on who sends it.
- The Zama SDK's encryption threads keep a Node process alive after `terminate()`. Scripts must exit explicitly.
- One first encryption took 110 s instead of about 13, cause unknown. An app should do Zama's setup at page load and show progress.
- A rehearsal takes about three minutes. About one is the netting step, probably because the local copy reads contract state from the public RPC as it goes. Not a measure of live speed.
- bsc-testnet-rpc.publicnode.com limits log queries to 10,000 blocks, and answered "pruned history unavailable" for events about three hours old (2026-12-24). Right after a transaction it can know the new state a few seconds before it lists the event. bsc-testnet.drpc.org failed 12 of 60 requests.
- anvil charges 1 gwei by default. BSC testnet's price was 0.1 gwei.
- Rabby reports an unknown network as error -32603 with the reason only in the message, not as the usual 4902. The app checks both.
- Rabby cannot simulate transactions on BSC testnet. It shows "Simulation Not Supported" and the raw data, and signing still works.
- Two transactions sent at once from one wallet can take the same nonce, so the app sends one at a time.
- The SDK's browser worker gets 10 s to start by default, too short for a slow connection. The app raises it to 120 s.
- MetaMask's site scanner rates whittle-zeta.vercel.app "BLOCK" (checked 2026-12-23), so MetaMask may refuse to work with the live site. Rabby connects to it with a "very low popularity" notice.
- A dropped connection while Zama's library or key downloads fails the whole setup. The app tries three times before it says so.
- To test decryption and settlement locally: `@fhevm/forge` puts a cleartext copy of Zama's contracts on a plain anvil node (chain 31337), and the SDK's `cleartext()` relayer reads it. Three things are needed. An empty contract at Foundry's cheatcode address, because the copy calls it. The gateway id and verifying addresses from `LibFhevmCleartextConfig.sol`, because the SDK's `anvil` preset has others. And `--block-time 1`, because a permit signed after the last block counts as from the future.
- The gas a step needs depends on what others did in the same block. An exact estimate failed when four desks wrapped at once. The app adds 30%.
- The token reverts if the payer has never held a balance, even for a payment of zero.
- USDCMock mints at most 1,000,000 at a time.
- The local cleartext copy spends more than twice the gas of the deployed contracts on a 16-desk row (9.4M against 4.0M). Netting there takes 18 transactions instead of 9.
- A permission to read is dated by the computer's clock. If the chain's latest block is older, a read can be refused for a few seconds. Likely cause, not proven; the app keeps retrying for two minutes.
- `cast gas-price` shows 0 on BSC testnet, because it reads the base fee. `eth_gasPrice`, which the app uses, says 0.1 gwei.
- anvil adds 1 gwei to its suggested price, so gas money on a local copy has to be about ten times what testnet needs.
- On a local copy, a five-desk netting takes 40 s to estimate, because its state is fetched again each time. The same work took about 0.3 s on two public testnet nodes (2.3 s the first time), measured with a read-only call that carried the contract's code.
- Gas on Zama's deployed contracts for a five-desk round: start a practice round 2.1M, seal one row 1.1M, net everything 7.4M in one transaction.

## Live on BSC testnet, 2026-12-24
- NettingHouse 0xB179A6bb554E99CcD00d65779de032AF7F76AeeC, PracticeTable 0x3D84833a0Ad4cF21F0796D15af3abBB7f5241275. Both cost 4.5M gas together. `forge verify-contract --verifier sourcify --chain 97` needs no key.
- Zama's service on our own values: five desks reading a balance 4 to 5 s, five desks reading a position 13 s, the public yes or no with its proof 11 s, two public totals 3.5 s.
- A practice round spends about 0.0023 test BNB at 0.1 gwei, 0.00025 of it by the server's key. The rest of the 0.0054 it is lent comes back.
- Zama's public key is a 4.6 MB download that a weak connection can cut off. The SDK reports it as `ENCRYPTION_FAILED` and not retryable, but trying again works.
- Rabby on the public site, measured in rounds 5 and 6: open 9 s, seal 22 to 44 s (Zama's library loads first), net 10 to 14 s, read a result 18 to 22 s, fund 15 to 18 s, settle and pay out 23 to 28 s. The two rounds cost the wallet 0.0033 BNB together. Netting six desks takes two confirmations, settling them three.
- If the encryption worker's script (4.9 MB) fails to load, the SDK encrypts on the page's own thread instead and warns "Encrypt offload unavailable". Seen on a connection that cuts off large downloads; sealing still worked.
- Reading a value takes about 11 s on testnet and no time on the local chain, so the local chain hides faults that show only while the app waits. Watch every waiting state on testnet too.

**Gas price on BSC testnet** (2026-12-24): the node's quote follows what others pay. In 400 blocks more than half of the transactions paid 1 gwei, but blocks also took 0.1 gwei all along, and the quote is usually 0.1 to 0.12. When it jumps to 1 gwei, an account holding a small fixed amount cannot pay it. Practice desks therefore never offer more than 0.15 gwei.
