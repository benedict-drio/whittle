// Runs one whole round on BSC testnet: five firms seal their debts with Zama's live encryption,
// the contract nets them, everyone funds, the round settles, and each firm decrypts what
// happened to its own balance. The result is compared with plain netting done here.
//
//   HOUSE_ADDRESS=0x… node --env-file=../.env.local src/round.ts [--save]
//
// With REHEARSAL_RPC_URL set to a local copy of testnet (scripts/rehearse.sh does this), every
// step up to asking for the outcome is the same, encryption included. Zama's service cannot see
// a local copy, so nothing can be decrypted there: the rehearsal cancels the round and takes the
// refund path instead.
import type { EncryptResult } from "@zama-fhe/sdk";
import { mkdirSync, writeFileSync } from "node:fs";
import {
  concatHex,
  createTestClient,
  createWalletClient,
  createPublicClient,
  encodeAbiParameters,
  formatEther,
  getAddress,
  http,
  keccak256,
  parseEventLogs,
  stringToHex,
  type Abi,
  type Address,
  type ContractFunctionArgs,
  type ContractFunctionName,
  type Hex,
  type PrivateKeyAccount,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { aclAbi, houseAbi, Phase, tokenAbi } from "./abi.ts";
import { ACL, CUSDC, RPC_URL, USDC, zamaFor } from "./zama.ts";

const usd = (dollars: number) => BigInt(dollars) * 1_000_000n;
const show = (amount: bigint) => `$${(Number(amount) / 1e6).toLocaleString("en-US")}`;
const env = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
};

// ---------------------------------------------------------------- the round

const FIRMS = ["A", "B", "C", "D", "E"] as const;
const N = FIRMS.length;
/** [debtor, creditor, what the debtor seals, what the creditor seals] */
const DEBTS: [number, number, bigint, bigint][] = [
  [0, 1, usd(1_200), usd(1_200)],
  [1, 2, usd(1_100), usd(1_100)],
  [2, 0, usd(1_000), usd(1_000)],
  [2, 3, usd(450), usd(450)],
  [3, 1, usd(600), usd(600)],
  [4, 0, usd(300), usd(300)],
  // The two sides disagree, so this one must not count.
  [3, 4, usd(250), usd(200)],
];
const START_BALANCE = usd(2_000);

const debtorSays = (d: number, c: number) => DEBTS.find((x) => x[0] === d && x[1] === c)?.[2] ?? 0n;
const creditorSays = (d: number, c: number) => DEBTS.find((x) => x[0] === d && x[1] === c)?.[3] ?? 0n;
const sum = (xs: bigint[]) => xs.reduce((a, b) => a + b, 0n);
const agreed = DEBTS.filter(([, , a, b]) => a === b);
const expected = FIRMS.map((_, i) => {
  const owes = sum(agreed.filter(([d]) => d === i).map((x) => x[2]));
  const owed = sum(agreed.filter(([, c]) => c === i).map((x) => x[2]));
  return { owes, owed, toPay: owes > owed ? owes - owed : 0n, toReceive: owed > owes ? owed - owes : 0n };
});
const gross = sum(expected.map((e) => e.owes));
const moved = sum(expected.map((e) => e.toPay));

// ------------------------------------------------------------------- setup

const rehearsalUrl = process.env.REHEARSAL_RPC_URL;
const save = process.argv.includes("--save");
if (rehearsalUrl && save) throw new Error("A rehearsal is not evidence, so it cannot be saved");
const transport = http(rehearsalUrl ?? RPC_URL, { timeout: 60_000 });
const chain = createPublicClient({ chain: bscTestnet, transport, pollingInterval: 500 });
if ((await chain.getChainId()) !== bscTestnet.id) throw new Error("Not BSC testnet");

const house = getAddress(env("HOUSE_ADDRESS"));
const deployerKey = env("DEPLOYER_PRIVATE_KEY") as Hex;
const deployer = privateKeyToAccount(deployerKey);
// The firms' keys come from the deployer's, so gas and test dollars left in them can be reused.
const firms = FIRMS.map((name) =>
  privateKeyToAccount(keccak256(concatHex([deployerKey, stringToHex(`round script, firm ${name}`)]))),
);
if ((await chain.readContract({ address: house, abi: houseAbi, functionName: "TOKEN" })) !== CUSDC) {
  throw new Error("That contract does not hold the confidential test dollar");
}

// ------------------------------------------------------------------ helpers

const started = performance.now();
const at = () => `${((performance.now() - started) / 1000).toFixed(0)}s`.padStart(5);
const log = (text: string) => console.log(`${at()}  ${text}`);
let failures = 0;
const expect = (label: string, ok: boolean) => {
  if (!ok) failures++;
  log(`  ${ok ? "ok  " : "FAIL"} ${label}`);
};
const txs: { what: string; hash: Hex; gas: string }[] = [];
let gasUsed = 0n;
let fees = 0n;

async function confirm(what: string, hash: Hex) {
  const receipt = await chain.waitForTransactionReceipt({ hash, timeout: 90_000 });
  if (receipt.status !== "success") throw new Error(`${what} reverted: ${hash}`);
  gasUsed += receipt.gasUsed;
  fees += receipt.gasUsed * receipt.effectiveGasPrice;
  txs.push({ what, hash, gas: receipt.gasUsed.toString() });
  return receipt;
}

async function send<const A extends Abi, F extends ContractFunctionName<A, "nonpayable">>(
  what: string,
  from: PrivateKeyAccount,
  call: { address: Address; abi: A; functionName: F; args: ContractFunctionArgs<A, "nonpayable", F> },
) {
  const wallet = createWalletClient({ account: from, chain: bscTestnet, transport });
  // Simulating first turns a revert into a named error before any gas is spent.
  const { request } = await chain.simulateContract({ ...call, account: from } as never);
  return confirm(what, await wallet.writeContract(request as never));
}

/** The first encryption downloads Zama's public key, a large file, so a dropped connection is worth another try. */
async function whenLoaded<T>(attempt: () => Promise<T>, tries = 5): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if (tries <= 1) throw error;
    log(`encryption did not load, ${error instanceof Error ? error.name : "unknown error"}: trying again`);
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    return whenLoaded(attempt, tries - 1);
  }
}

/** Zama computes just behind the chain, so a fresh value may need a moment before it can be decrypted. */
async function whenReady<T>(what: string, attempt: () => Promise<T>): Promise<T> {
  const begin = performance.now();
  for (;;) {
    try {
      const value = await attempt();
      log(`${what} (${((performance.now() - begin) / 1000).toFixed(1)}s)`);
      return value;
    } catch (error) {
      if (performance.now() - begin > 180_000) throw error;
      log(`${what}: not ready, ${error instanceof Error ? error.name : "unknown error"}`);
      await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  }
}

const readRound = (id: bigint) => chain.readContract({ address: house, abi: houseAbi, functionName: "round", args: [id] });
const readSeat = (id: bigint, i: number) =>
  chain.readContract({ address: house, abi: houseAbi, functionName: "seatOf", args: [id, firms[i]!.address] });
const balanceHandle = (who: Address) =>
  chain.readContract({ address: CUSDC, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [who] });
const each = <T>(run: (i: number) => Promise<T>) => Promise.all(FIRMS.map((_, i) => run(i)));

// --------------------------------------------------------------------- run

async function main() {
  console.log(rehearsalUrl ? "Rehearsal on a local copy of BSC testnet" : "Live on BSC testnet");
  console.log(`${N} firms, ${agreed.length} agreed debts worth ${show(gross)}, 1 disputed. Expect ${show(moved)} to move.\n`);

  // One SDK per firm, since each decrypts only its own numbers. Encrypting needs just one of them.
  const sdks = firms.map((firm) => zamaFor(firm).sdk);

  // 1. Encrypt every row before spending anything. A row is bound to its firm and the contract, not to a round.
  const rows: EncryptResult[] = [];
  for (const i of FIRMS.keys()) {
    const others = [...FIRMS.keys()].filter((j) => j !== i);
    const values = [...others.map((j) => debtorSays(i, j)), ...others.map((j) => creditorSays(j, i))];
    rows.push(
      await whenLoaded(() =>
        sdks[0]!.encrypt({
          values: values.map((value) => ({ type: "euint64" as const, value })),
          contractAddress: house,
          userAddress: firms[i]!.address,
        }),
      ),
    );
    log(`${FIRMS[i]} encrypted its row`);
  }

  // 2. Gas and test dollars. Every firm gets the same, whatever it will owe.
  const wallet = createWalletClient({ account: deployer, chain: bscTestnet, transport });
  // Room for ten million gas at today's price; a firm uses less than half of that.
  const gasEach = (await chain.getGasPrice()) * 10_000_000n;
  for (const [i, firm] of firms.entries()) {
    if ((await chain.getBalance({ address: firm.address })) < gasEach / 2n) {
      await confirm(`send gas ${FIRMS[i]}`, await wallet.sendTransaction({ to: firm.address, value: gasEach }));
    }
  }
  const total = START_BALANCE * BigInt(N);
  await send("mint", deployer, { address: USDC, abi: tokenAbi, functionName: "mint", args: [deployer.address, total] });
  await send("approve", deployer, { address: USDC, abi: tokenAbi, functionName: "approve", args: [CUSDC, total] });
  for (const [i, firm] of firms.entries()) {
    await send(`wrap ${FIRMS[i]}`, deployer, {
      address: CUSDC,
      abi: tokenAbi,
      functionName: "wrap",
      args: [firm.address, START_BALANCE],
    });
  }
  const until = Number((await chain.getBlock()).timestamp) + 86_400;
  await each((i) =>
    send(`operator ${FIRMS[i]}`, firms[i]!, {
      address: CUSDC,
      abi: tokenAbi,
      functionName: "setOperator",
      args: [house, until],
    }),
  );
  log("firms have gas and test dollars");

  const balances = async () =>
    each(async (i) => {
      const handle = await balanceHandle(firms[i]!.address);
      const values = await sdks[i]!.decryption.decryptValues([{ encryptedValue: handle, contractAddress: CUSDC }]);
      return values[handle] as bigint;
    });
  const before = rehearsalUrl ? undefined : await whenReady("firms decrypted their starting balances", balances);

  // 3. Open and seal.
  const opened = await send("open", deployer, {
    address: house,
    abi: houseAbi,
    functionName: "open",
    args: [firms.map((f) => f.address), 1_800, 3_600, true],
  });
  const roundId = parseEventLogs({ abi: houseAbi, logs: opened.logs, eventName: "RoundOpened" })[0]!.args.roundId;
  log(`round ${roundId} open`);

  await each((i) => {
    const { encryptedValues, inputProof } = rows[i]!;
    return send(`seal ${FIRMS[i]}`, firms[i]!, {
      address: house,
      abi: houseAbi,
      functionName: "seal",
      args: [roundId, encryptedValues.slice(0, N - 1), encryptedValues.slice(N - 1), inputProof],
    });
  });
  log("all rows sealed");

  // 4. Net, a few steps per transaction to stay under Zama's compute cap.
  while ((await readRound(roundId)).phase < Phase.Funding) {
    await send("net", deployer, { address: house, abi: houseAbi, functionName: "net", args: [roundId, 3n] });
  }
  log("netted");

  // 5. Only the firm itself, not the opener or another firm, may read its position.
  const seats = await each((i) => readSeat(roundId, i));
  const readers = [...firms, deployer];
  const rights = await each(async (i) => {
    const { owes, owed, toPay, toReceive } = seats[i]!;
    return Promise.all(
      [owes, owed, toPay, toReceive].map(async (handle) => {
        const allowed = await Promise.all(
          readers.map((r) => chain.readContract({ address: ACL, abi: aclAbi, functionName: "persistAllowed", args: [handle, r.address] })),
        );
        return allowed.every((yes, reader) => yes === (reader === i));
      }),
    );
  });
  expect("each firm can read its own position and nobody else's", rights.flat().every(Boolean));

  if (!rehearsalUrl) {
    const read = await whenReady("firms decrypted their positions", () =>
      each(async (i) => {
        const { owes, owed, toPay, toReceive } = seats[i]!;
        const handles = [owes, owed, toPay, toReceive];
        const v = await sdks[i]!.decryption.decryptValues(handles.map((h) => ({ encryptedValue: h, contractAddress: house })));
        return { owes: v[owes], owed: v[owed], toPay: v[toPay], toReceive: v[toReceive] };
      }),
    );
    for (const i of FIRMS.keys()) {
      const want = expected[i]!;
      const got = read[i]!;
      const same = (Object.keys(want) as (keyof typeof want)[]).every((k) => got[k] === want[k]);
      expect(`${FIRMS[i]} pays ${show(want.toPay)}, receives ${show(want.toReceive)}`, same);
    }
    const [debtor, creditor] = DEBTS.find(([, , a, b]) => a !== b)!;
    const match = await chain.readContract({
      address: house,
      abi: houseAbi,
      functionName: "matchOf",
      args: [roundId, firms[debtor]!.address, firms[creditor]!.address],
    });
    for (const i of [debtor, creditor]) {
      const v = await whenReady(`${FIRMS[i]} looked at the disputed debt`, () =>
        sdks[i]!.decryption.decryptValues([{ encryptedValue: match, contractAddress: house }]),
      );
      expect(`${FIRMS[i]} sees that it did not match`, v[match] === false);
    }
  }

  // 6. Everyone makes the same call, whatever it owes.
  await each((i) => send(`fund ${FIRMS[i]}`, firms[i]!, { address: house, abi: houseAbi, functionName: "fund", args: [roundId] }));
  await send("ask for the outcome", deployer, { address: house, abi: houseAbi, functionName: "requestOutcome", args: [roundId] });
  log("funded, outcome requested");

  // 7. Settle on Zama's signed answer, or in a rehearsal go back out through the refund.
  if (rehearsalUrl) {
    const local = createTestClient({ chain: bscTestnet, transport, mode: "anvil" });
    const grace = await chain.readContract({ address: house, abi: houseAbi, functionName: "SETTLE_GRACE" });
    await local.increaseTime({ seconds: 3_600 + grace + 60 });
    await local.mine({ blocks: 1 });
    await send("cancel", deployer, { address: house, abi: houseAbi, functionName: "cancel", args: [roundId] });
  } else {
    const { outcome } = await readRound(roundId);
    const answer = await whenReady("Zama answered: did everyone fund?", () => sdks[0]!.decryption.decryptPublicValues([outcome]));
    expect("everyone funded in full", answer.clearValues[outcome] === true);
    expect(
      "the answer is encoded the way the contract encodes it",
      answer.abiEncodedClearValues === encodeAbiParameters([{ type: "bool" }], [true]),
    );
    await send("settle", deployer, { address: house, abi: houseAbi, functionName: "settle", args: [roundId, answer.decryptionProof] });
    log("settled");
  }
  for (const [i, firm] of firms.entries()) {
    await send(`release ${FIRMS[i]}`, deployer, { address: house, abi: houseAbi, functionName: "release", args: [roundId, firm.address] });
  }
  const end = await readRound(roundId);
  const released = await each(async (i) => (await readSeat(roundId, i)).released);
  expect("every firm was released", released.every(Boolean));
  expect(rehearsalUrl ? "the round ended cancelled" : "the round ended settled", end.phase === (rehearsalUrl ? Phase.Cancelled : Phase.Settled));

  // 8. What actually happened to the money.
  if (before) {
    const after = await whenReady("firms decrypted their final balances", balances);
    for (const i of FIRMS.keys()) {
      const change = after[i]! - before[i]!;
      expect(`${FIRMS[i]} balance changed by ${show(change)}`, change === expected[i]!.toReceive - expected[i]!.toPay);
    }
    const totals = await whenReady("the public totals were decrypted", () =>
      sdks[0]!.decryption.decryptPublicValues([end.gross, end.moved], { proof: false }),
    );
    expect(`public total owed: ${show(gross)}`, totals[end.gross] === gross);
    expect(`public total moved: ${show(moved)}`, totals[end.moved] === moved);
  }

  const seconds = Math.round((performance.now() - started) / 1000);
  console.log(`\n${txs.length} transactions, ${gasUsed.toLocaleString("en-US")} gas, ${formatEther(fees)} test BNB, ${seconds}s`);
  for (const kind of new Set(txs.map((tx) => tx.what.replace(/ [A-E]$/, "")))) {
    const gas = txs.filter((tx) => tx.what.replace(/ [A-E]$/, "") === kind).map((tx) => Number(tx.gas));
    console.log(`  ${kind.padEnd(20)} ${gas.length} × up to ${Math.max(...gas).toLocaleString("en-US")} gas`);
  }
  if (save && failures === 0) {
    const folder = new URL("../../docs/evidence/", import.meta.url);
    mkdirSync(folder, { recursive: true });
    const file = new URL(`round-${roundId}.json`, folder);
    const record = {
      date: new Date().toISOString(),
      chainId: bscTestnet.id,
      house,
      roundId: roundId.toString(),
      firms: Object.fromEntries(FIRMS.map((name, i) => [name, firms[i]!.address])),
      owedMicroDollars: gross.toString(),
      movedMicroDollars: moved.toString(),
      seconds,
      gasUsed: gasUsed.toString(),
      transactions: txs,
    };
    writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
    console.log(`Saved ${file.pathname}`);
  }
}

try {
  await main();
} catch (error) {
  failures++;
  console.error(error);
}
console.log(failures === 0 ? "All good." : `${failures} checks failed.`);
// The SDK's encryption threads would otherwise keep the process alive.
process.exit(failures === 0 ? 0 : 1);
