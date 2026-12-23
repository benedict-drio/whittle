"use client";

import { useEffect, useRef, useState } from "react";
import type { Billet as Scene } from "../scene/billet.ts";

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

const REGROW = 700;
const CARVE = 2300;
const easeInOut = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);

type Props = {
  debts: readonly number[];
  moved: number;
  /** For a real round: what to say about this block. It has no picture, so without WebGL there is no block at all. */
  note?: string;
};

/** The carved block. A picture of it arrives with the page; the live one takes its place once it is ready. */
export function Billet({ debts, moved, note }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const progress = useRef(1);
  const opening = useRef(0);
  const [state, setState] = useState<"still" | "live" | "none">("still");
  const [value, setValue] = useState(100);

  function show(next: number) {
    progress.current = next;
    setValue(Math.round(next * 100));
    scene.current?.cut(next);
  }

  useEffect(() => {
    let gone = false;
    let opened = false;
    const arrived = performance.now();
    const start = async () => {
      try {
        const { mountBillet } = await import("../scene/billet.ts");
        const family = getComputedStyle(document.documentElement).getPropertyValue("--font-display");
        await document.fonts.load(`800 40px ${family}`);
        if (gone || !canvas.current) return;
        const fine = matchMedia("(min-width: 900px)").matches;
        scene.current = mountBillet(canvas.current, { debts, moved, font: family, fine, onRest });
        scene.current.cut(progress.current);
        function onRest() {
          setState("live");
          if (opened) return;
          opened = true;
          // Once, and only for people who can enjoy it: grow the block back, then carve it while the slider follows.
          const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
          // After four seconds people are reading, and a block that starts moving would only interrupt.
          const slow = performance.now() - arrived > 4000;
          if (!calm && !slow && !document.hidden && scrollY < innerHeight / 2) opening.current = requestAnimationFrame(open);
        }
        let began = 0;
        function open(now: number) {
          began ||= now;
          const t = now - began;
          show(t < REGROW ? 1 - easeInOut(t / REGROW) : easeInOut(Math.min(1, (t - REGROW) / CARVE)));
          opening.current = t < REGROW + CARVE ? requestAnimationFrame(open) : 0;
        }
      } catch {
        // No WebGL here. The picture stays, and it already shows the finished cut.
        if (!gone) setState("none");
      }
    };
    const idle = typeof requestIdleCallback === "function" ? requestIdleCallback(start, { timeout: 2500 }) : setTimeout(start, 600);
    return () => {
      gone = true;
      cancelAnimationFrame(opening.current);
      if (typeof cancelIdleCallback === "function") cancelIdleCallback(idle as number);
      else clearTimeout(idle);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [debts, moved]);

  if (note && state === "none") return null;
  return (
    <figure className="billet" data-live={state === "live" || undefined}>
      <div className="stage">
        {!note && (
        <img
          src="/block.webp"
          srcSet="/block-small.webp 760w, /block.webp 1520w"
          sizes="(min-width: 720px) 52vw, 100vw"
          width={1520}
          height={1640}
          alt="A block made of six coloured layers, marked $4,650. Its middle is carved down to a thin waist marked $800."
          fetchPriority="high"
        />
        )}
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
          onPointerDown={() => cancelAnimationFrame(opening.current)}
          onChange={(e) => {
            cancelAnimationFrame(opening.current);
            show(Number(e.target.value) / 100);
          }}
        />
        <p className="ends" aria-hidden="true">
          <span>{money(debts.reduce((a, b) => a + b, 0))} owed</span>
          <span>{money(moved)} moved</span>
        </p>
        <p id="cut-note">{note ?? "One layer for each debt. The waist is cut to scale."}</p>
      </figcaption>
    </figure>
  );
}
