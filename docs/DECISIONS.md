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

## D-006 · The name is Whittle · 2026-12-23 · accepted
**Context:** the product cuts a pile of debts down to a small payment.
**Decision:** call it Whittle. A search on 2026-12-23 found no payments or crypto product with the name; some small, unrelated developer tools use it.
**Consequences:** the contract keeps its descriptive name, NettingHouse. Its netting step is `net()`, because Zama's documentation uses "clear" for decrypted values.

## D-007 · A carved block and a board of keys · 2026-12-23 · accepted
**Context:** netting is hard to picture, and what stays hidden is harder.
**Decision:** the landing page shows a block with one layer for each debt, carved so its waist is to the block as what moves is to what was owed. The example round is a board of keys, where a desk can read only its own row and column.
**Alternatives:** two other directions, also rendered in 3D: cords strung between the desks, and a full-screen keyboard.
**Consequences:** the block arrives as a picture and becomes live 3D when ready, so the page works without WebGL or JavaScript.

## D-008 · Red Hat Display and Red Hat Text · 2026-12-23 · accepted
**Context:** the product is mostly money figures, which must be clear and line up in columns.
**Decision:** Red Hat Display for headings and figures, Red Hat Text for reading, Stack Sans Notch for the name only. All three are under the SIL Open Font License.
**Alternatives:** five other families, set side by side on the real screen. Some had digits that did not align, others uneven spacing around "$" and ",".

## D-009 · The logo is a block with three cuts · 2026-12-23 · accepted
**Context:** the mark has to read at 16 pixels, on light and dark tabs.
**Decision:** a blue block whose three cuts show the orange and pink layers under it and leave a W. It is the favicon, the home-screen icon and the header mark.
**Alternatives:** four drawn versions of the carved block's outline and of a plain W. At small sizes the outlines looked like a spool or an hourglass.

## D-010 · Motion explains, or it is left out · 2026-12-23 · accepted
**Decision:** the block is carved once on arrival, with the slider following. Keys turn over when their reader changes, and a new result settles into place. Nothing else moves on its own.
**Consequences:** none of it plays for people who ask for reduced motion. Keyboard changes on the board are instant, and touching the slider stops the opening.

## D-011 · Every desk gets the same test dollars · 2026-12-23 · accepted
**Context:** turning plain test dollars into confidential ones shows the amount to everyone. A desk that converted only what it owes would publish its position. The token also refuses a payment, even of zero, from an account that has never held any.
**Decision:** the app offers one amount, $1,000,000, to every desk, whatever its result.
**Consequences:** a desk that owes more than that has to top up again, and onlookers can see that it did. With real money, a desk would have to hold a confidential balance before the round.

## D-012 · One button settles and pays everyone · 2026-12-23 · accepted
**Context:** the contract pays one desk per call, and anyone may make the calls.
**Decision:** settling also pays out, with as many payments in one transaction as Zama's compute limit allows, through the public Multicall3 contract.
**Consequences:** nobody has to come back to collect, so collecting cannot show who was owed. The contract stays as it is.

## D-013 · Visitors play real rounds with money we lend them · 2026-12-24 · accepted
**Context:** most visitors have no wallet and no test BNB, so they could only see the example, which is plain arithmetic.
**Decision:** one click opens a real round for five new desks, whose keys are made and kept in the visitor's browser. A small contract, PracticeTable, gives them gas and test dollars and opens the round in one transaction. The page plays four of the desks, and the visitor can sit at any of them.
**Alternatives:** a server that signs for the desks, which would mean a server that can read every debt. A recorded round, which nobody could change or check.
**Consequences:** we pay the gas, so the contract limits how many rounds start each day. The server's key can start rounds and nothing else. Gas that is not used goes back to the contract. NettingHouse does not know which rounds are practice.

## D-014 · A settled round is shown as the block, with equal layers · 2026-12-24 · accepted
**Context:** on the landing page the block has one layer for each debt. In a real round the size of each debt is hidden.
**Decision:** a round that published its totals gets the same block, cut to scale, with equal layers and a sentence saying why.

## D-015 · The site carries the records of settled rounds · 2026-12-24 · accepted
**Context:** a visitor should be able to open every transaction of a round from its page. The public node we use drops events after a few hours and searches 10,000 blocks at a time, so an old round cannot be looked up from the browser.
**Decision:** the page of a round we saved shows the totals and transactions in `docs/evidence`, copied into the app by `scripts/saved-rounds.ts`. A recent round is looked up live. Any other gets a link to the contract. Whether a round settled is always read from the chain.
**Consequences:** the checks fail when the copy and the evidence differ. A finished round is also sent as text, so it can be read without JavaScript.
