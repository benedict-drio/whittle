"use client";

import { useEffect, useState } from "react";
import { EXPLORER, HOUSE } from "../lib/chain.ts";
import { readTrail, type Trail } from "../lib/trail.ts";

/** Every transaction of a finished round. An old round that nobody saved gets a link to the contract instead. */
export function Transactions({ id, paidOut, saved }: { id: bigint; paidOut: number; saved?: Trail }) {
  const [trail, setTrail] = useState<Trail | null | undefined>(saved);
  useEffect(() => {
    if (saved) return;
    let here = true;
    readTrail(id, paidOut).then(
      (read) => here && setTrail(read),
      () => here && setTrail(null),
    );
    return () => void (here = false);
  }, [id, paidOut, saved]);
  return (
    <section className="trail" aria-labelledby="trail">
      <h2 id="trail">Transactions</h2>
      {trail === undefined && <p role="status">Looking for this round’s transactions…</p>}
      {trail === null && (
        <p>
          This round’s transactions could not be listed. They are among <a href={`${EXPLORER}/address/${HOUSE}`}>all of the contract’s transactions on BscScan</a>.
        </p>
      )}
      {trail && (
        <>
          <p className="fine">Each one opens on BscScan. What a desk owes is encrypted in all of them.</p>
          <dl>
            {trail.map(({ step, transactions }) => (
              <div key={step}>
                <dt>{step}</dt>
                <dd>
                  {transactions.map((hash, i) => (
                    <a key={hash} href={`${EXPLORER}/tx/${hash}`} aria-label={`${step}, transaction ${i + 1} of ${transactions.length}, ${hash.slice(0, 8)}`}>
                      {hash.slice(0, 8)}
                    </a>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}
