# Evidence
Proofs are append-only. Claims are re-checked against live state before anything is published.

## Claims
| # | Claim | Appears in | Proof | Status | Checked |
|---|---|---|---|---|---|
| C-1 | Firms that owe each other cancel their debts under encryption and move only the difference | README, site | E-001, E-002 | qualified: local tests and a fork, not yet on testnet | 2026-12-23 |
| C-2 | Nobody but the two parties can see whether a debt exists or matched | site, as a table of who can read what | E-001 | qualified: membership and timing are public, and calling fund a second time suggests a member was short | 2026-12-23 |

## Proofs
| # | Date | Shows | Proof |
|---|---|---|---|
| E-001 | 2026-12-23 | 34 contract tests pass. Removing the debt cap, the two-sided match, the all-funded check or the paid-once flag each makes at least one fail | `./scripts/ci.sh` |
| E-002 | 2026-12-23 | A three-member round settles in the deployed cUSDCMock, on a fork of BSC testnet | `BSC_FORK=true forge test --match-contract LiveToken` |
| E-003 | 2026-12-23 | Rows of 4, 10 and 30 numbers, encrypted by Zama's live service, are accepted by the verifier on BSC testnet. It refuses the same numbers from another account or for another contract. Read-only calls | `pnpm encryption` in e2e |
| E-004 | 2026-12-23 | Zama's live service decrypts public values on BSC testnet with a proof the chain accepts. The chain refuses a changed answer. Yes/no answers are encoded the way NettingHouse encodes them. Tested on other contracts' values, not on a round of ours | `pnpm decryption` in e2e |
| E-005 | 2026-12-23 | A five-firm round with live Zama encryption runs through open, seal, net, fund, cancel and refund on a local copy of BSC testnet. It does not show settlement or any decrypted result | `./scripts/rehearse.sh` |
| E-006 | 2026-12-23 | Chrome encrypts a desk's row of 8 numbers on the example page, and the verifier on BSC testnet accepts all 8. Neither amount typed for the test appears in any request the page sent. Read-only calls | "Encrypt this row" at `/play` |
| E-007 | 2026-12-23 | With the Rabby extension (0.94.21), the app connects, adds BSC testnet, opens a three-member round and seals a row encrypted in the browser. The contract records the row, and neither amount appears in the transaction. Declining in the wallet sends nothing. Run on a local copy of BSC testnet, not on testnet itself | `/round`, with the app built for the local copy |
| E-008 | 2026-12-23 | With Rabby (0.94.21) as one of five desks, the app takes a round from opening to settlement. The desk reads that it pays $150 and which debt did not match, all five balances change exactly as plain netting says, and the page shows the two published totals, $4,650 owed and $800 moved. Also run: a payment that fell short and was put right, a round cancelled with the payment returned, netting that stopped partway, and desks that never sealed. Run on a local chain with the cleartext copy of Zama's contracts from @fhevm/forge, so it does not show live encryption or live decryption | `/round`, with the app's chain settings pointed at the local chain |
| E-009 | 2026-12-23 | The app takes rounds of 6 and of 16 desks from opening to settlement, with Rabby as one desk. Every desk's balance changes exactly as plain netting says. One debt is sealed with two different amounts: both of its desks can read that it did not match, and every other scripted desk is refused. Run on the same local chain as E-008, so it does not show live encryption or live decryption | `/round`, with the app's chain settings pointed at the local chain |
| E-010 | 2026-12-24 | A visitor with no wallet plays a whole five-desk round in the app. One click opens it, the page plays the other four desks, the visitor can sit at every desk, and it settles with $4,650 owed and $800 moved. Sitting at desk E shows the debt that did not match, and sitting at desk A does not. Run on the same local chain as E-008, so it does not show live decryption | `/try`, with the app's chain settings pointed at the local chain |
| E-011 | 2026-12-24 | On a local copy of BSC testnet, a practice round starts in one transaction inside Zama's compute cap (about 2.1M gas), and all five rows are encrypted by Zama's live service and sealed in 13 to 15 seconds. An amount typed for the test appears in none of the page's requests | `/try`, with the app built for the local copy |
