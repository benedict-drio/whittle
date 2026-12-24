"use client";

import { useEffect, useMemo, useState } from "react";
import type { Hex } from "viem";
import { dollars } from "../lib/round.ts";
import { Billet } from "./Billet.tsx";

/** The two totals a settled round agreed to publish. Anyone can read them, so no wallet is needed. */
export function Totals({ gross, moved, saved }: { gross: Hex; moved: Hex; saved?: readonly bigint[] }) {
  const [totals, setTotals] = useState<readonly bigint[] | "failed" | undefined>(saved);
  useEffect(() => {
    if (saved) return;
    let here = true;
    import("../lib/zama.ts")
      .then((zama) => zama.readPublished([gross, moved]))
      .then((read) => here && setTotals(read))
      .catch((error) => {
        console.warn(error);
        if (here) setTotals("failed");
      });
    return () => void (here = false);
  }, [gross, moved, saved]);
  return (
    <div className="totals" role="status">
      {totals === undefined && <p>Reading the totals this round agreed to publish…</p>}
      {totals === "failed" && <p>Zama’s service did not answer, so the totals cannot be shown. Reload to try again.</p>}
      {typeof totals === "object" && (
        <>
          <div>
            <p className="shrink">
              Owed {dollars(totals[0]!)}. <br />
              Moved {dollars(totals[1]!)}.
            </p>
            <p className="fine">The desks agreed to publish these two totals before they sealed. Everything else stays hidden.</p>
          </div>
          <Carved gross={totals[0]!} moved={totals[1]!} />
        </>
      )}
    </div>
  );
}

/** The round as a block. Too thin a waist could not carry its figure, so a round that nearly cancels out has no block. */
function Carved({ gross, moved }: { gross: bigint; moved: bigint }) {
  const share = gross > 0n ? Number(moved) / Number(gross) : 0;
  const layers = useMemo(() => Array.from({ length: 6 }, () => Number(gross) / 6e6), [gross]);
  if (share < 0.03 || share > 0.97) return null;
  return (
    <Billet
      debts={layers}
      moved={Number(moved) / 1e6}
      note={`Cut to scale: ${Math.round(share * 100)}% of what was owed had to move. The layers are equal because the size of each debt stays hidden.`}
    />
  );
}
