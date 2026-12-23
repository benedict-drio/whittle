"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { getAddress, isAddress, parseEventLogs, type Address } from "viem";
import { HOUSE } from "../lib/chain.ts";
import { houseAbi, MAX_MEMBERS, MIN_FOR_TOTALS, MIN_MEMBERS } from "../lib/house.ts";
import { explain, send } from "../lib/wallet.ts";
import { useWallet, WalletPanel } from "./Wallet.tsx";

const WINDOWS = [
  { label: "10 minutes", seconds: 600 },
  { label: "1 hour", seconds: 3_600 },
  { label: "1 day", seconds: 86_400 },
];

/** Reads addresses however they were pasted, and says exactly which one is wrong. */
export function readMembers(text: string): { members: Address[]; problem?: string } {
  const members: Address[] = [];
  for (const word of text.split(/[\s,;]+/).filter(Boolean)) {
    if (!isAddress(word, { strict: false })) return { members, problem: `“${word}” is not a wallet address. An address starts with 0x and has 42 characters.` };
    const address = getAddress(word);
    if (members.includes(address)) return { members, problem: `${address} is listed twice.` };
    members.push(address);
  }
  if (members.length < MIN_MEMBERS) return { members, problem: `A round needs at least ${MIN_MEMBERS} wallets. You have listed ${members.length}.` };
  if (members.length > MAX_MEMBERS) return { members, problem: `A round takes at most ${MAX_MEMBERS} wallets. You have listed ${members.length}.` };
  return { members };
}

export function OpenRound() {
  const { account } = useWallet();
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [sealFor, setSealFor] = useState(3_600);
  const [fundFor, setFundFor] = useState(3_600);
  const [totals, setTotals] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");

  async function open() {
    const { members, problem } = readMembers(text);
    setProblem(problem ?? "");
    setFailed("");
    if (problem) return document.getElementById(`${id}-members`)?.focus();
    setBusy(true);
    try {
      const receipt = await send({ address: HOUSE!, abi: houseAbi, functionName: "open", args: [members, sealFor, fundFor, totals] });
      const [opened] = parseEventLogs({ abi: houseAbi, logs: receipt.logs, eventName: "RoundOpened" });
      router.push(`/round/${opened!.args.roundId}`);
    } catch (error) {
      setFailed(explain(error));
      setBusy(false);
    }
  }

  const choice = (legend: string, value: number, change: (n: number) => void) => (
    <fieldset className="seats">
      <legend>{legend}</legend>
      {WINDOWS.map((w) => (
        <label key={w.seconds}>
          <input type="radio" name={`${id}-${legend}`} checked={value === w.seconds} onChange={() => change(w.seconds)} />
          <span>{w.label}</span>
        </label>
      ))}
    </fieldset>
  );

  return (
    <div className="stack">
      <WalletPanel />
      {!HOUSE && (
        <p className="waiting">
          <strong>Rounds are not open yet.</strong> They open when the contract is on testnet. You can connect your wallet now to check that it works.
        </p>
      )}
      {HOUSE && account && (
        <form
          className="stack"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) void open();
          }}
        >
          <div className="field">
            <label htmlFor={`${id}-members`}>Wallet addresses, one per line</label>
            <textarea
              id={`${id}-members`}
              rows={6}
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="none"
              value={text}
              aria-invalid={problem ? true : undefined}
              aria-describedby={`${id}-help ${id}-problem`}
              onChange={(e) => {
                setText(e.target.value);
                setProblem("");
              }}
            />
            <p id={`${id}-help`} className="fine">
              {MIN_MEMBERS} to {MAX_MEMBERS} wallets. The list is public, so anyone can see who takes part.{" "}
              {!text.toLowerCase().includes(account.toLowerCase()) && (
                <button type="button" className="quiet" onClick={() => setText((t) => `${t.trimEnd()}${t.trim() ? "\n" : ""}${account}\n`)}>
                  Add my own address
                </button>
              )}
            </p>
            <p id={`${id}-problem`} className="problem" role="alert">
              {problem}
            </p>
          </div>
          {choice("Time to seal", sealFor, setSealFor)}
          {choice("Time to pay, once netted", fundFor, setFundFor)}
          <label className="tick">
            <input type="checkbox" checked={totals} onChange={(e) => setTotals(e.target.checked)} />
            <span>
              <strong>Publish two totals when it settles:</strong> all the debt cancelled or paid, and what actually moved. Only happens if{" "}
              {MIN_FOR_TOTALS} or more members seal.
            </span>
          </label>
          <button type="submit" className="go" aria-disabled={busy || undefined}>
            {busy ? "Confirm in your wallet…" : "Open the round"}
          </button>
          <p className="problem" role="alert">
            {failed}
          </p>
        </form>
      )}
    </div>
  );
}
