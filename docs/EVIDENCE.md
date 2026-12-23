# Evidence
Proofs are append-only. Claims are re-checked against live state before anything is published.

## Claims
| # | Claim | Appears in | Proof | Status | Checked |
|---|---|---|---|---|---|
| C-1 | Firms that owe each other cancel their debts under encryption and move only the difference | README | E-001, E-002 | qualified: local tests and a fork, not yet on testnet | 2026-12-23 |
| C-2 | Nobody but the two parties can see whether a debt exists or matched | nowhere yet | E-001 | qualified: membership and timing are public, and calling fund a second time suggests a member was short | 2026-12-23 |

## Proofs
| # | Date | Shows | Proof |
|---|---|---|---|
| E-001 | 2026-12-23 | 34 contract tests pass. Removing the debt cap, the two-sided match, the all-funded check or the paid-once flag each makes at least one fail | `./scripts/ci.sh` |
| E-002 | 2026-12-23 | A three-member round settles in the deployed cUSDCMock, on a fork of BSC testnet | `BSC_FORK=true forge test --match-contract LiveToken` |
