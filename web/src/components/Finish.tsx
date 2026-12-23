"use client";

import { encodeFunctionData, parseAbi } from "viem";
import { HOUSE, MULTICALL } from "../lib/chain.ts";
import { call, houseAbi, isSet, MIN_MEMBERS, readRound, SETTLE_GRACE, type Desk, type Round } from "../lib/house.ts";
import { largest, send, Told } from "../lib/wallet.ts";
import { Action } from "./Action.tsx";
import { when } from "./when.ts";

const multicall = parseAbi([
  "struct Call { address target; bool allowFailure; bytes callData; }",
  "struct Result { bool success; bytes returnData; }",
  "function aggregate3(Call[] calls) payable returns (Result[])",
]);
type Say = (now: string) => void;

/** Who still has money coming. A desk whose payment never arrived has nothing to get back. */
export const unpaid = (round: Round): Desk[] =>
  round.desks.filter((d) => !d.released && isSet(round.phase === "Settled" ? d.toReceive : d.deposited));

/** Pays out every desk that is still waiting, as many in one transaction as fit. */
async function payOut(id: bigint, say: Say) {
  for (;;) {
    const round = (await readRound(id))!;
    const waiting = unpaid(round);
    if (waiting.length === 0) return;
    say(round.phase === "Settled" ? "Confirm in your wallet: paying everyone" : "Confirm in your wallet: returning every payment");
    const make = (n: number) => ({
      address: MULTICALL,
      abi: multicall,
      functionName: "aggregate3",
      args: [
        waiting.slice(0, n).map((desk) => ({
          target: HOUSE!,
          allowFailure: false,
          callData: encodeFunctionData({ abi: houseAbi, functionName: "release", args: [id, desk.address] }),
        })),
      ],
    });
    await send(make(await largest(waiting.length, make)));
  }
}

async function net(id: bigint, say: Say) {
  for (;;) {
    const round = (await readRound(id))!;
    if (round.phase !== "Open" && round.phase !== "Netting") return;
    const all = 2 * round.desks.length;
    say(round.cursor ? `Confirm in your wallet: step ${round.cursor} of ${all} is done` : "Confirm in your wallet");
    const make = (n: number) => call("net", id, BigInt(n));
    await send(make(await largest(all - round.cursor, make)));
  }
}

async function settle(id: bigint, say: Say) {
  const ask = async () => {
    const { outcome } = (await readRound(id))!;
    say("Zama is reading the answer");
    const { readAnswer } = await import("../lib/zama.ts");
    return readAnswer(outcome);
  };
  // Someone may have asked already. An old "no" can be out of date, because a desk can still pay the rest.
  let answer = isSet((await readRound(id))!.outcome) ? await ask() : undefined;
  if (!answer?.yes) {
    say("Confirm in your wallet: asking whether everyone paid in full");
    await send(call("requestOutcome", id));
    answer = await ask();
  }
  if (!answer.yes) {
    throw new Told("At least one payment fell short. Nobody can see whose. That desk can fund again until the time runs out, then anyone can settle.");
  }
  say("Confirm in your wallet: settling");
  await send(call("settle", id, answer.proof));
  await payOut(id, say);
}

/** The next step that belongs to nobody in particular. Any wallet may take it, and it shows the wallet nothing. */
export function Finish({ round, refresh }: { round: Round; refresh: () => Promise<void> }) {
  const { id, phase, desks, now } = round;
  const act = (work: (id: bigint, say: Say) => Promise<void>) => async (say: Say) => {
    try {
      await work(id, say);
    } finally {
      await refresh();
    }
  };
  const sealed = desks.filter((d) => d.isSealed);

  if (phase === "Open" && (sealed.length === desks.length || now > round.sealBy)) {
    return sealed.length < MIN_MEMBERS ? (
      <section className="step">
        <h2>Close the round</h2>
        <p>Fewer than {MIN_MEMBERS} desks sealed in time, so there is nothing to net. No money has moved.</p>
        <Action work={act(net)}>Close it</Action>
      </section>
    ) : (
      <section className="step">
        <h2>Net the debts</h2>
        <p>
          The contract does the sums on encrypted numbers. Any wallet can start it, and it learns nothing by doing so.
          {sealed.length < desks.length && " Desks that did not seal are left out, with every debt they are part of."}
        </p>
        <Action work={act(net)}>Net the round</Action>
      </section>
    );
  }
  if (phase === "Netting") {
    return (
      <section className="step">
        <h2>Finish netting</h2>
        <p>
          Netting stopped at step {round.cursor} of {2 * desks.length}. Any wallet can carry on from there.
        </p>
        <Action work={act(net)}>Carry on</Action>
      </section>
    );
  }
  if (phase === "Funding") {
    const everyone = sealed.every((d) => d.hasFunded);
    const over = now > round.fundBy + SETTLE_GRACE;
    return (
      <>
        {everyone && (
          <section className="step">
            <h2>Settle the round</h2>
            <p>One answer becomes public: did everyone pay in full? If yes, the contract pays every desk. Any wallet can do this. It takes up to three confirmations.</p>
            <Action work={act(settle)}>Settle and pay everyone</Action>
          </section>
        )}
        {over ? (
          <section className="step">
            <h2>Cancel the round</h2>
            <p>The time to fund has run out. Any wallet can cancel the round, and every payment goes back to the desk that made it.</p>
            <Action
              quiet={everyone}
              work={act(async (id, say) => {
                say("Confirm in your wallet: cancelling");
                await send(call("cancel", id));
                await payOut(id, say);
              })}
            >
              Cancel and return every payment
            </Action>
          </section>
        ) : (
          now > round.fundBy && !everyone && <p>The time to fund has run out. Anyone can cancel the round from {when(round.fundBy + SETTLE_GRACE)}, and every payment goes back.</p>
        )}
      </>
    );
  }
  if ((phase === "Settled" || phase === "Cancelled") && unpaid(round).length > 0) {
    return (
      <section className="step">
        <h2>{phase === "Settled" ? "Pay every desk" : "Return every payment"}</h2>
        <p>
          {unpaid(round).length} of {desks.length} desks are still waiting. Any wallet can send all of them their money at once.
        </p>
        <Action work={act(payOut)}>{phase === "Settled" ? "Pay everyone" : "Return every payment"}</Action>
      </section>
    );
  }
  return null;
}
