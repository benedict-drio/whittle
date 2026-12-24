import { agreedDebts, DESKS, dollars, EXAMPLE, net } from "../lib/round.ts";

const debts = EXAMPLE.debtor.flatMap((row, d) => row.map((says, c) => ({ d, c, says, hears: EXAMPLE.creditor[d]![c]! }))).filter(({ says }) => says > 0n);

const agreed = agreedDebts(EXAMPLE).length;
const { owed, moved } = net(EXAMPLE);

/** The example round's debts, laid out in the open. Only an example can do that. */
export function ExampleDebts() {
  return (
    <section className="ledger" aria-labelledby="ledger">
      <h2 id="ledger">What the five desks owe</h2>
      <div className="sheet">
        <table aria-labelledby="ledger">
          <tbody>
            {debts.map(({ d, c, says, hears }) => (
              <tr key={`${d}${c}`}>
                <th scope="row">
                  Desk {DESKS[d]} owes desk {DESKS[c]}
                </th>
                <td>
                  {dollars(says)}
                  {says !== hears && <small>Desk {DESKS[c]} says {dollars(hears)}: left out</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        The {agreed} debts that both sides agree on add up to {dollars(owed)}. Only {dollars(moved)} has to move.
      </p>
      <p className="fine">You can see these because it is an example. Once a round starts, each desk sees only the debts it is part of.</p>
    </section>
  );
}
