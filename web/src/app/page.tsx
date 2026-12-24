import Link from "next/link";
import { Billet } from "../components/Billet.tsx";
import { Rival } from "../components/Rival.tsx";
import { EXPLORER, HOUSE, PRACTICE } from "../lib/chain.ts";
import { agreedDebts, dollars, EXAMPLE, net } from "../lib/round.ts";
import { savedRound } from "../lib/saved.ts";

const { owed, moved, desks } = net(EXAMPLE);
const agreed = agreedDebts(EXAMPLE);
const words = ["no", "one", "two", "three", "four", "five", "six", "seven"];

/** A finished round to look up, played with Rabby and five other desks. */
const PROOF = "6";
const proof = savedRound(PROOF);
const seats = proof?.trail.find(({ step }) => step === "Seal")?.transactions.length ?? 0;

const READERS = ["That desk", "The other side", "Others"];
const SIGHT: [string, string[]][] = [
  ["Who is in the round", ["Yes", "Yes", "Yes"]],
  ["The amount of a debt", ["Yes", "Yes", "Hidden"]],
  ["Whether a debt matched", ["Yes", "Yes", "Hidden"]],
  ["What a desk pays or receives", ["Yes", "Hidden", "Hidden"]],
  ["Whether the round settled", ["Yes", "Yes", "Yes"]],
];

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="say">
          <h1>
            Owe {dollars(owed)}.
            <br />
            Move {dollars(moved)}.
          </h1>
          <p className="lede">Trading desks cancel what they owe each other, under encryption. You see what you owe before you pay, and pay only the difference.</p>
          <Link className="go" href={PRACTICE ? "/try" : "/play"}>
            {PRACTICE ? "Play a round" : "Try the example"}
          </Link>
          <p className="note">
            No wallet needed. {PRACTICE && "Live on BNB Smart Chain testnet, built with the Zama Protocol. "}
            The figures are an example: {words[desks.length]} desks, {words[agreed.length]} debts.
          </p>
        </div>
        <Billet debts={agreed.map((amount) => Number(amount / 1_000_000n))} moved={Number(moved / 1_000_000n)} />
      </section>

      <section className="block" aria-labelledby="rival">
        <h2 id="rival">What a rival can read</h2>
        <p className="lede">
          The same {words[desks.length]} desks and the same {words[agreed.length]} debts, seen by someone who is on neither side of any of them.
        </p>
        <Rival />
      </section>

      <section className="block" aria-labelledby="sight">
        <h2 id="sight">Who can read what</h2>
        <p className="lede">No desk and no operator sees the whole picture. The sums are done on encrypted numbers.</p>
        <div className="sheet">
          <table aria-labelledby="sight">
            <thead>
              <tr>
                <td />
                {READERS.map((r) => (
                  <th key={r} scope="col">
                    {r}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SIGHT.map(([what, who]) => (
                <tr key={what}>
                  <th scope="row">{what}</th>
                  {who.map((answer, i) => (
                    <td key={READERS[i]} data-hidden={answer === "Hidden" || undefined}>
                      <span>{answer}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="fine">
          A round of five or more desks can agree, before anyone seals, to publish two totals when it settles. All the other desks
          together could work out one desk’s position, because they are the other side of its debts. Whittle relies on the Zama
          Protocol to decrypt only what the contract allows.
        </p>
      </section>

      <section className="block" aria-labelledby="steps">
        <h2 id="steps">How a round goes</h2>
        <ol className="steps">
          <li>
            <h3>Seal</h3>
            <p>Each desk encrypts what it owes, and is owed by, every other desk. Blanks are sealed as zeros, so a quiet desk looks like a busy one.</p>
          </li>
          <li>
            <h3>Net</h3>
            <p>A debt counts only when both desks sealed the same amount. If they did not, those two desks can see it, and nobody else can.</p>
          </li>
          <li>
            <h3>Fund</h3>
            <p>Each desk reads its own result before it is asked for any money. Then every desk makes the same payment call, even when it owes nothing, so the call does not show who owes.</p>
          </li>
          <li>
            <h3>Settle</h3>
            <p>One answer becomes public: did everyone pay in full? If yes, each desk is paid. If not by the deadline, everyone gets their money back.</p>
          </li>
        </ol>
      </section>

      {proof && (
        <section className="block proof" aria-labelledby="proof">
          <h2 id="proof">A round you can check</h2>
          <p className="shrink">
            Owed {dollars(proof.totals[0])}.
            <br />
            Moved {dollars(proof.totals[1])}.
          </p>
          <div>
            <p>
              Round {PROOF} settled on BNB Smart Chain testnet with {words[seats]} desks. We played it ourselves, with test money. The desks
              agreed to publish these two totals before they sealed. Every other amount stays hidden.
            </p>
            <Link className="quiet" href={`/round/${PROOF}`}>
              See round {PROOF} and its transactions
            </Link>
            <a className="quiet" href={`${EXPLORER}/address/${HOUSE}`}>
              See the contract on BscScan
            </a>
          </div>
        </section>
      )}
    </>
  );
}
