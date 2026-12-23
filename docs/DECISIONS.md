# Decisions
Append-only. To change a decision, add a new entry that supersedes it.

## D-001 · Build confidential multilateral netting, on the Zama track · 2026-12-23 · accepted
**Context:** stablecoin payments settle gross. Netting needs someone to see every firm's book.
**Decision:** net debts under encryption on BNB Smart Chain testnet and settle the difference in a confidential dollar.
**Consequences:** one track; testnet only, since the protocol's BNB Chain mainnet is planned for 2027.

## D-002 · Full-width rows and two-sided matching · 2026-12-23 · accepted
**Context:** naming a creditor in a call shows who trades with whom, even when the amount is hidden.
**Decision:** each member seals two numbers for every other member, zeros included. A debt counts only when both agree.
**Alternatives:** one call per debt, cheaper and unlimited in size, but the debt graph is public.
**Consequences:** at most 16 members a round, the most that fits in one input proof (2,048 bits).

## D-003 · Cap each debt at 2^59 units · 2026-12-23 · accepted
**Context:** encrypted 64-bit sums wrap silently. Colluding members could wrap a total to zero, owe nothing, and be paid from other members' deposits.
**Decision:** a debt above 2^59 (about 576 billion dollars) does not count. Fifteen of them still fit in 64 bits.

## D-004 · All or nothing, with one public answer · 2026-12-23 · accepted
**Context:** a confidential transfer that is short of balance moves zero and does not revert.
**Decision:** compare what arrived with what was due, combine into one encrypted yes or no, and publish only that. A "no" can be asked again until the funding deadline; after it, everyone is refunded.
**Consequences:** one member can stall a round by not paying. It costs the others time, not money.

## D-005 · Totals are public only by prior agreement, from 5 sealed rows · 2026-12-23 · accepted
**Context:** in a three-member round, the total of all debts gives each member the debts between the other two.
**Decision:** the opener fixes the choice before anyone seals, and rounds with fewer than 5 sealed rows never publish.
**Consequences:** in larger rounds a member still learns the sum of the debts it is not party to.
