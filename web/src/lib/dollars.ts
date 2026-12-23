// Zama's test dollar: a plain one anyone can mint, and the confidential one a round is paid in.
import { parseAbi, type Address } from "viem";
import { chain, CUSDC, HOUSE, USDC } from "./chain.ts";
import { send } from "./wallet.ts";

const abi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
  "function setOperator(address operator, uint48 until)",
  "function isOperator(address holder, address spender) view returns (bool)",
  "function confidentialBalanceOf(address account) view returns (bytes32)",
]);

/**
 * What one top-up gives, and the most the test dollar mints at once. Wrapping shows its amount to everyone, so it has
 * to be the same for every desk: a desk that wrapped just what it owes would be telling the world.
 */
export const TOP_UP = 1_000_000_000_000n;

export const balanceHandle = (who: Address) => chain.readContract({ address: CUSDC, abi, functionName: "confidentialBalanceOf", args: [who] });

/** Mints, approves and wraps one top-up. Skips what an earlier, interrupted try already did. */
export async function topUp(me: Address, say: (now: string) => void) {
  const [plain, allowed] = await Promise.all([
    chain.readContract({ address: USDC, abi, functionName: "balanceOf", args: [me] }),
    chain.readContract({ address: USDC, abi, functionName: "allowance", args: [me, CUSDC] }),
  ]);
  const steps = [
    plain < TOP_UP && { address: USDC, abi, functionName: "mint", args: [me, TOP_UP] },
    allowed < TOP_UP && { address: USDC, abi, functionName: "approve", args: [CUSDC, TOP_UP] },
    { address: CUSDC, abi, functionName: "wrap", args: [me, TOP_UP] },
  ].filter((step) => step !== false);
  for (const [i, step] of steps.entries()) {
    say(`Confirm ${i + 1} of ${steps.length} in your wallet`);
    await send(step);
  }
}

/** Lets the contract collect a payment, until the time to fund runs out. */
export async function allowCollecting(me: Address, until: number) {
  if (await chain.readContract({ address: CUSDC, abi, functionName: "isOperator", args: [me, HOUSE!] })) return;
  await send({ address: CUSDC, abi, functionName: "setOperator", args: [HOUSE!, until] });
}
