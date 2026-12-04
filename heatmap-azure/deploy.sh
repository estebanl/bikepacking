#!/usr/bin/env bash
# First-time setup of the Ride Heatmap on Azure, from a laptop.
#   - bootstrap-ci.sh: resource groups, infra/main.bicep, GitHub Actions
#     identities and repository variables
#   - deploys the worker, MCP connector and site + API once from this machine
#   - optionally invites the first rider (OWNER_EMAIL)
# After this, GitHub Actions deploys infrastructure and code; there is no need
# to run it again. Needs: az (logged in, Owner), func, gh, jq, node/npm.
# Nothing secret is written to disk or to the repo.
set -euo pipefail
cd "$(dirname "$0")"

export RG="${RG:-rg-ride-heatmap}"
REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"

# Infrastructure, CI identities and repository variables. Existing AUTH0_* and
# MCP_RESOURCE_URL settings are kept if not set in env.
REPO="$REPO" ./bootstrap-ci.sh
out=$(az deployment group show -g "$RG" -n heatmap --query properties.outputs -o json)
o() { jq -r ".$1.value" <<<"$out"; }
SWA=$(o swaName); HOST=$(o swaHostname); FUNC=$(o functionAppName); ST=$(o storageName); MCP_FUNC=$(o mcpFunctionAppName)

echo "==> worker -> $FUNC"
(cd worker && func azure functionapp publish "$FUNC" --python)

echo "==> MCP connector -> $MCP_FUNC"
(cd mcp && func azure functionapp publish "$MCP_FUNC" --python)

echo "==> ask the worker to publish the Key Vault wrap key"
az storage message put --account-name "$ST" --auth-mode key --queue-name jobs \
  --content "$(printf '{"op":"publish-key"}' | base64)" -o none

echo "==> site + API -> $SWA"
(cd api && npm ci --omit=dev --no-audit --no-fund --loglevel=error)
TOKEN=$(az staticwebapp secrets list -n "$SWA" -g "$RG" --query properties.apiKey -o tsv)
npx -y @azure/static-web-apps-cli@2 deploy ./web --api-location ./api \
  --api-language node --api-version 22 --env production --deployment-token "$TOKEN" >/dev/null
unset TOKEN

if [[ -n "${OWNER_EMAIL:-}" ]]; then
  echo "==> inviting $OWNER_EMAIL as rider"
  ./invite.sh "$OWNER_EMAIL"
fi

echo
echo "Done: https://$HOST"
echo "MCP connector URL: $(o mcpUrl)   (see README, MCP connector)"
