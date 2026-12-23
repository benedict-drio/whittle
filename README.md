# Quits

Firms that owe each other cancel their debts under encryption and move only the difference.

An early build for BNB Smart Chain testnet, using the Zama Protocol. Not deployed yet and not audited.

## How a round works
1. **Seal.** Every member encrypts what it owes, and is owed by, every other member. Zeros are sealed too, so a row does not show who trades with whom.
2. **Clear.** The contract matches the two sides of each debt and works out each member's position, all on encrypted numbers. A debt counts only if both sides sealed the same amount.
3. **Fund.** Every member makes the same call. Members in debt pay in; for the rest it moves an encrypted zero.
4. **Settle.** One answer becomes public: did everyone pay in full? If yes, positions are paid out. If not by the deadline, everyone is refunded.

## What is public
Who the members are, when they act, and whether the round settled. Rounds with five or more sealed rows can also publish two totals, if that was chosen when the round opened.

## Known limits
- One member can stall a round by not paying. The others get their money back, but lose the time.
- Funding a second time suggests to onlookers that a member was short the first time.
- All the other members together can work out one member's position, because they are its counterparties.

## Run the tests
You need [Foundry](https://getfoundry.sh) and [pnpm](https://pnpm.io).

```sh
./scripts/ci.sh
```

That installs the pinned packages and runs the formatter, the linter, the build, every test and the script checks. To also run a round in the test dollar deployed on BSC testnet, on a fork of that chain:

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

Zama cannot decrypt on a local copy, so the rehearsal ends in refunds instead of a settlement. `pnpm round` runs the same round on BSC testnet itself and compares every balance with plain netting. It has not been run yet, because the contract is not deployed.

What was checked and how is in [docs/EVIDENCE.md](docs/EVIDENCE.md). Why it is built this way is in [docs/DECISIONS.md](docs/DECISIONS.md).

## License
MIT
