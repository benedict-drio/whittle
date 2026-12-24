import type { NextConfig } from "next";

// Zama's encryption uses every core only on a page that is isolated from other sites.
// "credentialless" would do for Chrome and Firefox, but Safari only knows "require-corp".
const headers = [
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
];

const config: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers }],
};
export default config;
