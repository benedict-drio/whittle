// Everything that depends on which chain this is. Sources for each address are in docs/CONTEXT.md.
import { createPublicClient, getAddress, http, type Address } from "viem";
import { bscTestnet } from "viem/chains";

export const network = bscTestnet;
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://bsc-testnet-rpc.publicnode.com";
export const EXPLORER = "https://testnet.bscscan.com";

/** Our contract. Undefined until it is deployed. */
export const HOUSE: Address | undefined = process.env.NEXT_PUBLIC_HOUSE_ADDRESS ? getAddress(process.env.NEXT_PUBLIC_HOUSE_ADDRESS) : undefined;
/** Starts practice rounds for visitors with no wallet. Undefined until it is deployed. */
export const PRACTICE: Address | undefined = process.env.NEXT_PUBLIC_PRACTICE_ADDRESS ? getAddress(process.env.NEXT_PUBLIC_PRACTICE_ADDRESS) : undefined;
/** Zama's test dollar, plain and confidential. */
export const USDC: Address = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
export const CUSDC: Address = "0xbD875FBC6048461f703691793049Da082CeF9e78";
/** Zama's FHEVM executor, which judges every encrypted input. */
export const EXECUTOR: Address = "0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08";
/** Runs several calls in one transaction. */
export const MULTICALL: Address = network.contracts.multicall3.address;

export const chain = createPublicClient({ chain: network, transport: http(RPC_URL, { batch: true }) });

/** Zama's settings for this chain. Loaded on demand: they come with a large library. */
export async function zamaNetwork() {
  const [{ web }, { bscTestnet: preset }] = await Promise.all([import("@zama-fhe/sdk/web"), import("@zama-fhe/sdk/chains")]);
  return {
    chains: [{ ...preset, network: RPC_URL }] as const,
    // The worker is a large file. Its ten-second default is too short for a slow connection.
    relayers: { [preset.id]: web({ timeout: 180_000, offloadTimeouts: { spawn: 120_000 } }) },
  };
}
