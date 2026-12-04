#!/usr/bin/env bash
# One-time setup that has to run with Owner rights: creates the resource group
# and the GitHub Actions identities (infra/ci-identity.bicep), then stores
# their IDs as repository variables. After this, CI deploys infra/main.bicep
# and the code. Re-run only when infra/ci-identity.bicep or infra/roles.json
# changes. Needs: az (logged in, Owner on the subscription or resource group), gh.
# Nothing secret is written anywhere: the variables are IDs.
set -euo pipefail
cd "$(dirname "$0")"

RG="${RG:-rg-ride-heatmap}"
LOCATION="${LOCATION:-canadacentral}"
REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"

echo "==> resource group $RG ($LOCATION)"
az group create -n "$RG" -l "$LOCATION" -o none

echo "==> GitHub Actions identities for $REPO"
out=$(az deployment group create -g "$RG" -n heatmap-ci -f infra/ci-identity.bicep \
  -p githubRepo="$REPO" --query properties.outputs -o json)
o() { jq -r ".$1.value" <<<"$out"; }

echo "==> GitHub Actions variables on $REPO (IDs only, no secrets)"
gh variable set AZURE_CLIENT_ID       -R "$REPO" -b "$(o deployClientId)"
gh variable set AZURE_PLAN_CLIENT_ID  -R "$REPO" -b "$(o planClientId)"
gh variable set AZURE_TENANT_ID       -R "$REPO" -b "$(o tenantId)"
gh variable set AZURE_SUBSCRIPTION_ID -R "$REPO" -b "$(o subscriptionId)"
gh variable set AZURE_RESOURCE_GROUP  -R "$REPO" -b "$RG"
