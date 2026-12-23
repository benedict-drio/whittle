"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mark } from "./Mark.tsx";

export const CODE = "https://github.com/benedict-drio/whittle";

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
        <Link href="/play" className="wide" aria-current={path === "/play" ? "page" : undefined}>
          Example round
        </Link>
        <a href={CODE} className="code">
          Code
        </a>
      </nav>
    </header>
  );
}
