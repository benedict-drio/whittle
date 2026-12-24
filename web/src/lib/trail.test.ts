import assert from "node:assert/strict";
import { test } from "node:test";
import saved from "../data/rounds.json" with { type: "json" };
import { savedRound } from "./saved.ts";
import { byStep, isWhole } from "./trail.ts";

const house = saved.house as `0x${string}`;

test("a transaction that does two things in one step is listed once", () => {
  assert.deepEqual(byStep([["NettingStarted", "0x1"], ["FundingStarted", "0x1"], ["Released", "0x2"], ["Released", "0x2"]]), [
    { step: "Net", transactions: ["0x1"] },
    { step: "Pay out", transactions: ["0x2"] },
  ]);
});

test("a list that ends before the last payment is not whole", () => {
  assert.equal(isWhole(["RoundOpened", "RoundSettled"], 5), false);
  assert.equal(isWhole(["RoundOpened", "RoundSettled", "Released"], 5), false);
  assert.equal(isWhole(["RoundSettled", ...Array(5).fill("Released")], 5), false, "the start is missing");
  assert.equal(isWhole(["RoundOpened", "RoundSettled", ...Array(5).fill("Released")], 5), true);
  assert.equal(isWhole(["RoundOpened", "RoundCancelled"], 0), true, "cancelled before any money moved");
});

test("round 6 has its totals and every step", () => {
  const { totals, trail } = savedRound("6", house)!;
  assert.deepEqual(totals, [5_900_000_000n, 1_050_000_000n]);
  assert.deepEqual(trail.map(({ step, transactions }) => [step, transactions.length]), [
    ["Open", 1], ["Seal", 6], ["Net", 2], ["Fund", 6], ["Ask if everyone paid", 1], ["Settle", 1], ["Pay out", 1],
  ]);
});

test("a round nobody saved is not made up", () => {
  assert.equal(savedRound("1", house), undefined);
  assert.equal(savedRound("toString", house), undefined);
  assert.equal(savedRound("6", "0x0000000000000000000000000000000000000001"), undefined, "another contract's round 6");
});
