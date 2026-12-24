// Takes one rule at a time out of NettingHouse and checks that a test notices.
//   node scripts/break-rules.ts       after ./scripts/ci.sh, which installs the packages
// It works on temporary copies. The contract in this repository is never changed.
import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";

const contracts = join(import.meta.dirname, "../contracts");
const FILE = "src/NettingHouse.sol";
const source = readFileSync(join(contracts, FILE), "utf8");
const MATCH = "FHE.and(FHE.eq(amount, _creditorSays[roundId][debtor][creditor]), FHE.le(amount, MAX_DEBT))";

/** The rule, the code that keeps it, and what the code becomes without it. */
const RULES: [string, string, string][] = [
  ["a debt counts only if both sides sealed the same amount", MATCH, "FHE.le(amount, MAX_DEBT)"],
  ["a debt over the cap does not count", MATCH, "FHE.eq(amount, _creditorSays[roundId][debtor][creditor])"],
  ["only the two sides learn whether a debt matched", "FHE.allowThis(ok);", "FHE.allowThis(FHE.makePubliclyDecryptable(ok));"],
  ["a row covers every other member", "if (owes.length != n - 1 || owed.length != n - 1) revert BadRowLength();", ""],
  ["totals are published only if the round agreed to it", "r.publishTotals && r.sealedCount >=", "r.sealedCount >="],
  ["a round of fewer than five never publishes totals", "r.publishTotals && r.sealedCount >= MIN_FOR_TOTALS", "r.publishTotals"],
  ["a round settles only if everyone paid in full", "FHE.eq(s.deposited, s.toPay)", "FHE.asEbool(true)"],
  ["a round settles only with a signed answer", "FHE.checkSignatures(handles, abi.encode(true), decryptionProof);", ""],
  ["nothing is paid before the round ends", "if (r.phase != Phase.Settled && r.phase != Phase.Cancelled) revert WrongPhase(r.phase);", ""],
  ["nobody is paid twice", "s.released = true;", ""],
];

type Result = { rule: string; caught: string[]; problem?: string };

function breakRule([rule, from, to]: (typeof RULES)[number]): Promise<Result> {
  if (source.split(from).length !== 2) return Promise.resolve({ rule, caught: [], problem: "the code that keeps this rule was not found once" });
  const dir = mkdtempSync(join(tmpdir(), "whittle-"));
  for (const part of ["src", "test", "foundry.toml", "remappings.txt"]) cpSync(join(contracts, part), join(dir, part), { recursive: true });
  symlinkSync(join(contracts, "node_modules"), join(dir, "node_modules"));
  writeFileSync(join(dir, FILE), source.replace(from, () => to));
  return new Promise((done) => {
    execFile("forge", ["test", "--no-match-contract", "LiveToken|PracticeTable"], { cwd: dir, maxBuffer: 1 << 26 }, (_, out, err) => {
      rmSync(dir, { recursive: true, force: true });
      const caught = [...new Set([...out.matchAll(/^\[FAIL.*?\] (\w+)\(/gm)].map((m) => m[1]!))];
      // A copy that does not compile proves nothing about the tests.
      const ran = /Ran \d+ test suites?/.test(out);
      done({ rule, caught, ...(!ran && { problem: `the tests did not run: ${(err || out).trim().slice(0, 400)}` }) });
    });
  });
}

const waiting = [...RULES];
let missed = 0;
async function work() {
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const { rule, caught, problem } = await breakRule(next);
    if (!caught.length) missed++;
    console.log(`${caught.length ? "noticed" : "MISSED "}  ${rule}\n         ${problem ?? (caught.join(", ") || "every test still passes")}`);
  }
}
await Promise.all(Array.from({ length: Math.max(1, Math.min(4, availableParallelism() >> 1)) }, work));
console.log(missed ? `${missed} of ${RULES.length} rules can go without a test noticing.` : `All ${RULES.length} rules are guarded: without any one of them, a test fails.`);
process.exit(missed ? 1 : 0);
