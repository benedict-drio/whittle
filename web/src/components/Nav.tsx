"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PRACTICE } from "../lib/chain.ts";
import { Mark } from "./Mark.tsx";

export const CODE = "https://github.com/benedict-drio/whittle";

// A real round, once visitors can play one. Until then, the example that runs in the page.
const round = PRACTICE ? "/try" : "/play";

export function Nav() {
  const path = usePathname();
  return (
    <header className="bar">
      <Link href="/" className="mark" aria-current={path === "/" ? "page" : undefined}>
        <Mark />
        Whittle
      </Link>
      <nav aria-label="Main">
        <Link href="/#steps">How it works</Link>
        <Link href={round} className="wide" aria-current={path === round ? "page" : undefined}>
          {PRACTICE ? "Play a round" : "Example round"}
        </Link>
        <a href={CODE} className="code">
          Code
        </a>
      </nav>
    </header>
  );
}
