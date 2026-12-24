#!/bin/sh
# Every check this repo has to pass. Run it from a clean clone: ./scripts/ci.sh
set -eu
cd "$(dirname "$0")/../contracts"
pnpm install --frozen-lockfile
forge fmt --check
forge lint --deny warnings src
forge build --sizes src
forge test
cd ../e2e
pnpm install --frozen-lockfile
pnpm check
cd ..
node scripts/saved-rounds.ts --check
cd web
pnpm install --frozen-lockfile
pnpm check
pnpm build
node check-links.ts
echo "All checks passed."
