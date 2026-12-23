#!/bin/sh
# Rehearse a whole round on a local copy of BSC testnet: real contracts, real Zama encryption,
# no BNB. Zama cannot decrypt on a local copy, so the round ends in refunds, not settlement.
set -eu
cd "$(dirname "$0")/.."
PORT="${PORT:-8597}"
FORK="${BSC_TESTNET_RPC_URL:-https://bsc-testnet-rpc.publicnode.com}"
LOCAL="http://127.0.0.1:$PORT"
# A key only this local copy knows.
KEY=$(cast keccak "quits rehearsal")
FROM=$(cast wallet address "$KEY")

if cast chain-id --rpc-url "$LOCAL" >/dev/null 2>&1; then
  echo "Port $PORT is taken. Set PORT to another one." >&2
  exit 1
fi
anvil --fork-url "$FORK" --chain-id 97 --port "$PORT" --silent &
ANVIL=$!
trap 'kill $ANVIL 2>/dev/null || true' EXIT INT TERM
tries=0
until cast chain-id --rpc-url "$LOCAL" >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -gt 40 ]; then echo "The local copy did not start" >&2; exit 1; fi
  sleep 0.5
done

cast rpc --rpc-url "$LOCAL" anvil_setBalance "$FROM" 0xde0b6b3a7640000 >/dev/null
HOUSE=$(cast compute-address "$FROM" --nonce "$(cast nonce "$FROM" --rpc-url "$LOCAL")" | awk '{print $NF}')
(cd contracts && forge create src/NettingHouse.sol:NettingHouse --rpc-url "$LOCAL" --private-key "$KEY" \
  --broadcast --constructor-args 0xbD875FBC6048461f703691793049Da082CeF9e78 >/dev/null)
[ "$(cast code "$HOUSE" --rpc-url "$LOCAL")" != 0x ] || { echo "Deployment failed" >&2; exit 1; }

cd e2e
REHEARSAL_RPC_URL="$LOCAL" HOUSE_ADDRESS="$HOUSE" DEPLOYER_PRIVATE_KEY="$KEY" node src/round.ts
