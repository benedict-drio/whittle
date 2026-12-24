"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { HOUSE, PRACTICE } from "../lib/chain.ts";
import { SealRow } from "./SealRow.tsx";
import { DESKS, dollars, EXAMPLE, MAX_DEBT, parseAmount, plain, preview, type Said } from "../lib/round.ts";

const OUTSIDER = DESKS.length;
const SEATS = [...DESKS, "Outsider"];

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

/** Every key is a number some desk seals. You can read a key only from one of the two desks it belongs to. */
export function Board() {
  const [seat, setSeat] = useState(1);
  /** Motion follows a tap or a click. It never plays on arrival, and never makes the keyboard wait. */
  const pointer = useRef(false);
  const calm = () => !pointer.current || matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    const touched = () => void (pointer.current = true);
    const typed = () => void (pointer.current = false);
    addEventListener("pointerdown", touched);
    addEventListener("keydown", typed);
    return () => {
      removeEventListener("pointerdown", touched);
      removeEventListener("keydown", typed);
    };
  }, []);
  // React calls these when an element appears, so only keys whose reader changed turn over.
  const turnOver = useCallback((key: HTMLElement | null) => {
    if (!key || calm()) return;
    const cell = key.closest("td")!;
    key.animate([{ opacity: 0, transform: "perspective(500px) rotateX(-70deg)" }, {}], {
      duration: 280,
      easing: EASE_OUT,
      fill: "backwards",
      // A wave from the top left, where the light comes from.
      delay: (cell.cellIndex + (cell.parentElement as HTMLTableRowElement).rowIndex) * 22,
    });
  }, []);
  const settle = useCallback((figure: HTMLElement | null) => {
    if (figure && !calm()) figure.animate([{ opacity: 0.3, transform: "translateY(0.2em)" }, {}], { duration: 220, easing: EASE_OUT });
  }, []);
  const [said, setSaid] = useState<Said>(EXAMPLE);
  const [typing, setTyping] = useState<{ cell: string; text: string } | null>(null);
  const [problem, setProblem] = useState<{ cell: string; text: string } | null>(null);
  const seats = useRef<HTMLFieldSetElement>(null);
  const board = useRef<HTMLTableElement>(null);
  const id = useId();
  const outside = seat === OUTSIDER;
  const me = DESKS[seat];

  /** From a desk's seat you read the copy that desk sealed, which is what makes a mismatch visible. */
  const copy = (d: number): "debtor" | "creditor" => (d === seat ? "debtor" : "creditor");

  function finish(d: number, c: number, text: string) {
    const cell = `${d}-${c}`;
    const amount = parseAmount(text);
    if (amount === null) {
      setProblem({ cell, text: `“${text}” is not an amount a desk can seal. Write it like 1200 or 1200.50, up to ${dollars(MAX_DEBT)}.` });
      return;
    }
    setTyping(null);
    setProblem(null);
    setSaid((now) => {
      const side = copy(d);
      return { ...now, [side]: now[side].map((row, i) => (i === d ? row.map((old, j) => (j === c ? amount : old)) : row)) };
    });
  }

  // On a slow connection someone can pick a desk or type before this code arrives. Take that in, not only what comes after.
  useEffect(() => {
    for (const key of board.current?.querySelectorAll<HTMLInputElement>("input.key") ?? []) {
      if (key.value === key.defaultValue) continue;
      const [d, c] = key.dataset.cell!.split("-").map(Number);
      setTyping({ cell: key.dataset.cell!, text: key.value });
      finish(d!, c!, key.value);
    }
    const chosen = seats.current?.querySelector<HTMLInputElement>("input:checked");
    if (chosen) setSeat(Number(chosen.value));
    // Only on arrival: from here on React hears every change itself.
  }, []);

  // What this desk seals: what it owes every other desk, then what each of them owes it.
  const others = DESKS.flatMap((_, i) => (i === seat ? [] : [i]));
  const row = outside ? [] : [...others.map((c) => said.debtor[seat]![c]!), ...others.map((d) => said.creditor[d]![seat]!)];
  const position = outside ? null : preview(said, seat);
  return (
    <div className="table">
      <fieldset className="seats" ref={seats}>
        <legend>Where you sit</legend>
        {SEATS.map((name, i) => (
          <label key={name}>
            <input
              type="radio"
              name={`${id}-seat`}
              value={i}
              checked={seat === i}
              onChange={() => {
                setSeat(i);
                setTyping(null);
                setProblem(null);
              }}
            />
            <span>{i < OUTSIDER ? <><span className="sr">Desk </span>{name}</> : name}</span>
          </label>
        ))}
      </fieldset>

      <div className="tray">
        <table ref={board}>
          <caption className="sr">
            {outside ? "What an outsider sees: every amount is hidden." : `What Desk ${me} sees. Rows owe, columns are owed.`}
          </caption>
          <thead>
            <tr>
              <td>
                <span className="sr">Owes, across. Is owed, down.</span>
              </td>
              {DESKS.map((name, c) => (
                <th key={name} scope="col" data-me={c === seat || undefined}>
                  <span className="sr">Desk </span>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DESKS.map((debtor, d) => (
              <tr key={debtor}>
                <th scope="row" data-me={d === seat || undefined}>
                  <span className="sr">Desk </span>
                  {debtor}
                </th>
                {DESKS.map((creditor, c) => {
                  const cell = `${d}-${c}`;
                  if (d === c) return <td key={cell} className="none" />;
                  if (d !== seat && c !== seat) {
                    return (
                      <td key={cell}>
                        <div className="key" ref={turnOver}>
                          <span className="sr">Hidden</span>
                        </div>
                      </td>
                    );
                  }
                  const amount = said[copy(d)][d]![c]!;
                  const editing = typing?.cell === cell;
                  const shown = editing ? typing.text : plain(amount);
                  const wrong = problem?.cell === cell;
                  return (
                    <td key={cell}>
                      <input
                        className="key"
                        data-cell={cell}
                        data-zero={(!editing && amount === 0n) || undefined}
                        ref={turnOver}
                        style={{ "--chars": Math.max(4, shown.length) } as React.CSSProperties}
                        aria-label={d === seat ? `You owe Desk ${creditor}` : `Desk ${debtor} owes you`}
                        aria-invalid={wrong || undefined}
                        aria-describedby={wrong ? `${id}-problem` : undefined}
                        inputMode="decimal"
                        autoComplete="off"
                        enterKeyHint="next"
                        value={shown}
                        onFocus={(e) => e.currentTarget.select()}
                        onChange={(e) => {
                          setTyping({ cell, text: e.target.value });
                          setProblem(null);
                        }}
                        onBlur={(e) => finish(d, c, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setTyping(null);
                            setProblem(null);
                          }
                          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                          const keys = [...(board.current?.querySelectorAll("input") ?? [])];
                          const next = keys[keys.indexOf(e.currentTarget) + 1];
                          if (next) next.focus();
                          else e.currentTarget.blur();
                        }}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="slip">
        <p className="problem" id={`${id}-problem`} role="alert">
          {problem?.text}
        </p>
        {position ? (
          <>
            <h2>Desk {me}</h2>
            <dl>
              <div>
                <dt>You owe</dt>
                <dd>{dollars(position.owes)}</dd>
              </div>
              <div>
                <dt>You are owed</dt>
                <dd>{dollars(position.owed)}</dd>
              </div>
            </dl>
            <p className="result" role="status" data-pays={position.pays > 0n || undefined}>
              <span>{position.pays > 0n ? "You pay" : position.receives > 0n ? "You receive" : "You are even"}</span>
              <strong key={String(position.pays - position.receives)} ref={settle}>{dollars(position.pays + position.receives)}</strong>
              <span>if every debt matches</span>
            </p>
            <h3>Who else can read this</h3>
            <p>Each amount is known to one other desk, the one on the other side of it. Nobody else can read any of them.</p>
            <p className="hint">Two desks disagree about one debt in the example. Sit at D, then E, to find it.</p>
          </>
        ) : (
          <>
            <h2>Outsider</h2>
            <p>Twenty keys, all blank. They look the same whether a desk owes a fortune or nothing at all.</p>
            <h3>What an outsider can see</h3>
            <p>Which desks are in the round, when each one acts, and whether the round settled.</p>
          </>
        )}
        {!outside && <SealRow key={row.join()} row={row} desk={me!} />}
        <p className="waiting">
          <strong>This is an example, and nothing is recorded.</strong>
          {PRACTICE && HOUSE && " A practice round does the same with real transactions on testnet."}
        </p>
        {PRACTICE && HOUSE && (
          <Link className="quiet" href="/try">
            Play a practice round
          </Link>
        )}
        {said !== EXAMPLE && (
          <button type="button" className="quiet" onClick={() => { setSaid(EXAMPLE); setTyping(null); setProblem(null); }}>
            Put the example back
          </button>
        )}
      </div>
    </div>
  );
}
