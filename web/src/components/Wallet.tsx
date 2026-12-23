"use client";

import { useState, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { DESKS } from "../lib/round.ts";
import { connect, explain, forget, switchChain, walletStore, type Found } from "../lib/wallet.ts";

export const useWallet = () => useSyncExternalStore(walletStore.subscribe, walletStore.get, walletStore.server);
export const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
/** What to call a desk: its short address or, in a practice round, its letter. */
export function useNames() {
  const { seats } = useWallet();
  return (address: Address) => {
    const i = seats?.indexOf(address) ?? -1;
    return i < 0 ? short(address) : `Desk ${DESKS[i]}`;
  };
}

/** Connects a wallet, or shows the one that is connected. */
export function WalletPanel() {
  const { found, account, name, rightChain } = useWallet();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function attempt(run: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      await run();
    } catch (error) {
      setProblem(explain(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="wallet" aria-label="Your wallet">
      {account ? (
        <div className="who">
          <p>
            <strong>{short(account)}</strong> in {name}
          </p>
          <button type="button" className="quiet" onClick={forget}>
            Disconnect
          </button>
        </div>
      ) : found.length > 0 ? (
        <ul>
          {found.map((wallet: Found, i) => (
            <li key={wallet.id}>
              <button type="button" className={i === 0 ? "go" : "quiet"} aria-disabled={busy || undefined} onClick={() => void attempt(() => connect(wallet))}>
                {wallet.icon && <img src={wallet.icon} alt="" width={24} height={24} />}
                {busy && i === 0 ? "Look in your wallet…" : `Connect ${wallet.name}`}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          No wallet found in this browser. This app is tested with <a href="https://rabby.io">Rabby</a>. Install it, then reload this page.
        </p>
      )}
      {account && !rightChain && (
        <button type="button" className="go" aria-disabled={busy || undefined} onClick={() => void attempt(switchChain)}>
          Switch to BSC testnet
        </button>
      )}
      <p className="problem" role="alert">
        {problem}
      </p>
    </section>
  );
}
