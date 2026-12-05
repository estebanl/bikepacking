#!/usr/bin/env bash
# Owner-only setup for GitHub Actions deploys. Run it once, and again whenever
# main.bicep adds or recreates a managed identity that gets roles, or
# infra/roles.json or infra/ci-identity.bicep / ci-access.bicep change.
#   1. applies infra/main.bicep (to learn the apps' managed identity IDs)
#   2. applies infra/ci-identity.bicep to its own resource group ($CI_RG):
#      the deploy and plan identities, and their roles on $RG
#   3. stores their IDs as repository variables
#   4. removes the old deploy identity that used to live in $RG, if any
# Needs: az (logged in, Owner on the subscription), gh, jq.
# Nothing secret is written anywhere: the variables are IDs.
set -euo pipefail
cd "$(dirname "$0")"

export RG="${RG:-rg-ride-heatmap}"
CI_RG="${CI_RG:-$RG-ci}"
LOCATION="${LOCATION:-canadacentral}"
REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"

echo "==> resource groups $RG and $CI_RG ($LOCATION)"
az group create -n "$RG" -l "$LOCATION" -o none
az group create -n "$CI_RG" -l "$LOCATION" -o none

echo "==> infrastructure (main.bicep)"
out=$(GITHUB_REPOSITORY="${GITHUB_REPOSITORY:-$REPO}" infra/deploy-infra.sh create)
params=$(mktemp)
trap 'rm -f "$params"' EXIT
jq --arg repo "$REPO" --arg rg "$RG" '{
  "$schema": "https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#",
  contentVersion: "1.0.0.0",
  parameters: {
    githubRepo: { value: $repo },
    appResourceGroup: { value: $rg },
    roleAssigneePrincipalIds: { value: .roleAssigneePrincipalIds.value }
  }
}' <<<"$out" >"$params"

echo "==> GitHub Actions identities for $REPO in $CI_RG"
ci=$(az deployment group create -g "$CI_RG" -n heatmap-ci -f infra/ci-identity.bicep \
  -p "@$params" --query properties.outputs -o json)
o() { jq -er ".$1.value" <<<"$ci"; }

echo "==> GitHub Actions variables on $REPO (IDs only, no secrets)"
gh variable set AZURE_CLIENT_ID       -R "$REPO" -b "$(o deployClientId)"
gh variable set AZURE_PLAN_CLIENT_ID  -R "$REPO" -b "$(o planClientId)"
gh variable set AZURE_TENANT_ID       -R "$REPO" -b "$(o tenantId)"
gh variable set AZURE_SUBSCRIPTION_ID -R "$REPO" -b "$(o subscriptionId)"
gh variable set AZURE_RESOURCE_GROUP  -R "$REPO" -b "$RG"
# Public URL only; lets the live end-to-end test run on its own (workflow_dispatch, e2e_only).
gh variable set HEATMAP_SITE_URL      -R "$REPO" -b "https://$(jq -er .swaHostname.value <<<"$out")"

# Before CI identities moved to $CI_RG, main.bicep created one in $RG, where
# Contributor could edit its federated credentials. Remove it and its roles.
az identity list -g "$RG" --query "[?starts_with(name, 'id-heatmap-github-')].[name, principalId]" -o tsv |
while read -r name pid; do
  echo "==> removing old CI identity $name from $RG"
  az role assignment delete --assignee "$pid" \
    --resource-group "$RG" -o none
  az identity delete -g "$RG" -n "$name" -o none
done
