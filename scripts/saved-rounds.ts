// Copies what the app shows of each settled round from docs/evidence into web/, which is deployed on its own.
// Public nodes drop old events, so an old round cannot be looked up again. `--check` only compares.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

type Evidence = { house: string; roundId: string; totals?: { owed: string; moved: string }; events?: { event: string; transaction: string }[] };

const root = new URL("..", import.meta.url);
const evidence = new URL("docs/evidence/", root);
const target = new URL("web/src/data/rounds.json", root);

const kept = readdirSync(evidence)
  .map((file) => JSON.parse(readFileSync(new URL(file, evidence), "utf8")) as Evidence)
  .filter((round) => round.totals && round.events);
const house = kept[0]!.house;
if (kept.some((round) => round.house !== house)) throw new Error("The saved rounds are from more than one contract.");
const rounds = kept
  .sort((a, b) => Number(a.roundId) - Number(b.roundId))
  .map(({ roundId, totals, events }) => [roundId, { totals, events: events!.map(({ event, transaction }) => [event, transaction]) }] as const);
const wanted = JSON.stringify({ house, rounds: Object.fromEntries(rounds) }) + "\n";

if (!process.argv.includes("--check")) writeFileSync(target, wanted);
else if (readFileSync(target, "utf8") !== wanted) throw new Error("web/src/data/rounds.json is out of date. Run node scripts/saved-rounds.ts.");
console.log(`${rounds.length} saved rounds match docs/evidence.`);
