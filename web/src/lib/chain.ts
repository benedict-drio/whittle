// The chain and the contracts on it. Sources for each address are in docs/CONTEXT.md.
import { createPublicClient, getAddress, http, type Address } from "viem";
import { bscTestnet } from "viem/chains";

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://bsc-testnet-rpc.publicnode.com";
export const EXPLORER = "https://testnet.bscscan.com";

/** Our contract. Undefined until it is deployed. */
export const HOUSE: Address | undefined = process.env.NEXT_PUBLIC_HOUSE_ADDRESS ? getAddress(process.env.NEXT_PUBLIC_HOUSE_ADDRESS) : undefined;
/** Zama's FHEVM executor, which judges every encrypted input. */
export const EXECUTOR: Address = "0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08";

export const chain = createPublicClient({ chain: bscTestnet, transport: http(RPC_URL, { batch: true }) });
