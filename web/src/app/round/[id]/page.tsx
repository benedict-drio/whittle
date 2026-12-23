import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Seat } from "../../../components/Seat.tsx";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Round ${(await params).id}` };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  if (!/^[1-9]\d{0,17}$/.test(id)) notFound();
  return (
    <section className="play narrow">
      <h1>Round {id}</h1>
      <Seat id={id} />
    </section>
  );
}
