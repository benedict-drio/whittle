"use client";

import { useEffect, useRef, useState } from "react";
import { bytesToHex } from "viem";
import type { Binding, SealedRow } from "../lib/zama.ts";

const STEPS = ["Fetching Zama’s public key", "Encrypting", "Asking BSC testnet’s verifier"] as const;

type State =
  | { at: "idle" }
  | { at: "working"; step: number }
  | { at: "done"; sealed: SealedRow; accepted: boolean; seconds: number }
  | { at: "failed"; step: number };

const standIn = () => bytesToHex(crypto.getRandomValues(new Uint8Array(20)));
const zama = () => import("../lib/zama.ts");

/** Encrypts the desk's row for real. It is a rehearsal: the result goes to the verifier, not into a round. */
export function SealRow({ row, desk }: { row: readonly bigint[]; desk: string }) {
  const [state, setState] = useState<State>({ at: "idle" });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const show = (next: State) => alive.current && setState(next);

  async function run() {
    let step = 0;
    const next = (n: number) => show({ at: "working", step: (step = n) });
    try {
      next(0);
      const { warmUp, sealRow, chainAccepts } = await zama();
      await warmUp();
      // The example has no accounts behind it, so two random addresses stand in for the desk and the contract.
      const binding: Binding = { member: standIn(), house: standIn() };
      next(1);
      const from = performance.now();
      const sealed = await sealRow(row, binding);
      const seconds = (performance.now() - from) / 1000;
      next(2);
      show({ at: "done", sealed, accepted: await chainAccepts(sealed, binding), seconds });
    } catch (error) {
      console.warn("Encryption stopped at:", STEPS[step], error);
      show({ at: "failed", step });
    }
  }

  const busy = state.at === "working";
  return (
    <section className="seal" aria-labelledby="seal-title">
      <h3 id="seal-title">Encrypt it for real</h3>
      <p>
        This page can encrypt Desk {desk}’s {row.length} numbers with the Zama Protocol, zeros included. Only the encrypted version leaves
        your browser.
      </p>
      {state.at !== "done" && (
        <button
          type="button"
          className="go"
          aria-disabled={busy || undefined}
          onPointerEnter={() => void zama().then((z) => z.warmUp()).catch(() => {})}
          onClick={() => !busy && void run()}
        >
          {busy ? "Encrypting…" : state.at === "failed" ? "Try again" : "Encrypt this row"}
        </button>
      )}
      <div role="status">
        {busy && (
          <ol className="doing">
            {STEPS.map((label, i) => (
              <li key={label} data-state={i < state.step ? "done" : i === state.step ? "now" : undefined}>
                {label}
                {i === state.step && "…"}
                {i < state.step && <span className="sr"> (done)</span>}
              </li>
            ))}
          </ol>
        )}
        {state.at === "failed" && (
          <p className="problem">
            {state.step === 2
              ? "The row was encrypted, but BSC testnet did not answer. Try again in a moment."
              : "Zama’s service did not answer. Check your connection and try again."}
          </p>
        )}
        {state.at === "done" && !state.accepted && (
          <p className="problem">The verifier refused this row. Nothing was sent. Reload the page and try again.</p>
        )}
        {state.at === "done" && state.accepted && (
          <>
            <p>
              <strong>
                Encrypted in {state.seconds.toFixed(0)} seconds. BSC testnet’s verifier accepts all {row.length} numbers.
              </strong>{" "}
              This is all an outsider would get:
            </p>
            <ul className="handles">
              {state.sealed.handles.map((h) => (
                // Every handle ends in the same few characters, so show the part that differs.
                <li key={h}>{h.slice(0, 18)}…</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
