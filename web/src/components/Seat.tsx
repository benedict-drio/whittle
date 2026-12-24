"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { EXPLORER, HOUSE, PRACTICE } from "../lib/chain.ts";
import { dollars, EXAMPLE_ROWS } from "../lib/round.ts";
import { isOver, isSet, readRound, unpaid, type Desk, type Round } from "../lib/house.ts";
import type { Saved } from "../lib/saved.ts";
import { Finish } from "./Finish.tsx";
import { Position, type Result } from "./Position.tsx";
import { Seats, useOthers } from "./Practice.tsx";
import { Row } from "./Row.tsx";
import { Totals } from "./Totals.tsx";
import { Transactions } from "./Transactions.tsx";
import { useNames, useWallet, WalletPanel } from "./Wallet.tsx";
import { timeLeft, when } from "./when.ts";

type Name = (address: Desk["address"]) => string;

const STEPS = [
  ["Seal", "Open"],
  ["Net", "Netting"],
  ["Fund", "Funding"],
  ["Settle", "Settled"],
] as const;

const list = (desks: readonly Desk[], name: Name) =>
  desks.length > 3 ? `${desks.length} desks` : new Intl.ListFormat("en-GB").format(desks.map((d) => name(d.address)));

/** Where the round is, and who it is waiting for. */
function story(round: Round, name: Name): string {
  const names = (desks: readonly Desk[]) => list(desks, name);
  const { desks, phase, now } = round;
  const sealed = desks.filter((d) => d.isSealed);
  switch (phase) {
    case "Open": {
      if (sealed.length === desks.length) return "Every desk has sealed. The round is ready to net.";
      const waiting = names(desks.filter((d) => !d.isSealed));
      return now > round.sealBy ? `Sealing closed ${when(round.sealBy)}, without ${waiting}.` : `Waiting for ${waiting} to seal. ${timeLeft(now, round.sealBy)}.`;
    }
    case "Netting":
      return "Netting has started and is not finished.";
    case "Funding": {
      const waiting = sealed.filter((d) => !d.hasFunded);
      if (waiting.length === 0) return "Every desk has funded. The round is ready to settle.";
      return now > round.fundBy ? `Funding closed ${when(round.fundBy)}, without ${names(waiting)}.` : `Waiting for ${names(waiting)} to fund. ${timeLeft(now, round.fundBy)}.`;
    }
    case "Settled":
      return unpaid(round).length ? "Settled. Everyone paid in full, and the money is ready to go out." : "Settled. Every desk has been paid what it was due.";
    default:
      if (desks.every((d) => !isSet(d.deposited))) return "Cancelled. No money had moved.";
      return unpaid(round).length ? "Cancelled. Every payment is ready to go back." : "Cancelled. Every payment went back to the desk that made it.";
  }
}

function did(desk: Desk, phase: Round["phase"]): string {
  if (phase === "Open") return desk.isSealed ? "Sealed" : "Not sealed";
  if (!desk.isSealed) return "Left out";
  if (phase === "Netting") return "Sealed";
  if (phase === "Funding") return desk.hasFunded ? "Funded" : "Not funded";
  if (desk.released) return phase === "Settled" ? "Paid out" : "Returned";
  return phase === "Cancelled" && !isSet(desk.deposited) ? "Did not fund" : "Waiting";
}

/** A desk's result in the list: the amount for the desk that may read it, and a blank for everyone else. */
function Reading({ own, result, over }: { own: boolean; result?: Result; over: boolean }) {
  if (!own) return <span className="reading">Hidden</span>;
  if (!result) return <span className="reading" data-own="unread">Not read yet</span>;
  const { pays, receives } = result;
  return (
    <span className="reading" data-own={pays > 0n ? "pays" : "receives"}>
      {pays > 0n ? (over ? "Paid " : "Pays ") : receives > 0n ? (over ? "Received " : "Receives ") : "Even, "}
      {dollars(pays + receives)}
    </span>
  );
}

/** `first` is the round as the server read it, and `saved` is what was kept from when it settled. */
export function Seat({ id, first, saved }: { id: string; first?: Round; saved?: Saved }) {
  const { account, seats, found } = useWallet();
  const name = useNames();
  const [round, setRound] = useState<Round | null | undefined>(first);
  const [lost, setLost] = useState(false);
  const [result, setResult] = useState<Result>();
  const status = useRef<HTMLParagraphElement>(null);
  const refresh = useCallback(async () => {
    try {
      setRound(await readRound(BigInt(id)));
      setLost(false);
    } catch {
      setLost(true);
    }
  }, [id]);
  useEffect(() => {
    if (!HOUSE) return;
    void refresh();
    const timer = setInterval(() => !document.hidden && void refresh(), 5_000);
    return () => clearInterval(timer);
  }, [refresh]);
  const { doing, stuck } = useOthers(round, refresh);
  // A finished step takes its button away. Put keyboard focus on what comes next instead of losing it.
  const seen = useRef<string>(undefined);
  useEffect(() => {
    if (seen.current && round && seen.current !== round.phase && document.activeElement === document.body) status.current?.focus();
    seen.current = round?.phase;
  }, [round?.phase, round]);

  if (!HOUSE) {
    return (
      <p className="waiting">
        <strong>Rounds are not open yet.</strong> They open when the contract is on testnet.
      </p>
    );
  }
  if (round === null) return <p className="lede">There is no round with this number.</p>;
  if (!round) return <p role="status">{lost ? "The network is not answering. Still trying…" : "Reading the round…"}</p>;

  const { desks, phase } = round;
  const me = desks.find((d) => d.address === account);
  const done = STEPS.findIndex(([, p]) => p === phase);
  const busy = me && doing.get(me.address);
  const over = isOver(round);
  const netted = phase === "Funding" || phase === "Settled";
  return (
    <div className="stack round">
      <ol className="rail" aria-label="Steps of a round">
        {STEPS.map(([name], i) => (
          <li key={name} data-state={phase === "Settled" || i < done ? "done" : i === done ? "now" : undefined} aria-current={i === done ? "step" : undefined}>
            {name}
            {(phase === "Settled" || i < done) && <span className="sr"> (done)</span>}
          </li>
        ))}
      </ol>
      <p className="lede" role="status" ref={status} tabIndex={-1}>
        {story(round, name)}
      </p>
      {phase === "Settled" && isSet(round.gross) && <Totals gross={round.gross} moved={round.moved} saved={saved?.totals} />}
      <div className="stack doing-now">
        {lost && (
          <p className="problem" role="status">
            The network is not answering. Still trying.
          </p>
        )}
        {seats ? <Seats round={round} stuck={stuck} /> : (!over || account || found.length > 0) && <WalletPanel />}
        {account && !me && !seats && <p>This wallet has no desk in the round. This page shows everything an outsider can see.</p>}
        {/* What moves the round on comes first; it is only there when a step is ready. */}
        {account && <Finish round={round} refresh={refresh} />}
        {busy && <p role="status">This page is {busy === "Sealing" ? "sealing" : "funding"} for {name(me!.address)}…</p>}
        {me && !busy && phase === "Open" && round.now <= round.sealBy && (
          <Row key={account} start={seats && EXAMPLE_ROWS[desks.indexOf(me)]} id={round.id} house={HOUSE} me={me.address} others={desks.filter((d) => d !== me).map((d) => d.address)} again={me.isSealed} done={refresh} />
        )}
        {me?.isSealed && netted && !busy && <Position key={account} round={round} me={me} refresh={refresh} told={setResult} />}
        {over && (seats || !PRACTICE) && (
          <p>
            <Link href={seats ? "/try" : "/round"}>{seats ? "Play another round" : "Open another round"}</Link>
            {seats && (
              <>
                , or <Link href="/round">open one with your own wallet</Link>
              </>
            )}
            .
          </p>
        )}
        {over && !seats && PRACTICE && (
          <section className="step">
            <h2>Play a round yourself</h2>
            <p>Five desks and real transactions, with test money. It takes about three minutes, and you need no wallet.</p>
            <Link className="go" href="/try">
              Play a practice round
            </Link>
            <p>
              Or <Link href="/round">open a round with your own wallet</Link>.
            </p>
          </section>
        )}
        {over && <Transactions id={round.id} paidOut={desks.filter((d) => d.released).length} saved={saved?.trail} />}
      </div>
      <section>
        <h2 id="desks">Desks</h2>
        {netted && <p className="fine">Each result is on the chain, encrypted. {me?.isSealed ? "You can read only your own." : "Each desk can read only its own."}</p>}
        <ul className="members" aria-labelledby="desks">
          {desks.map((d) => (
            <li key={d.address} data-done={/^(Sealed|Funded|Paid out|Returned)$/.test(did(d, phase)) || undefined}>
              <span>
                {name(d.address)}
                {d === me && " (you)"}
              </span>
              {netted && d.isSealed && <Reading over={d.released} own={d === me} result={result?.who === d.address ? result : undefined} />}
              <span>{doing.has(d.address) ? `${doing.get(d.address)}…` : did(d, phase)}</span>
            </li>
          ))}
        </ul>
        <p className="fine">
          <a href={`${EXPLORER}/address/${HOUSE}`}>See the contract on BscScan</a>
        </p>
      </section>
    </div>
  );
}
