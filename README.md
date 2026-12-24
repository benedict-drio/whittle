# Whittle

Firms that owe each other cancel their debts under encryption and move only the difference.

Live on BNB Smart Chain testnet, using the Zama Protocol. Test money only, and the contracts have not been audited.

| Contract | Address on BSC testnet | Source |
|---|---|---|
| NettingHouse | [`0xB179A6bb554E99CcD00d65779de032AF7F76AeeC`](https://testnet.bscscan.com/address/0xB179A6bb554E99CcD00d65779de032AF7F76AeeC) | [exact match](https://repo.sourcify.dev/97/0xB179A6bb554E99CcD00d65779de032AF7F76AeeC) |
| PracticeTable | [`0x3D84833a0Ad4cF21F0796D15af3abBB7f5241275`](https://testnet.bscscan.com/address/0x3D84833a0Ad4cF21F0796D15af3abBB7f5241275) | [exact match](https://repo.sourcify.dev/97/0x3D84833a0Ad4cF21F0796D15af3abBB7f5241275) |

**A settled round:** five desks owed each other $4,650 and moved $800. Every balance changed exactly as plain netting says. [Every transaction](docs/evidence/round-2.json).

**Play a whole round, no wallet needed:** https://whittle-zeta.vercel.app/try. It takes two to three minutes.

## How a round works
1. **Seal.** Every member encrypts what it owes, and is owed by, every other member. Zeros are sealed too, so a row does not show who trades with whom.
2. **Net.** The contract matches the two sides of each debt and works out each member's position, all on encrypted numbers. A debt counts only if both sides sealed the same amount.
3. **Fund.** Every member makes the same call. Members in debt pay in; for the rest it moves an encrypted zero.
4. **Settle.** One answer becomes public: did everyone pay in full? If yes, positions are paid out. If not by the deadline, everyone is refunded.

## What is public
Who the members are, when they act, and whether the round settled. Rounds with five or more sealed rows can also publish two totals, if that was chosen when the round opened.

## Known limits
- One member can stall a round by not paying. The others get their money back, but lose the time.
- Funding a second time suggests to onlookers that a member was short the first time.
- All the other members together can work out one member's position, because they are its counterparties.

## The app
`web/` has the landing page and an example round you can play with: sit at any of five desks, change the amounts it can see, and watch what it would pay or receive. The sums are plain arithmetic, done in your browser. **Encrypt this row** encrypts one desk's numbers there with the Zama Protocol and asks the verifier on BSC testnet to judge them. No wallet needed.

`/try` is a whole round for a visitor with no wallet. One click opens a real round for five desks whose keys stay in the browser. You play desk D, the page plays the others, and you can sit at any desk to see what it can read. `PracticeTable.sol` lends the desks their gas and test dollars, with a daily limit.

`/round` opens a real round from a browser wallet. `/round/<number>` takes it to the end: seal your row, net the round, read what you pay or receive, fund, and settle or cancel. Two rounds were played this way on the public site with the Rabby extension as one desk and a script as the others: [round 5](docs/evidence/round-5.json) with five desks and [round 6](docs/evidence/round-6.json) with six. Both settled on BSC testnet with Zama's live service.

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

What was checked and how is in [docs/EVIDENCE.md](docs/EVIDENCE.md). Why it is built this way is in [docs/DECISIONS.md](docs/DECISIONS.md).

## License
MIT
