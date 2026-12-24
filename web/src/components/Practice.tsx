"use client";

import { parseAbi } from "viem";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { chain, HOUSE, PRACTICE } from "../lib/chain.ts";
import type { Round } from "../lib/house.ts";
import type { Play } from "../lib/practice.ts";
import { DESKS } from "../lib/round.ts";
import { forget } from "../lib/wallet.ts";
import { Action } from "./Action.tsx";
import { useWallet } from "./Wallet.tsx";

// The keys and the code that plays the other desks load only when somebody plays.
const practice = () => import("../lib/practice.ts");

export function StartPractice() {
  const router = useRouter();
  const [left, setLeft] = useState<bigint>();
  const [last, setLast] = useState<string>();
  useEffect(() => {
    if (!PRACTICE) return;
    chain.readContract({ address: PRACTICE, abi: parseAbi(["function left() view returns (uint256)"]), functionName: "left" }).then(setLeft, () => {});
    void practice().then((p) => setLast(p.lastRound()));
    // Most of the wait later on is this download, so start it while the visitor reads.
    void import("../lib/zama.ts").then((z) => z.warmUp()).catch(() => {});
  }, []);

  if (!PRACTICE || !HOUSE) {
    return (
      <p className="waiting">
        <strong>Practice rounds are not open yet.</strong> They open when the contract is on testnet. Until then, <Link href="/play">the example round</Link> does the same sums in your browser.
      </p>
    );
  }
  return (
    <div className="stack">
      {left === 0n ? (
        <p className="waiting">
          <strong>Today’s practice rounds have all been played.</strong> More open at midnight UTC. Until then, <Link href="/play">the example round</Link> does the same sums in your browser, or you can{" "}
          <Link href="/round">open a round</Link> with your own wallet.
        </p>
      ) : (
        <Action
          work={async (say) => {
            say("Opening a round, and giving five desks test money");
            const id = await (await practice()).startPractice();
            router.push(`/round/${id}`);
          }}
        >
          Start a round
        </Action>
      )}
      {last && (
        <p>
          <button type="button" className="quiet" onClick={() => void practice().then((p) => p.resumePractice()).then((id) => id && router.push(`/round/${id}`))}>
            Go back to round {last}
          </button>
        </p>
      )}
      <dl className="terms">
        <div>
          <dt>You are desk D</dt>
          <dd>You seal its debts, read its result and pay what it owes. This page plays the other four, with the amounts from the example.</dd>
        </div>
        <div>
          <dt>Sit anywhere</dt>
          <dd>Move to another desk at any time and see what it can read, and what it cannot.</dd>
        </div>
        <div>
          <dt>Test money only</dt>
          <dd>Every desk gets $1,000,000 in test dollars and its network fees. The five keys are made in this browser and stay in it.</dd>
        </div>
      </dl>
    </div>
  );
}

const quiet: Play = { doing: new Map(), stuck: false };

/** Plays the other four desks while a practice round is on screen, and says how that is going. */
export function useOthers(round: Round | null | undefined, refresh: () => Promise<void>) {
  const { seats } = useWallet();
  const [engine, setEngine] = useState<Awaited<ReturnType<typeof practice>>>();
  useEffect(() => {
    if (seats) void practice().then(setEngine);
  }, [seats]);
  const play = useSyncExternalStore(
    useCallback((tell: () => void) => engine?.playStore.subscribe(tell) ?? (() => {}), [engine]),
    () => engine?.playStore.get() ?? quiet,
    () => quiet,
  );
  useEffect(() => {
    if (engine && round && seats) void engine.playOthers(round, refresh);
  }, [engine, round, seats, refresh, play.stuck]);
  return play;
}

/** The five desks, and which of them the visitor sits at. Stands where a wallet would. */
export function Seats({ round, stuck }: { round: Round; stuck: boolean }) {
  const { seats, account } = useWallet();
  const here = seats?.includes(round.desks[0]!.address);
  if (!here) {
    return (
      <p className="waiting">
        You are playing a practice round, and this is a different one. <Link href="/try">Go back to yours</Link>, or{" "}
        <button type="button" className="quiet" onClick={forget}>
          use your own wallet
        </button>
        .
      </p>
    );
  }
  return (
    <section className="table-of-five" aria-label="Your practice round">
      <fieldset className="seats">
        <legend>You sit at</legend>
        {seats!.map((address, i) => (
          <label key={address}>
            <input type="radio" name="desk" checked={address === account} onChange={() => void practice().then((p) => p.sitAt(i))} />
            <span>
              <span className="sr">Desk </span>
              {DESKS[i]}
            </span>
          </label>
        ))}
      </fieldset>
      <p>{hint(round, DESKS[seats!.findIndex((s) => s === account)])}</p>
      {stuck && (
        <p className="problem" role="alert">
          One of the other desks could not finish its step.{" "}
          <button type="button" className="quiet" onClick={() => void practice().then((p) => p.tryAgain())}>
            Try again
          </button>
        </p>
      )}
    </section>
  );
}

/** What to look at next, from the desk the visitor sits at. */
function hint({ phase }: Round, desk?: string): string {
  switch (phase) {
    case "Open":
      return "Desk D is yours, and this page seals for the others. Desks D and E disagree about one debt: D says it owes $250, E says $200.";
    case "Netting":
      return "The contract is adding up numbers it cannot read.";
    case "Funding":
      if (desk === "D") return "Sit at desk E to see the other side of any disagreement. Then sit at desk A, which cannot see that there was one.";
      if (desk === "E") return "If desks D and E disagreed about a debt, both of them can see that. Now sit at desk A, which cannot.";
      return `If desks D and E disagreed about a debt, nothing that desk ${desk} can read shows it. Sit at desk D or E to see.`;
    case "Settled":
      return "The round is over. Sit at any desk to see what it paid or received.";
    default:
      return "This round did not settle, so every payment went back.";
  }
}
