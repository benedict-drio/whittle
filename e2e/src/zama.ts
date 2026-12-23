// Shared setup: the live chain, the addresses on it, and a Zama SDK for one account.
import { ZamaSDK, MemoryStorage } from "@zama-fhe/sdk";
import { bscTestnet as zamaBscTestnet, type FheChain } from "@zama-fhe/sdk/chains";
import { node } from "@zama-fhe/sdk/node";
import { createConfig } from "@zama-fhe/sdk/viem";
import { createPublicClient, createWalletClient, http, type Address, type PrivateKeyAccount } from "viem";
import { bscTestnet } from "viem/chains";

export const RPC_URL = process.env.BSC_TESTNET_RPC_URL || "https://bsc-testnet-rpc.publicnode.com";

/** Zama's test dollar on BSC testnet, plain and confidential. */
export const USDC: Address = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
export const CUSDC: Address = "0xbD875FBC6048461f703691793049Da082CeF9e78";

export const ACL: Address = "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36";

export const publicClient = createPublicClient({ chain: bscTestnet, transport: http(RPC_URL) });

/** One SDK per account: each keeps its own decryption keys. */
export function zamaFor(account: PrivateKeyAccount) {
  const chain = { ...zamaBscTestnet, network: RPC_URL } as const satisfies FheChain;
  const walletClient = createWalletClient({ account, chain: bscTestnet, transport: http(RPC_URL) });
  const sdk = new ZamaSDK(
    createConfig({
      chains: [chain],
      publicClient,
      walletClient,
      storage: new MemoryStorage(),
      relayers: { [chain.id]: node({ timeout: 180_000 }) },
      telemetry: false,
    }),
  );
  return { sdk, walletClient };
}
