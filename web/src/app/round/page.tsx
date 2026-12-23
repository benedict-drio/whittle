import type { Metadata } from "next";
import { OpenRound } from "../../components/OpenRound.tsx";

export const metadata: Metadata = { title: "Open a round" };

export default function Page() {
  return (
    <section className="play narrow">
      <h1>Open a round.</h1>
      <p className="lede">List the wallets that will take part. Whoever opens a round gets no special view of it.</p>
      <OpenRound />
    </section>
  );
}
