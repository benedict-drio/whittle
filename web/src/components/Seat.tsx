"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HOUSE } from "../lib/chain.ts";
import { isSet, readRound, type Desk, type Round } from "../lib/house.ts";
import { Finish, unpaid } from "./Finish.tsx";
import { Position } from "./Position.tsx";
import { Row } from "./Row.tsx";
import { Totals } from "./Totals.tsx";
import { short, useWallet, WalletPanel } from "./Wallet.tsx";
import { when } from "./when.ts";

const STEPS = [
  ["Seal", "Open"],
  ["Net", "Netting"],
  ["Fund", "Funding"],
  ["Settle", "Settled"],
] as const;

const names = (desks: readonly Desk[]) =>
  desks.length > 3 ? `${desks.length} desks` : new Intl.ListFormat("en-GB").format(desks.map((d) => short(d.address)));

/** Where the round is, and who it is waiting for. */
function story(round: Round): string {
  const { desks, phase, now } = round;
  const sealed = desks.filter((d) => d.isSealed);
  switch (phase) {
    case "Open": {
      if (sealed.length === desks.length) return "Every desk has sealed. The round is ready to net.";
      const waiting = names(desks.filter((d) => !d.isSealed));
      return now > round.sealBy ? `Sealing closed ${when(round.sealBy)}, without ${waiting}.` : `Waiting for ${waiting} to seal, until ${when(round.sealBy)}.`;
    }
    case "Netting":
      return "Netting has started and is not finished.";
    case "Funding": {
      const waiting = sealed.filter((d) => !d.hasFunded);
      if (waiting.length === 0) return "Every desk has funded. The round is ready to settle.";
      return now > round.fundBy ? `Funding closed ${when(round.fundBy)}, without ${names(waiting)}.` : `Waiting for ${names(waiting)} to fund, until ${when(round.fundBy)}.`;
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

export function Seat({ id }: { id: string }) {
  const { account } = useWallet();
  const [round, setRound] = useState<Round | null>();
  const [lost, setLost] = useState(false);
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
  const netted = phase === "Funding" || phase === "Settled";
  return (
    <div className="stack round">
      {lost && (
        <p className="problem" role="status">
          The network is not answering. Still trying.
        </p>
      )}
      <ol className="rail" aria-label="Steps of a round">
        {STEPS.map(([name], i) => (
          <li key={name} data-state={phase === "Settled" || i < done ? "done" : i === done ? "now" : undefined} aria-current={i === done ? "step" : undefined}>
            {name}
            {(phase === "Settled" || i < done) && <span className="sr"> (done)</span>}
          </li>
        ))}
      </ol>
      <p className="lede" role="status" ref={status} tabIndex={-1}>
        {story(round)}
      </p>
      {phase === "Settled" && isSet(round.gross) && <Totals gross={round.gross} moved={round.moved} />}
      <div className="stack doing-now">
        <WalletPanel />
        {account && !me && <p>This wallet has no desk in the round. This page shows everything an outsider can see.</p>}
        {/* What moves the round on comes first; it is only there when a step is ready. */}
        {account && <Finish round={round} refresh={refresh} />}
        {me && phase === "Open" && round.now <= round.sealBy && (
          <Row key={account} id={round.id} house={HOUSE} me={me.address} others={desks.filter((d) => d !== me).map((d) => d.address)} again={me.isSealed} done={refresh} />
        )}
        {me?.isSealed && netted && <Position key={account} round={round} me={me} refresh={refresh} />}
      </div>
      <section>
        <h2 id="desks">Desks</h2>
        <ul className="members" aria-labelledby="desks">
          {desks.map((d) => (
            <li key={d.address} data-done={/^(Sealed|Funded|Paid out|Returned)$/.test(did(d, phase)) || undefined}>
              <span>
                {short(d.address)}
                {d === me && " (you)"}
              </span>
              <span>{did(d, phase)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
