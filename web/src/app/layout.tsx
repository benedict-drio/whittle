import type { Metadata, Viewport } from "next";
import { Red_Hat_Display, Red_Hat_Text, Stack_Sans_Notch } from "next/font/google";
import Link from "next/link";
import { Mark } from "../components/Mark.tsx";
import { Nav } from "../components/Nav.tsx";
import { CODE } from "../lib/links.ts";
import { agreedDebts, EXAMPLE } from "../lib/round.ts";
import "./globals.css";

const display = Red_Hat_Display({ subsets: ["latin"], variable: "--font-display" });
const text = Red_Hat_Text({ subsets: ["latin"], variable: "--font-text" });
const mark = Stack_Sans_Notch({ subsets: ["latin"], weight: "700", variable: "--font-mark" });

const EXAMPLE_LAYERS = agreedDebts(EXAMPLE).map((amount) => Number(amount / 1_000_000n)).reverse();
const claim = "Firms that owe each other cancel their debts under encryption and move only the difference.";

export const metadata: Metadata = {
  title: { default: "Whittle", template: "%s · Whittle" },
  description: claim,
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: "#b9cfc4" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} ${mark.variable}`}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Nav />
        <main id="main">{children}</main>
        <footer className="foot">
          {/* The example round's six debts again, each layer as thick as its amount. */}
          <div className="strata" aria-hidden="true">
            {EXAMPLE_LAYERS.map((share, i) => (
              <span key={i} style={{ flexGrow: share }} />
            ))}
          </div>
          <div className="base">
            <p className="claim">{claim}</p>
            <nav aria-label="Footer">
              <ul>
                <li><Link href="/play">Example round</Link></li>
                <li><Link href="/#steps">How a round goes</Link></li>
                <li><Link href="/#sight">Who can read what</Link></li>
              </ul>
              <ul>
                <li><a href={CODE}>Code</a></li>
                <li><a href={`${CODE}/blob/main/docs/DECISIONS.md`}>Design decisions</a></li>
                <li><a href={`${CODE}/blob/main/docs/EVIDENCE.md`}>What has been tested</a></li>
              </ul>
            </nav>
            <p className="small">
              <Mark size={28} />
              <span>Built with the Zama Protocol for BNB Smart Chain testnet. Test money only, and the contract has not been audited.</span>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
