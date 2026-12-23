// The scripts and the app each carry a short copy of the contract's interface. This fails when
// either drifts from the contract. Run `forge build` in contracts/ first.
import { readFileSync } from "node:fs";
import { parseAbi, type Abi, type AbiParameter } from "viem";
import { houseAbi } from "./abi.ts";

// Read as text and parsed here, because the app has its own copy of viem.
const source = readFileSync(new URL("../../web/src/lib/house.ts", import.meta.url), "utf8");
const appAbi = parseAbi([...source.matchAll(/^  "(.+)",$/gm)].map(([, line]) => line!) as never) as Abi;

type Param = AbiParameter & { components?: readonly Param[]; indexed?: boolean };
const shape = (p: Param): string => {
  const inner = p.components ? `(${p.components.map((c) => `${shape(c)} ${c.name}`).join(",")})` : "";
  return `${p.type}${inner}${p.indexed ? " indexed" : ""}`;
};
const describe = (item: Abi[number]) => {
  const list = (key: "inputs" | "outputs") => ((item as Record<string, unknown>)[key] as Param[] | undefined ?? []).map(shape).join(",");
  return [
    item.type,
    "name" in item ? item.name : "",
    `(${list("inputs")})`,
    item.type === "function" ? `${item.stateMutability} (${list("outputs")})` : "",
  ].join(" ");
};

const built = JSON.parse(readFileSync(new URL("../../contracts/out/NettingHouse.sol/NettingHouse.json", import.meta.url), "utf8"));
const real = new Set((built.abi as Abi).map(describe));
if (appAbi.length === 0) throw new Error("Found no interface in web/src/lib/house.ts");
const wrong = [...(houseAbi as Abi), ...appAbi].map(describe).filter((item) => !real.has(item));
if (wrong.length > 0) {
  console.error(`Not in the built contract:\n${wrong.join("\n")}`);
  process.exit(1);
}
// The server's route and the start page call the practice table.
const table = JSON.parse(readFileSync(new URL("../../contracts/out/PracticeTable.sol/PracticeTable.json", import.meta.url), "utf8"));
const known = new Set((table.abi as Abi).map(describe));
const route = readFileSync(new URL("../../web/src/app/api/practice/route.ts", import.meta.url), "utf8");
const start = readFileSync(new URL("../../web/src/components/Practice.tsx", import.meta.url), "utf8");
const used = parseAbi([...route.matchAll(/^  "(.+)",$/gm), ...start.matchAll(/parseAbi\(\["(.+?)"\]\)/g)].map(([, line]) => line!) as never) as Abi;
const astray = used.map(describe).filter((item) => !known.has(item));
if (used.length !== 4 || astray.length > 0) {
  console.error(`Practice table: expected 4 items that match, found ${used.length}. Not in the built contract:\n${astray.join("\n")}`);
  process.exit(1);
}
console.log(`${houseAbi.length} interface items in the scripts and ${appAbi.length} in the app match the contract.`);
