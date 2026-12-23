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
echo "All checks passed."
