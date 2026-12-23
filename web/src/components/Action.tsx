"use client";

import { useRef, useState, type ReactNode } from "react";
import { explain } from "../lib/wallet.ts";

type Props = {
  children: ReactNode;
  /** Does the work, saying what is happening as it goes. */
  work: (say: (now: string) => void) => Promise<void>;
  quiet?: boolean;
};

/** A button for something that takes a while: says what it is waiting for, and what went wrong. */
export function Action({ children, work, quiet = false }: Props) {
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
