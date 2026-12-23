"use client";

import { useCallback, useEffect, useId, useState } from "react";
import type { Address } from "viem";
import { chain, HOUSE } from "../lib/chain.ts";
import { houseAbi, PHASES } from "../lib/house.ts";
import { parseAmount, plain } from "../lib/round.ts";
import { explain, send } from "../lib/wallet.ts";
import { short, useWallet, WalletPanel } from "./Wallet.tsx";

type Round = { phase: (typeof PHASES)[number]; sealBy: number; members: readonly Address[]; sealed: readonly boolean[] };

async function readRound(id: bigint): Promise<Round | null> {
  const at = { address: HOUSE!, abi: houseAbi } as const;
  const [round, members] = await Promise.all([
    chain.readContract({ ...at, functionName: "round", args: [id] }),
    chain.readContract({ ...at, functionName: "membersOf", args: [id] }),
  ]);
  if (members.length === 0) return null;
  const seats = await Promise.all(members.map((m) => chain.readContract({ ...at, functionName: "seatOf", args: [id, m] })));
  return { phase: PHASES[round.phase]!, sealBy: Number(round.sealBy), members, sealed: seats.map((s) => s.isSealed) };
}

const when = (seconds: number) => new Date(seconds * 1000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export function Seat({ id }: { id: string }) {
  const { account } = useWallet();
  const [round, setRound] = useState<Round | null>();
  const [lost, setLost] = useState(false);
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

  if (!HOUSE) {
    return (
      <p className="waiting">
        <strong>Rounds are not open yet.</strong> They open when the contract is on testnet.
      </p>
    );
  }
  if (round === null) return <p className="lede">There is no round with this number.</p>;
  const mine = round && account ? round.members.indexOf(account) : -1;
  const late = round ? Date.now() / 1000 > round.sealBy : false;
  return (
    <div className="stack">
      {lost && (
        <p className="problem" role="status">
          BSC testnet is not answering. Still trying.
        </p>
      )}
      {!round ? (
        <p role="status">Reading the round…</p>
      ) : (
        <>
          <p className="lede" role="status">
            {round.phase === "Open"
              ? `${round.sealed.filter(Boolean).length} of ${round.members.length} have sealed. ${late ? "Sealing closed" : "Sealing closes"} ${when(round.sealBy)}.`
              : `This round is past sealing. Its phase is ${round.phase.toLowerCase()}.`}
          </p>
          <ul className="members">
            {round.members.map((m, i) => (
              <li key={m} data-sealed={round.sealed[i] || undefined}>
                <span>
                  {short(m)}
                  {i === mine && " (you)"}
                </span>
                <span>{round.sealed[i] ? "Sealed" : "Not sealed"}</span>
              </li>
            ))}
          </ul>
          <WalletPanel />
          {account && mine < 0 && <p>This wallet is not in the round. Switch to an account that is, or just watch: this page shows everything an outsider can see.</p>}
          {account && mine >= 0 && round.phase === "Open" && !late && (
            <Row key={`${id}-${account}`} id={BigInt(id)} house={HOUSE} me={account} others={round.members.filter((m) => m !== account)} again={round.sealed[mine]!} done={refresh} />
          )}
        </>
      )}
    </div>
  );
}

const STEPS = ["Fetching Zama’s public key", "Encrypting", "Waiting for your wallet and BSC testnet"] as const;

/** What this member owes, and is owed by, every other member. Every number is sealed, zeros included. */
function Row({ id, house, me, others, again, done }: { id: bigint; house: Address; me: Address; others: readonly Address[]; again: boolean; done: () => Promise<void> }) {
  const field = useId();
  const [text, setText] = useState<string[]>(() => others.flatMap(() => ["", ""]));
  const [wrong, setWrong] = useState<number>();
  const [step, setStep] = useState<number>();
  const [failed, setFailed] = useState("");
  const [sealed, setSealed] = useState(false);

  async function seal() {
    const amounts = text.map(parseAmount);
    const bad = amounts.findIndex((a) => a === null);
    setFailed("");
    setSealed(false);
    if (bad >= 0) {
      setWrong(bad);
      return document.getElementById(`${field}-${bad}`)?.focus();
    }
    const side = (n: 0 | 1) => others.map((_, i) => amounts[2 * i + n]!);
    let now = 0;
    const next = (n: number) => setStep((now = n));
    try {
      next(0);
      const { warmUp, sealRow } = await import("../lib/zama.ts");
      await warmUp();
      next(1);
      const row = await sealRow([...side(0), ...side(1)], { member: me, house });
      next(2);
      const n = others.length;
      await send({ address: house, abi: houseAbi, functionName: "seal", args: [id, row.handles.slice(0, n), row.handles.slice(n), row.proof] });
      setSealed(true);
      await done();
    } catch (error) {
      setFailed(now === 2 ? explain(error) : "Zama’s service did not answer. Check your connection and try again.");
      if (now < 2) console.warn(error);
    }
    setStep(undefined);
  }

  const busy = step !== undefined;
  return (
    <form
      className="stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) void seal();
      }}
    >
      <div>
        <h2>Your row</h2>
        <p>Leave a box empty where there is no debt. It is sealed as a zero, so nobody can tell it was empty.</p>
      </div>
      <div className="rows">
        {others.map((them, i) => (
          <fieldset key={them}>
            <legend>{short(them)}</legend>
            {(["You owe them", "They owe you"] as const).map((label, n) => {
              const k = 2 * i + n;
              const isWrong = wrong === k;
              return (
                <div className="field" key={label}>
                  <label htmlFor={`${field}-${k}`}>{label}</label>
                  <input
                    id={`${field}-${k}`}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0"
                    enterKeyHint="next"
                    value={text[k]}
                    readOnly={busy}
                    aria-invalid={isWrong || undefined}
                    aria-describedby={isWrong ? `${field}-wrong` : undefined}
                    onChange={(e) => {
                      setText((t) => t.with(k, e.target.value));
                      if (isWrong) setWrong(undefined);
                    }}
                    onBlur={() => {
                      const amount = parseAmount(text[k]!);
                      if (amount === null) setWrong(k);
                      else if (amount > 0n) setText((t) => t.with(k, plain(amount)));
                    }}
                  />
                </div>
              );
            })}
            {wrong !== undefined && Math.floor(wrong / 2) === i && (
              <p className="problem" id={`${field}-wrong`} role="alert">
                “{text[wrong]}” is not an amount. Write it like 1200 or 1200.50.
              </p>
            )}
          </fieldset>
        ))}
      </div>
      <button type="submit" className="go" aria-disabled={busy || undefined}>
        {busy ? "Sealing…" : again ? "Seal again" : "Seal my row"}
      </button>
      {again && !busy && !sealed && <p className="fine">You have sealed a row. The contract lets nobody read it back, not even you. Sealing again replaces it.</p>}
      <div role="status">
        {busy && (
          <ol className="doing">
            {STEPS.map((label, i) => (
              <li key={label} data-state={i < step ? "done" : i === step ? "now" : undefined}>
                {label}
                {i === step && "…"}
              </li>
            ))}
          </ol>
        )}
        {sealed && !busy && <p><strong>Your row is sealed.</strong> The other side of each debt has to seal the same amount for it to count.</p>}
      </div>
      <p className="problem" role="alert">
        {failed}
      </p>
    </form>
  );
}
