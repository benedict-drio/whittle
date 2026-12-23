"use client";

import { useEffect, useRef, useState } from "react";
import type { Billet as Scene } from "../scene/billet.ts";

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** The carved block. A picture of it arrives with the page; the live one takes its place once it is ready. */
export function Billet({ debts, moved }: { debts: readonly number[]; moved: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const progress = useRef(1);
  const [state, setState] = useState<"still" | "live" | "none">("still");
  const [value, setValue] = useState(100);

  useEffect(() => {
    let gone = false;
    const start = async () => {
      try {
        const { mountBillet } = await import("../scene/billet.ts");
        const family = getComputedStyle(document.documentElement).getPropertyValue("--font-display");
        await document.fonts.load(`800 40px ${family}`);
        if (gone || !canvas.current) return;
        const fine = matchMedia("(min-width: 900px)").matches;
        scene.current = mountBillet(canvas.current, { debts, moved, font: family, fine, onRest: () => setState("live") });
        scene.current.cut(progress.current);
      } catch {
        // No WebGL here. The picture stays, and it already shows the finished cut.
        if (!gone) setState("none");
      }
    };
    const idle = typeof requestIdleCallback === "function" ? requestIdleCallback(start, { timeout: 2500 }) : setTimeout(start, 600);
    return () => {
      gone = true;
      if (typeof cancelIdleCallback === "function") cancelIdleCallback(idle as number);
      else clearTimeout(idle);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [debts, moved]);

  return (
    <figure className="billet" data-live={state === "live" || undefined}>
      <div className="stage">
        <img
          src="/block.webp"
          srcSet="/block-small.webp 760w, /block.webp 1520w"
          sizes="(min-width: 720px) 52vw, 100vw"
          width={1520}
          height={1640}
          alt="A block made of six coloured layers, marked $4,650. Its middle is carved down to a thin waist marked $800."
          fetchPriority="high"
        />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <figcaption data-still={state === "none" || undefined}>
        <label htmlFor="cut">Cut the debts down</label>
        <input
          id="cut"
          type="range"
          min={0}
          max={100}
          value={value}
          disabled={state !== "live"}
          style={{ "--done": `${value}%` } as React.CSSProperties}
          aria-describedby="cut-note"
          aria-valuetext={value === 0 ? "Uncut: everything owed" : value === 100 ? "Fully cut: only what moves" : `${value}% cut`}
          onChange={(e) => {
            const next = Number(e.target.value);
            setValue(next);
            progress.current = next / 100;
            scene.current?.cut(progress.current);
          }}
        />
        <p className="ends" aria-hidden="true">
          <span>{money(debts.reduce((a, b) => a + b, 0))} owed</span>
          <span>{money(moved)} moved</span>
        </p>
        <p id="cut-note">One layer for each debt. The waist is cut to scale.</p>
      </figcaption>
    </figure>
  );
}
