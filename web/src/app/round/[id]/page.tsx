import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Seat } from "../../../components/Seat.tsx";
import { HOUSE } from "../../../lib/chain.ts";
import { isOver, readRound, type Round } from "../../../lib/house.ts";
import { savedRound } from "../../../lib/saved.ts";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Round ${(await params).id}` };
}

/** A finished round never changes, so it is read once and sent with the page. Any other is left to the browser. */
const finished = new Map<string, Round>();
async function readFinished(id: string): Promise<Round | undefined> {
  if (!HOUSE) return undefined;
  const known = finished.get(id);
  if (known) return known;
  const tooSlow = new Promise<null>((done) => setTimeout(done, 3_000, null));
  const round = await Promise.race([readRound(BigInt(id)), tooSlow]).catch(() => null);
  if (!round || !isOver(round)) return undefined;
  if (finished.size < 500) finished.set(id, round);
  return round;
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  if (!/^[1-9]\d{0,17}$/.test(id)) notFound();
  return (
    <section className="play narrow">
      <h1>Round {id}</h1>
      <Seat id={id} first={await readFinished(id)} saved={savedRound(id)} />
    </section>
  );
}
