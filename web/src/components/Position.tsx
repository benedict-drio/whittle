"use client";

import { useEffect, useState } from "react";
import type { Address } from "viem";
import { chain, CUSDC, HOUSE } from "../lib/chain.ts";
import { allowCollecting, balanceHandle, TOP_UP, topUp } from "../lib/dollars.ts";
import { call, houseAbi, isSet, readRound, type Desk, type Round } from "../lib/house.ts";
import { dollars } from "../lib/round.ts";
import { asking, send, Told, walletClient } from "../lib/wallet.ts";
import { Action } from "./Action.tsx";
import { useNames, useWallet } from "./Wallet.tsx";
import { when } from "./when.ts";

type Mine = {
  owes: bigint;
  owed: bigint;
  pays: bigint;
  receives: bigint;
  /** Debts the two desks sealed differently. */
  differ: { them: Address; iOwe: boolean }[];
  balance: bigint;
  paidIn?: boolean;
};
type Say = (now: string) => void;

async function readPosition(id: bigint, me: Address, say: Say, practice: boolean): Promise<Mine> {
  const at = { address: HOUSE!, abi: houseAbi, functionName: "matchOf" } as const;
  const round = (await readRound(id))!;
  const seat = round.desks.find((d) => d.address === me)!;
  const others = round.desks.filter((d) => d.address !== me && d.isSealed);
  const [balance, ...matches] = await Promise.all([
    balanceHandle(me),
    ...others.flatMap(({ address: them }) => [
      chain.readContract({ ...at, args: [id, me, them] }),
      chain.readContract({ ...at, args: [id, them, me] }),
    ]),
  ]);
  const inHouse = [seat.owes, seat.owed, seat.toPay, seat.toReceive, ...matches, ...(isSet(seat.fullyFunded) ? [seat.fullyFunded] : [])];
  say(practice ? "Signing to read this desk’s own numbers" : "Sign in your wallet to read your own numbers. It costs nothing");
  const { readMine } = await import("../lib/zama.ts");
  const read = await readMine(
    walletClient(),
    [HOUSE!, CUSDC],
    [...inHouse.map((h) => ({ encryptedValue: h, contractAddress: HOUSE! })), ...(isSet(balance) ? [{ encryptedValue: balance, contractAddress: CUSDC }] : [])],
    () => say("Zama is opening your numbers"),
  );
  const amount = (handle: Desk["owes"]) => read(handle) as bigint;
  return {
    owes: amount(seat.owes),
    owed: amount(seat.owed),
    pays: amount(seat.toPay),
    receives: amount(seat.toReceive),
    differ: matches.flatMap((handle, i) => (read(handle) === true ? [] : [{ them: others[Math.floor(i / 2)]!.address, iOwe: i % 2 === 0 }])),
    balance: isSet(balance) ? amount(balance) : 0n,
    paidIn: isSet(seat.fullyFunded) ? read(seat.fullyFunded) === true : undefined,
  };
}

const kept = new Map<string, Mine>();

type Props = {
  round: Round;
  me: Desk;
  refresh: () => Promise<void>;
  /** Hears this desk's result once it has been read. */
  told: (result: Result) => void;
};
export type Result = { who: Address; pays: bigint; receives: bigint };

/** One desk's own view of a netted round: what it pays or receives, what did not match, and its payment. */
export function Position({ round, me, refresh, told }: Props) {
  const { seats } = useWallet();
  const name = useNames();
  // In a practice round the visitor moves between desks, so what each one read is kept while the page is open.
  const page = `${round.id} ${me.address} ${round.phase} ${me.hasFunded}`;
  const [mine, setMine] = useState<Mine | undefined>(() => (seats ? kept.get(page) : undefined));
  useEffect(() => {
    if (mine) told({ who: me.address, pays: mine.pays, receives: mine.receives });
  }, [mine, me.address, told]);
  const [stuck, setStuck] = useState(false);
  const [topped, setTopped] = useState(false);
  const { id, phase } = round;

  const read = async (say: Say) => {
    try {
      const now = await readPosition(id, me.address, say, seats !== undefined);
      if (seats) kept.set(page, now);
      setMine(now);
      setStuck(false);
    } catch (error) {
      setStuck(true);
      throw error;
    }
  };
  const open = phase === "Funding" && round.now <= round.fundBy;
  const missing = mine && !mine.paidIn ? mine.pays - mine.balance : 0n;
  // Between paying and reading the answer, what was read before the payment says nothing about it.
  const checking = me.hasFunded && mine !== undefined && mine.paidIn === undefined;
  const left = round.desks.filter((d) => !d.isSealed);

  async function fund(say: Say) {
    // The token refuses a desk that has never held any, even for a payment of nothing.
    if (!isSet(await balanceHandle(me.address))) throw new Told("Get test dollars first. Every desk needs some, even one with nothing to pay.");
    say(asking("Letting the contract collect"));
    await allowCollecting(me.address, round.fundBy);
    say(asking("Funding"));
    await send(call("fund", id));
    await refresh();
    await read(say);
  }

  return (
    <>
      <section className="step">
        <h2>Your result</h2>
        {mine ? (
          <>
            <p className="result" role="status" data-pays={mine.pays > 0n || undefined}>
              <span>{verb(mine, phase === "Settled", me.released)}</span>
              <strong>{dollars(mine.pays + mine.receives)}</strong>
              <span>Only this desk can read this</span>
            </p>
            <dl className="sums">
              <div>
                <dt>You owe</dt>
                <dd>{dollars(mine.owes)}</dd>
              </div>
              <div>
                <dt>You are owed</dt>
                <dd>{dollars(mine.owed)}</dd>
              </div>
            </dl>
            {mine.differ.length > 0 && (
              <div>
                <h3>Not matched</h3>
                <p>
                  {mine.differ.length > 1
                    ? "You and these desks sealed different amounts, so those debts were left out of the round. Only you and the other desk can see that."
                    : "You and this desk sealed different amounts, so the debt was left out of the round. Only the two of you can see that."}
                </p>
                <ul className="members">
                  {mine.differ.map(({ them, iOwe }) => (
                    <li key={them + iOwe}>
                      <span>
                        {iOwe ? "What you owe " : "What "}
                        <span className="whole">{name(them)}</span>
                        {!iOwe && " owes you"}
                      </span>
                      <span>Settle it with them</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {left.length > 0 && <p>{left.map((d) => name(d.address)).join(", ")} did not seal, so debts with {left.length > 1 ? "them" : "that desk"} were left out.</p>}
          </>
        ) : (
          <>
            <p>What you pay or receive is encrypted, and only {seats ? "this desk’s key" : "your wallet"} can open it.</p>
            <Action work={read} auto={seats !== undefined}>Read my result</Action>
          </>
        )}
      </section>

      {open && !mine?.paidIn && (mine || stuck || me.hasFunded) && (
        <section className="step">
          <h2>{me.hasFunded ? "Your payment" : "Fund the round"}</h2>
          {me.hasFunded ? (
            checking ? (
              <p>You have funded. Now reading whether the payment arrived in full.</p>
            ) : mine ? (
              <p className="problem">Your payment did not arrive in full, because your balance was too small. Fund again before {when(round.fundBy)}, or the round will be cancelled.</p>
            ) : (
              <p>You have funded. Read your result to check that it arrived in full: a payment that is too large for your balance moves nothing, and does not fail.</p>
            )
          ) : (
            <p>
              Every desk does this before {when(round.fundBy)}, even one with nothing to pay, so doing it does not show who owes. If one desk is
              late, the round is cancelled for everyone.
            </p>
          )}
          {mine && !checking && (
            <p>
              Your test dollars: <strong>{dollars(mine.balance)}</strong>
            </p>
          )}
          {(!mine || mine.balance === 0n || missing > 0n) && !topped && !(me.hasFunded && !mine) && (
            <>
              <p>
                {mine && mine.balance > 0n && missing > 0n
                  ? `You are ${dollars(missing)} short.`
                  : "First, get test dollars. Every desk gets the same amount, because the amount is public."}
              </p>
              <Action
                quiet={!mine}
                work={async (say) => {
                  await topUp(me.address, say);
                  if (mine) await read(say);
                  else setTopped(true);
                }}
              >
                Get {dollars(TOP_UP)} in test dollars
              </Action>
            </>
          )}
          {(mine ? mine.balance > 0n && missing <= 0n : !me.hasFunded) && <Action work={checking ? read : fund}>{checking ? "Check my payment" : me.hasFunded ? "Fund again" : "Fund the round"}</Action>}
        </section>
      )}
      {phase === "Funding" && mine?.paidIn && (
        <p>
          <strong>Your payment arrived in full.</strong>{" "}
          {round.desks.some((d) => d.isSealed && !d.hasFunded) ? "Nothing more to do until every desk has funded." : "Every desk has funded. Settling checks that they all paid in full."}
        </p>
      )}
    </>
  );
}

function verb({ pays, receives }: Mine, settled: boolean, released: boolean) {
  if (pays > 0n) return settled ? "You paid" : "You pay";
  if (receives > 0n) return settled && released ? "You received" : "You receive";
  return "You are even";
}
