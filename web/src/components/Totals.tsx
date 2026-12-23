"use client";

import { useEffect, useState } from "react";
import type { Hex } from "viem";
import { dollars } from "../lib/round.ts";

/** The two totals a settled round agreed to publish. Anyone can read them, so no wallet is needed. */
export function Totals({ gross, moved }: { gross: Hex; moved: Hex }) {
  const [totals, setTotals] = useState<bigint[] | "failed">();
  useEffect(() => {
    let here = true;
    import("../lib/zama.ts")
      .then((zama) => zama.readPublished([gross, moved]))
      .then((read) => here && setTotals(read))
      .catch((error) => {
        console.warn(error);
        if (here) setTotals("failed");
      });
    return () => void (here = false);
  }, [gross, moved]);
  return (
    <div className="totals" role="status">
      {totals === undefined && <p>Reading the totals this round agreed to publish…</p>}
      {totals === "failed" && <p>Zama’s service did not answer, so the totals cannot be shown. Reload to try again.</p>}
      {Array.isArray(totals) && (
        <>
          <p className="shrink">
            Owed {dollars(totals[0]!)}. <br />
            Moved {dollars(totals[1]!)}.
          </p>
          <p className="fine">The desks agreed to publish these two totals before they sealed. Everything else stays hidden.</p>
        </>
      )}
    </div>
  );
}
