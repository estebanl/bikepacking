#!/usr/bin/env bash
# One-time Google sign-in setup for the sign-in service.
#
# First create the OAuth client in Google Cloud (free, no API needs enabling):
#   1. https://console.cloud.google.com/auth/overview : configure the Google
#      Auth Platform for a project (any name, e.g. "Ride Heatmap"), audience
#      External, then *Audience -> Publish app* (the app only asks for
#      openid + email, which need no Google review).
#   2. *Clients -> Create client*, type Web application, Authorized redirect URI:
#        <sign-in URL>/callback      (this script prints it)
#   3. Copy the client ID and secret.
#
# Then:   ./setup-google.sh <client-id>      (asks for the secret, never echoes it)
# It stores the secret in the sign-in Key Vault (google-client-secret), sets the
# GOOGLE_CLIENT_ID repository variable and app setting, and restarts the app.
# Needs az (Owner; gives you Key Vault Secrets Officer on that vault if needed) and gh.
set -euo pipefail
cd "$(dirname "$0")"
RG="${RG:-rg-ride-heatmap}"
out=$(az deployment group show -g "$RG" -n heatmap --query properties.outputs -o json)
o() { jq -er ".$1.value" <<<"$out"; }
AUTH_URL=$(o authUrl); KV=$(o authKeyVaultName); APP=$(o authFunctionAppName)

if [[ $# -lt 1 ]]; then
  echo "Authorized redirect URI for the Google OAuth client:"
  echo "  $AUTH_URL/callback"
  echo "Then run: ./setup-google.sh <client-id>"
  exit 0
fi
CLIENT_ID="$1"
[[ "$CLIENT_ID" == *.apps.googleusercontent.com ]] || { echo "That doesn't look like a Google client ID." >&2; exit 1; }
read -rsp "Google client secret: " SECRET; echo
[[ -n "$SECRET" ]] || { echo "No secret given." >&2; exit 1; }

me=$(az ad signed-in-user show --query id -o tsv)
scope=$(az keyvault show -n "$KV" --query id -o tsv)
if [[ -z $(az role assignment list --assignee "$me" --scope "$scope" --role "Key Vault Secrets Officer" --query "[0].id" -o tsv) ]]; then
  echo "==> giving you Key Vault Secrets Officer on $KV"
  az role assignment create --assignee-object-id "$me" --assignee-principal-type User \
    --role "Key Vault Secrets Officer" --scope "$scope" -o none
  sleep 30
fi
echo "==> secret -> $KV/google-client-secret"
printf '%s' "$SECRET" | az keyvault secret set --vault-name "$KV" -n google-client-secret --file /dev/stdin -o none
unset SECRET

echo "==> GOOGLE_CLIENT_ID (repository variable and app setting)"
gh variable set GOOGLE_CLIENT_ID -b "$CLIENT_ID"
az functionapp config appsettings set -n "$APP" -g "$RG" --settings "GOOGLE_CLIENT_ID=$CLIENT_ID" -o none
az functionapp restart -n "$APP" -g "$RG" -o none
echo "Done. Sign-in: $AUTH_URL  (redirect URI $AUTH_URL/callback)"
