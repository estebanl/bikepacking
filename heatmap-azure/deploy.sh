#!/usr/bin/env bash
# First-time setup of the Ride Heatmap on Azure, from a laptop.
#   - bootstrap-ci.sh: resource groups, infra/main.bicep, GitHub Actions
#     identities and repository variables
#   - deploys the worker, MCP connector, sign-in service and site + API once
#     from this machine
#   - optionally invites the first rider (OWNER_EMAIL)
# Google sign-in itself is set up afterwards with setup-google.sh.
# After this, GitHub Actions deploys infrastructure and code; there is no need
# to run it again. Needs: az (logged in, Owner), func, gh, jq, node/npm.
# Nothing secret is written to disk or to the repo.
set -euo pipefail
cd "$(dirname "$0")"

export RG="${RG:-rg-ride-heatmap}"
REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"

# Infrastructure, CI identities and repository variables. Existing
# GOOGLE_CLIENT_ID and MCP_RESOURCE_URL settings are kept if not set in env.
REPO="$REPO" ./bootstrap-ci.sh
out=$(az deployment group show -g "$RG" -n heatmap --query properties.outputs -o json)
o() { jq -r ".$1.value" <<<"$out"; }
SWA=$(o swaName); HOST=$(o swaHostname); FUNC=$(o functionAppName); ST=$(o storageName); MCP_FUNC=$(o mcpFunctionAppName)
AUTH_FUNC=$(o authFunctionAppName); AUTH_URL=$(o authUrl)

echo "==> worker -> $FUNC"
(cd worker && func azure functionapp publish "$FUNC" --python)

echo "==> MCP connector -> $MCP_FUNC"
(cd mcp && func azure functionapp publish "$MCP_FUNC" --python)

echo "==> sign-in service -> $AUTH_FUNC"
(cd auth && func azure functionapp publish "$AUTH_FUNC" --python)

echo "==> ask the worker to publish the Key Vault wrap key"
az storage message put --account-name "$ST" --auth-mode key --queue-name jobs \
  --content "$(printf '{"op":"publish-key"}' | base64)" -o none
WAKE_LOGIC=$(o wakeLogicAppName)
WAKE_URL=$(az rest --method post \
  --url "https://management.azure.com/subscriptions/$(o subscriptionId)/resourceGroups/$RG/providers/Microsoft.Logic/workflows/$WAKE_LOGIC/triggers/manual/listCallbackUrl?api-version=2019-05-01" \
  --query value -o tsv)
curl -fsS -X POST "$WAKE_URL" >/dev/null
unset WAKE_URL

echo "==> site + API -> $SWA"
(cd api && npm ci --omit=dev --no-audit --no-fund --loglevel=error)
TOKEN=$(az staticwebapp secrets list -n "$SWA" -g "$RG" --query properties.apiKey -o tsv)
site=$(mktemp -d); trap 'rm -rf "$site"' EXIT
cp -R web/. "$site"/
sed -i.bak "s#__AUTH_ORIGIN__#${AUTH_URL}#" "$site/staticwebapp.config.json" && rm -f "$site/staticwebapp.config.json.bak"
npx -y @azure/static-web-apps-cli@2 deploy "$site" --api-location ./api \
  --api-language node --api-version 22 --env production --deployment-token "$TOKEN" >/dev/null
unset TOKEN

if [[ -n "${OWNER_EMAIL:-}" ]]; then
  echo "==> inviting $OWNER_EMAIL as rider"
  ./invite.sh "$OWNER_EMAIL"
fi

echo
echo "Done: https://$HOST"
echo "MCP connector URL: $(o mcpUrl)   (see README, MCP connector)"
echo "Next: Google sign-in, ./setup-google.sh (prints the redirect URI to register)"
