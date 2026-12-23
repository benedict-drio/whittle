// What a round's desks say, and plain netting over it. Amounts are millionths of a dollar, as in
// the token. The contract does the same arithmetic on encrypted numbers.

export const DESKS = ["A", "B", "C", "D", "E"] as const;

/** says[debtor][creditor], in millionths of a dollar. */
export type Matrix = readonly (readonly bigint[])[];
/** Each debt is said twice: once by the desk that owes it, once by the desk it is owed to. */
export type Said = { debtor: Matrix; creditor: Matrix };

/** The most one debt can be: MAX_DEBT in the contract. */
export const MAX_DEBT = 1n << 59n;

const usd = (dollars: number) => BigInt(dollars) * 1_000_000n;
const matrix = (debts: readonly (readonly [number, number, number])[]): Matrix =>
  DESKS.map((_, d) => DESKS.map((_, c) => usd(debts.find((x) => x[0] === d && x[1] === c)?.[2] ?? 0)));

const AGREED = [
  [0, 1, 1200],
  [1, 2, 1100],
  [2, 0, 1000],
  [2, 3, 450],
  [3, 1, 600],
  [4, 0, 300],
] as const;

/** The example round, the same one e2e/src/round.ts runs. Desks D and E disagree about one debt. */
export const EXAMPLE: Said = {
  debtor: matrix([...AGREED, [3, 4, 250]]),
  creditor: matrix([...AGREED, [3, 4, 200]]),
};

/** The example as each desk's row, in the order a row takes it: what it owes the others, then what they owe it. */
export const EXAMPLE_ROWS = DESKS.map((_, desk) => {
  const others = DESKS.map((_, i) => i).filter((i) => i !== desk);
  return { owes: others.map((them) => EXAMPLE.debtor[desk]![them]!), owed: others.map((them) => EXAMPLE.creditor[them]![desk]!) };
});

export type Position = { owes: bigint; owed: bigint; pays: bigint; receives: bigint };

const position = (owes: bigint, owed: bigint): Position => ({
  owes,
  owed,
  pays: owes > owed ? owes - owed : 0n,
  receives: owed > owes ? owed - owes : 0n,
});
const sum = (xs: readonly bigint[]) => xs.reduce((a, b) => a + b, 0n);

/** Nets a round: a debt counts only when both desks said the same amount. */
export function net({ debtor, creditor }: Said) {
  const counted = debtor.map((row, d) =>
    row.map((amount, c) => (amount === creditor[d]?.[c] && amount <= MAX_DEBT ? amount : 0n)),
  );
  const desks = DESKS.map((_, i) => position(sum(counted[i] ?? []), sum(counted.map((row) => row[i] ?? 0n))));
  return { desks, owed: sum(desks.map((d) => d.owes)), moved: sum(desks.map((d) => d.pays)) };
}

/** One desk's position from its own entries alone, as if every other desk agreed. */
export const preview = ({ debtor, creditor }: Said, desk: number): Position =>
  position(sum(debtor[desk] ?? []), sum(creditor.map((row) => row[desk] ?? 0n)));

/** Every debt both desks agree on, in the order the block stacks them. */
export function agreedDebts(said: Said): bigint[] {
  return said.debtor.flatMap((row, d) => row.filter((amount, c) => amount > 0n && amount === said.creditor[d]?.[c]));
}

/** Reads "1,200", "$1200.50" or "" (zero). Null when it is not an amount a desk can seal. */
export function parseAmount(text: string): bigint | null {
  const plain = text.replace(/[$,\s]/g, "");
  if (plain === "") return 0n;
  const match = /^(\d{1,12})(?:\.(\d{0,6}))?$/.exec(plain);
  if (!match) return null;
  const amount = BigInt(match[1] ?? "0") * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0"));
  return amount <= MAX_DEBT ? amount : null;
}

/** "1,200" or "1,200.50": cents appear when there are any, and nothing is rounded away. */
export function plain(amount: bigint): string {
  const cents = (amount % 1_000_000n).toString().padStart(6, "0").replace(/0{1,4}$/, "");
  const whole = new Intl.NumberFormat("en-US").format(amount / 1_000_000n);
  return amount % 1_000_000n === 0n ? whole : `${whole}.${cents}`;
}
export const dollars = (amount: bigint) => `$${plain(amount)}`;
