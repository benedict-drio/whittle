import type { Metadata, Viewport } from "next";
import { Red_Hat_Display, Red_Hat_Text, Stack_Sans_Notch } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const display = Red_Hat_Display({ subsets: ["latin"], variable: "--font-display" });
const text = Red_Hat_Text({ subsets: ["latin"], variable: "--font-text" });
const mark = Stack_Sans_Notch({ subsets: ["latin"], weight: "700", variable: "--font-mark" });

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
        <header className="bar">
          <Link href="/" className="mark">
            Whittle
          </Link>
          <a className="quiet" href="https://github.com/benedict-drio/whittle">
            Read the code
          </a>
        </header>
        <main id="main">{children}</main>
        <footer className="foot">
          <p>{claim}</p>
          <p>Built for BNB Smart Chain testnet, with test money. The contract has not been audited.</p>
        </footer>
      </body>
    </html>
  );
}
