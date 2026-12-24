import { parseUnits, type Hex } from "viem";
import saved from "../data/rounds.json" with { type: "json" };
import { HOUSE } from "./chain.ts";
import { byStep, type Happened, type Trail } from "./trail.ts";

/** What was read from the chain when a round settled: its published totals, and its transactions. */
export type Saved = { totals: readonly [gross: bigint, moved: bigint]; trail: Trail };

type Entry = { totals: { owed: string; moved: string }; events: [string, Hex][] };

/** Used on the server only, so that the page does not carry every round. Another contract's rounds have the same numbers. */
export function savedRound(id: string, house = HOUSE): Saved | undefined {
  if (house !== saved.house || !Object.hasOwn(saved.rounds, id)) return undefined;
  const entry = (saved.rounds as unknown as Record<string, Entry>)[id]!;
  return { totals: [parseUnits(entry.totals.owed, 6), parseUnits(entry.totals.moved, 6)], trail: byStep(entry.events as Happened) };
}
