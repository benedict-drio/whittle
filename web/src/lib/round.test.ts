import assert from "node:assert/strict";
import { test } from "node:test";
import { dollars, EXAMPLE, MAX_DEBT, net, parseAmount, plain, preview } from "./round.ts";

test("the example owes $4,650 and moves $800", () => {
  const { owed, moved, desks } = net(EXAMPLE);
  assert.equal(dollars(owed), "$4,650");
  assert.equal(dollars(moved), "$800");
  assert.deepEqual(desks.map((d) => plain(d.receives - d.pays < 0n ? d.pays : d.receives)), ["100", "700", "350", "150", "300"]);
});

test("what comes in equals what goes out", () => {
  const { desks } = net(EXAMPLE);
  assert.equal(desks.reduce((a, d) => a + d.pays, 0n), desks.reduce((a, d) => a + d.receives, 0n));
});

test("a debt the two desks disagree about does not count", () => {
  const agreed = { debtor: EXAMPLE.debtor, creditor: EXAMPLE.debtor };
  assert.equal(net(agreed).owed - net(EXAMPLE).owed, 250_000_000n);
});

test("a desk's preview counts everything it typed, agreed or not", () => {
  assert.equal(preview(EXAMPLE, 3).pays, 400_000_000n);
  assert.equal(net(EXAMPLE).desks[3]?.pays, 150_000_000n);
});

test("amounts are read exactly, and nonsense is refused", () => {
  assert.equal(parseAmount("$1,200.50"), 1_200_500_000n);
  assert.equal(parseAmount(""), 0n);
  assert.equal(parseAmount("0.000001"), 1n);
  for (const bad of ["-5", "1.2.3", "ten", "1e6", ".", "0.0000001"]) assert.equal(parseAmount(bad), null, bad);
  assert.equal(parseAmount("576460752303"), 576_460_752_303_000_000n);
  assert.ok(576_460_752_303_000_000n <= MAX_DEBT);
  assert.equal(parseAmount("576460752304"), null);
});

test("amounts print without losing anything", () => {
  assert.equal(plain(1_200_500_000n), "1,200.50");
  assert.equal(plain(1n), "0.000001");
  assert.equal(plain(0n), "0");
});
