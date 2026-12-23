"use client";

import { useId, useState } from "react";
import type { Address } from "viem";
import { houseAbi } from "../lib/house.ts";
import { parseAmount, plain } from "../lib/round.ts";
import { explain, send } from "../lib/wallet.ts";
import { useNames, useWallet } from "./Wallet.tsx";

const STEPS = ["Fetching Zama’s public key", "Encrypting", "Waiting for your wallet and the network"] as const;
const PRACTICE_STEPS = [STEPS[0], STEPS[1], "Waiting for the network"] as const;

type Props = {
  id: bigint;
  house: Address;
  me: Address;
  others: readonly Address[];
  again: boolean;
  /** Practice only: the amounts already in the boxes. */
  start?: { owes: readonly bigint[]; owed: readonly bigint[] };
  done: () => Promise<void>;
};

/** What this desk owes, and is owed by, every other desk. Every number is sealed, zeros included. */
export function Row({ id, house, me, others, again, start, done }: Props) {
  const field = useId();
  const name = useNames();
  const steps = useWallet().seats ? PRACTICE_STEPS : STEPS;
  const [text, setText] = useState<string[]>(() => others.flatMap((_, i) => [start?.owes[i], start?.owed[i]].map((amount) => (amount ? plain(amount) : ""))));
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
        <div className="cols" aria-hidden="true">
          <span>Desk</span>
          <span>You owe them</span>
          <span>They owe you</span>
        </div>
        {others.map((them, i) => (
          <div className="line" key={them}>
            <span className="whole" aria-hidden="true">
              {name(them)}
            </span>
            {[`You owe ${name(them)}`, `${name(them)} owes you`].map((label, n) => {
              const k = 2 * i + n;
              const isWrong = wrong === k;
              return (
                <div className="field" key={label}>
                  <label className="sr" htmlFor={`${field}-${k}`}>
                    {label}
                  </label>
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
          </div>
        ))}
      </div>
      <button type="submit" className="go" aria-disabled={busy || undefined}>
        {busy ? "Sealing…" : again ? "Seal again" : "Seal my row"}
      </button>
      {again && !busy && !sealed && <p className="fine">You have sealed a row. The contract lets nobody read it back, not even you. Sealing again replaces it.</p>}
      <div role="status">
        {busy && (
          <ol className="doing">
            {steps.map((label, i) => (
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
