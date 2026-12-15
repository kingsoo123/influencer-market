#!/usr/bin/env bash
# Simulates a bank transfer into a creator's Flutterwave virtual account.
# Requires: backend running, creator VA provisioned, FLUTTERWAVE_WEBHOOK_HASH in .env

API_URL="${API_URL:-http://localhost:3001}"
WEBHOOK_HASH="${FLUTTERWAVE_WEBHOOK_HASH:Fa65uyXkNQuDnatfJOeIW3Mhn42vNZcRWfQARDJZEr1PokJW7N}"

# Creator VA tx_ref — from creator earnings API or creator_virtual_accounts.txRef
# Example: IHabc123... (starts with IH + creator id fragment)
CREATOR_TX_REF="IHf32377dc5a0a461d95744835"

# Amount in NGN (should match campaign payment instructions if linking to a campaign)
AMOUNT="50000"

# Unique per test — change every run
FLW_TX_ID="$(date +%s)$RANDOM"

# Optional: include campaign payment reference in narrative to auto-link payment
# Format: IH{campaignId8}{interestId8} — shown on brand campaign "Pay creators" page
PAYMENT_REFERENCE="IH8D24B23A0495F256"

curl -sS -X POST "${API_URL}/webhooks/flutterwave" \
  -H "Content-Type: application/json" \
  -H "verif-hash: ${WEBHOOK_HASH}" \
  -d "$(cat <<EOF
{
  "event": "charge.completed",
  "data": {
    "id": "${FLW_TX_ID}",
    "tx_ref": "${CREATOR_TX_REF}",
    "amount": ${AMOUNT},
    "currency": "NGN",
    "payment_type": "bank_transfer",
    "status": "successful",
    "flw_ref": "FLW-MOCK-${FLW_TX_ID}",
    "meta": {
      "originatorname": "Acme Brands Ltd",
      "bankname": "GTBank",
      "originatoraccountnumber": "0123456789",
      "narration": "Campaign payment ${PAYMENT_REFERENCE}"
    }
  }
}
EOF
)" | jq .