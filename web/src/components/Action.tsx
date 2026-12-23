"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { explain } from "../lib/wallet.ts";

type Props = {
  children: ReactNode;
  /** Does the work, saying what is happening as it goes. */
  work: (say: (now: string) => void) => Promise<void>;
  quiet?: boolean;
  /** Starts by itself. For work that asks the visitor for nothing. */
  auto?: boolean;
};

/** A button for something that takes a while: says what it is waiting for, and what went wrong. */
export function Action({ children, work, quiet = false, auto = false }: Props) {
  const [now, setNow] = useState<string>();
  const [failed, setFailed] = useState("");
  const running = useRef(false);
  async function run() {
    if (running.current) return;
    running.current = true;
    setFailed("");
    setNow("Starting");
    try {
      await work(setNow);
    } catch (error) {
      setFailed(explain(error));
    } finally {
      running.current = false;
      setNow(undefined);
    }
  }
  const begin = useRef(run);
  useEffect(() => {
    if (auto) void begin.current();
  }, [auto]);
  return (
    <div className="action">
      <button type="button" className={quiet ? "quiet" : "go"} aria-disabled={now !== undefined || undefined} onClick={() => void run()}>
        {children}
      </button>
      <p className="now" role="status">
        {now && `${now}…`}
      </p>
      <p className="problem" role="alert">
        {failed}
      </p>
    </div>
  );
}
