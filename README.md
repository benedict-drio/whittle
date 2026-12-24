# Whittle

**Firms that owe each other cancel their debts under encryption and move only the difference.**

[![Owe $4,650. Move $800. A block of six coloured layers, one for each debt, carved down to a narrow waist.](web/src/app/opengraph-image.png)](https://whittle-zeta.vercel.app)

At the end of a day, a trading desk can owe several others and be owed by several others. Paid one debt at a time, it needs cash for every payment, even when most of that money is about to come back. Stablecoins "settle in seconds yet still require 100% prefunding" ([Fintech Brainfood](https://www.fintechbrainfood.com/p/netting)). Banks fixed this long ago by netting: on CHIPS, the US dollar network, $1 of funding supports about $26 of payments ([The Clearing House](https://www.theclearinghouse.org/payment-systems/chips)).

But normally, whoever does the netting sees who owes whom, and how much. Do it in the open on a public chain, and everyone does.

Whittle gives that job to a contract that cannot read the numbers. Each desk encrypts its debts in the browser. The contract cancels them with the Zama Protocol's fully homomorphic encryption, tells each desk its own result and nobody else's, then collects and pays out the differences in a confidential dollar. **You see what you owe before you pay.**

It runs on BNB Smart Chain testnet, with test money. The contracts have not been audited.

## Start here

| | Takes | You need |
|---|---|---|
| **[Play a whole round](https://whittle-zeta.vercel.app/try)** on BSC testnet. Sit at desk D, then at E, then at A, and compare what each one can read | about 3 minutes | nothing, not even a wallet |
| **[See a settled round](https://whittle-zeta.vercel.app/round/6)**: six desks, $5,900 owed, $1,050 moved. [Every transaction](docs/evidence/round-6.json) | 1 minute | nothing |
| **[Read the contract](contracts/src/NettingHouse.sol)**: the whole of the netting is one file | 10 minutes | nothing |
| **[Open your own round](https://whittle-zeta.vercel.app/round)** with two or more other addresses | as long as they take | a wallet and a little test BNB. Tested with Rabby |

## The judging criteria, answered

### Use case
> *Does confidentiality unlock something that wasn't possible before? Would the application break if the data were public?*

Yes to both. A debt counts only if both desks sealed the same amount. If the first desk's amount were public, the second could copy it, and agreement would prove nothing. Public debts would also show every rival who a desk trades with, and for how much.

What it unlocks is netting where the contract that does the sums and moves the money cannot read either.

### Confidentiality design
> *What stays encrypted, and who can decrypt it?*

| | That desk | The other side of the debt | Everyone else |
|---|---|---|---|
| The amount of a debt | yes | yes, it sealed its own copy | no |
| Whether a debt matched | yes | yes | no |
| What a desk pays or receives | yes | no | no |
| Who is in the round, when they act, whether it settled | yes | yes | yes |

"Everyone else" includes the other desks, whoever opened the round, and us. Three rules keep the steps themselves from giving it away:

- **Every desk seals a number for every other desk, zeros included,** so a row does not show who it trades with ([`seal`](https://github.com/benedict-drio/whittle/blob/8f9ef70/contracts/src/NettingHouse.sol#L146)).
- **Every desk makes the same payment call,** even when it owes nothing. That call moves an encrypted zero ([`fund`](https://github.com/benedict-drio/whittle/blob/8f9ef70/contracts/src/NettingHouse.sol#L262)).
- **Only one answer is made public:** did everyone pay in full? It does not say who fell short ([`requestOutcome`](https://github.com/benedict-drio/whittle/blob/8f9ef70/contracts/src/NettingHouse.sol#L291)). A round of five or more can also agree, before anyone seals, to publish two totals.

What can still be worked out is under [Known limits](#known-limits).

### Functionality
> *Does it work end-to-end on BNB Smart Chain testnet?*

Yes, with Zama's live service. By 24 December 2026, thirteen rounds had settled there, all of them played by us or our scripts. In the ones we checked desk by desk, every balance changed exactly as plain netting says.

| Contract | Address on BSC testnet | Source |
|---|---|---|
| NettingHouse | [`0xB179A6bb554E99CcD00d65779de032AF7F76AeeC`](https://testnet.bscscan.com/address/0xB179A6bb554E99CcD00d65779de032AF7F76AeeC) | [exact match](https://repo.sourcify.dev/97/0xB179A6bb554E99CcD00d65779de032AF7F76AeeC) |
| PracticeTable, which lends visitors their gas | [`0x3D84833a0Ad4cF21F0796D15af3abBB7f5241275`](https://testnet.bscscan.com/address/0x3D84833a0Ad4cF21F0796D15af3abBB7f5241275) | [exact match](https://repo.sourcify.dev/97/0x3D84833a0Ad4cF21F0796D15af3abBB7f5241275) |

### UX
> *Does it make working with encrypted state feel simple?*

One click starts a real round, with no wallet to install. A desk types plain amounts and reads one plain sentence back: "You pay $150". When a debt does not match, the page names the other desk to call. Anything a desk cannot read is marked "Hidden". Whole rounds have been played in Chrome, in Firefox and in WebKit, the engine Safari is built on.

### Mainnet readiness
> *Is the code clean, well-tested, and documented?*

- **Tested:** 41 contract tests, from random webs of debts compared with plain netting to desks that collude, stall or bring a false proof. A script takes ten rules out of the contract one at a time, and each time a test fails.
- **Nobody in charge:** NettingHouse has no owner, no fee and no upgrade. If a round is not funded in time, anyone can cancel it, and every payment goes back.
- **Documented:** [what was checked, and how](docs/EVIDENCE.md), [why it is built this way](docs/DECISIONS.md), and [what we learned about the tools](docs/CONTEXT.md).
- **Still missing:** an audit, the Zama Protocol on BNB Chain mainnet, which [Zama plans for 2027](https://www.zama.org/post/zama-developer-program-mainnet-season-6-build-confidential-finance-on-bnb-chain), and a confidential dollar that desks really hold.

## Check it without trusting this page

No wallet and no keys. The first two only read the chain, and all of them need [Foundry](https://getfoundry.sh).

```sh
HOUSE=0xB179A6bb554E99CcD00d65779de032AF7F76AeeC
RPC=https://bsc-testnet-rpc.publicnode.com

# Round 6 is in phase 4, settled
cast call $HOUSE "round(uint256)(uint8)" 6 --rpc-url $RPC

# What the public can see of one desk: three yes-or-no steps, then six encrypted values
cast call $HOUSE "seatOf(uint256,address)((bool,bool,bool,bytes32,bytes32,bytes32,bytes32,bytes32,bytes32))" \
  6 0x082C3B637B28FC1bC072D63BD6B565C21e0Eb207 --rpc-url $RPC

# Every test, from a clean clone. Also needs Node 24 or later, and pnpm
git clone https://github.com/benedict-drio/whittle.git && cd whittle && ./scripts/ci.sh

# Then break the contract's rules one at a time, on temporary copies, and watch a test notice
node scripts/break-rules.ts
```

## How a round works
1. **Seal.** Every desk encrypts what it owes, and is owed by, every other desk. A round has 3 to 16 desks.
2. **Net.** The contract compares the two sides of each debt and adds up each desk's position, all on encrypted numbers. If the two sides differ, the debt is left out, and only those two desks can see that.
3. **Fund.** Each desk reads what it pays or receives before it is asked for any money. Desks that owe pay in, and the rest make the same call for nothing.
4. **Settle.** Did everyone pay in full? If yes, each desk is paid what it is due. If not by the deadline, everyone is refunded.

## How it compares
Private netting is not a new idea. [Cycles](https://cycles.money/prime) offers it to trading firms by invitation, with trusted hardware and zero-knowledge proofs, and what is left over can be settled off its platform. Whittle does the arithmetic on encrypted numbers in the contract, and the same contract moves the money.

## Known limits
- One desk can stall a round by not paying. The others get their money back, but lose the time.
- Paying in a second time suggests to onlookers that a desk was short the first time.
- All the other desks together can work out one desk's position, because they are its counterparties.
- Two desks can agree on a debt that never existed. That moves money only between the two of them.
- Decryption relies on Zama's network to follow the permissions the contract sets.

## The app
`web/` has the landing page and an example round you can play with: sit at any of five desks, change the amounts it can see, and watch what it would pay or receive. The sums are plain arithmetic, done in your browser. **Encrypt this row** encrypts one desk's numbers there with the Zama Protocol and asks the verifier on BSC testnet to judge them. No wallet needed.

`/try` is a whole round for a visitor with no wallet. One click opens a real round for five desks whose keys stay in the browser. You play desk D, the page plays the others, and you can sit at any desk to see what it can read. `PracticeTable.sol` lends the desks their gas and test dollars, with a daily limit.

`/round` opens a real round from a browser wallet. `/round/<number>` takes it to the end: seal your row, net the round, read what you pay or receive, fund, and settle or cancel. Three rounds were played this way on the public site with the Rabby extension as one desk and a script as the others: [round 5](docs/evidence/round-5.json) and [round 8](docs/evidence/round-8.json) with five desks, and [round 6](docs/evidence/round-6.json) with six. All settled on BSC testnet with Zama's live service.

```sh
cd web
pnpm install
pnpm dev
```

## Run the tests
You need [Foundry](https://getfoundry.sh) and [pnpm](https://pnpm.io).

```sh
./scripts/ci.sh
```

That installs the pinned packages and runs the formatter, the linter, every test, the script checks and the app's build. To also run a round in the test dollar deployed on BSC testnet, on a fork of that chain:

```sh
cd contracts
BSC_FORK=true forge test --match-contract LiveToken
```

## Try it against Zama's live testnet service
These need Node 24 or later, but no wallet and no test BNB. Run `pnpm install` in `e2e` first.

```sh
cd e2e
pnpm encryption   # encrypt rows, and have the chain's verifier judge them
pnpm decryption   # decrypt values that are already public, and have the chain judge the proofs
cd ..
./scripts/rehearse.sh   # a whole five-firm round on a local copy of BSC testnet
```

Zama cannot decrypt on a local copy, so the rehearsal ends in refunds instead of a settlement. `pnpm round` plays the same round on BSC testnet itself and compares every balance with plain netting. It takes about two minutes. It needs `HOUSE_ADDRESS=0xB179A6bb554E99CcD00d65779de032AF7F76AeeC` and a key with 0.02 test BNB in `.env.local`.

## License
MIT
