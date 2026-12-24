import { DESKS, dollars, EXAMPLE, plain } from "../lib/round.ts";

const C = DESKS.indexOf("C");
const owes = (to: (typeof DESKS)[number]) => dollars(EXAMPLE.debtor[C]![DESKS.indexOf(to)]!);

/** The example's debts as someone outside them reads them: every amount, or none. Only debts both desks agree on. */
function Keys({ open, caption }: { open: boolean; caption: string }) {
  return (
    <div className="tray">
      <table>
        <caption className="sr">{caption}</caption>
        <thead>
          <tr>
            <td>
              <span className="sr">Owes, across. Is owed, down.</span>
            </td>
            {DESKS.map((name) => (
              <th key={name} scope="col">
                <span className="sr">Desk </span>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DESKS.map((debtor, d) => (
            <tr key={debtor}>
              <th scope="row">
                <span className="sr">Desk </span>
                {debtor}
              </th>
              {DESKS.map((creditor, c) => {
                if (d === c) return <td key={creditor} className="none" />;
                const said = EXAMPLE.debtor[d]![c]!;
                const amount = said === EXAMPLE.creditor[d]![c] ? said : 0n;
                return (
                  <td key={creditor}>
                    {open ? (
                      <div className="key" data-open data-zero={amount === 0n || undefined}>
                        {plain(amount)}
                      </div>
                    ) : (
                      <div className="key">
                        <span className="sr">Hidden</span>
                      </div>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Rival() {
  return (
    <div className="rival">
      <div>
        <h3>On a public chain, in plain numbers</h3>
        <Keys open caption="In plain numbers, a rival reads every debt. Rows owe, columns are owed." />
        <p>
          Read across: desk C owes desk A {owes("A")} and desk D {owes("D")}. Anyone can read that.
        </p>
      </div>
      <div>
        <h3>On the same chain, with Whittle</h3>
        <Keys open={false} caption="With Whittle, every amount is hidden from a rival." />
        <p>
          A zero looks the same as a debt. A rival still sees which desks took part, when each one acted, whether the round settled, and
          the two totals if the desks agreed to publish them.
        </p>
      </div>
    </div>
  );
}
