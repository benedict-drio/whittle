import type { Metadata } from "next";
import { Board } from "../../components/Board.tsx";

export const metadata: Metadata = { title: "The example round" };

export default function Play() {
  return (
    <section className="play">
      <h1>Sit at any desk.</h1>
      <p className="lede">Read across for what a desk owes, and down for what it is owed. Change any amount you can see.</p>
      <Board />
    </section>
  );
}
