import type { Metadata } from "next";
import { ExampleDebts } from "../../components/ExampleDebts.tsx";
import { StartPractice } from "../../components/Practice.tsx";

export const metadata: Metadata = { title: "Play a round" };

export default function Page() {
  return (
    <section className="play narrow start">
      <h1>Play a whole round.</h1>
      <p className="lede">Five desks, encrypted debts and real transactions on BSC testnet. No wallet needed.</p>
      <div className="sides">
        <StartPractice />
        <ExampleDebts />
      </div>
    </section>
  );
}
