#!/usr/bin/env bash
# Preview or apply infra/main.bicep to the Ride Heatmap resource group.
# Used by GitHub Actions (what-if on pull requests, create on main) and by
# deploy.sh. Needs az logged in; RG names the resource group.
#
#   RG=rg-ride-heatmap infra/deploy-infra.sh what-if   # prints the diff
#   RG=rg-ride-heatmap infra/deploy-infra.sh create    # prints outputs as JSON
#
# AUTH0_DOMAIN, AUTH0_CLIENT_ID, AUTH0_AUDIENCE, AUTH0_ROLES_CLAIM and
# MCP_RESOURCE_URL come from the environment. Any left empty keep the value
# already set in Azure, when the caller is allowed to read it (the read-only
# PR identity is not, so its preview may show those settings as changing).
set -euo pipefail
mode="${1:?usage: deploy-infra.sh what-if|create}"
RG="${RG:?set RG to the resource group}"
cd "$(dirname "$0")"

swa=$(az staticwebapp list -g "$RG" --query "[0].name" -o tsv 2>/dev/null || true)
if [[ -n "$swa" ]]; then
  cfg=$(az staticwebapp appsettings list -n "$swa" -g "$RG" --query properties -o json 2>/dev/null || true)
  [[ -n "$cfg" ]] || cfg='{}'
  AUTH0_DOMAIN="${AUTH0_DOMAIN:-$(jq -r '.AUTH0_DOMAIN // ""' <<<"$cfg")}"
  AUTH0_CLIENT_ID="${AUTH0_CLIENT_ID:-$(jq -r '.AUTH0_CLIENT_ID // ""' <<<"$cfg")}"
  AUTH0_AUDIENCE="${AUTH0_AUDIENCE:-$(jq -r '.AUTH0_AUDIENCE // ""' <<<"$cfg")}"
  AUTH0_ROLES_CLAIM="${AUTH0_ROLES_CLAIM:-$(jq -r '.AUTH0_ROLES_CLAIM // ""' <<<"$cfg")}"
fi
mcp=$(az functionapp list -g "$RG" --query "[?contains(name, '-mcp-')].name | [0]" -o tsv 2>/dev/null || true)
if [[ -n "$mcp" && -z "${MCP_RESOURCE_URL:-}" ]]; then
  MCP_RESOURCE_URL=$(az functionapp config appsettings list -n "$mcp" -g "$RG" \
    --query "[?name=='MCP_RESOURCE_URL'].value | [0]" -o tsv 2>/dev/null || true)
fi

params=(
  auth0Domain="${AUTH0_DOMAIN:-}"
  auth0ClientId="${AUTH0_CLIENT_ID:-}"
  auth0Audience="${AUTH0_AUDIENCE:-}"
  auth0RolesClaim="${AUTH0_ROLES_CLAIM:-https://ride-heatmap/roles}"
  mcpResourceUrl="${MCP_RESOURCE_URL:-}"
)

case "$mode" in
  what-if)
    # ProviderNoRbac checks read access only, so a read-only identity can run it.
    az deployment group what-if -g "$RG" -n heatmap -f main.bicep -p "${params[@]}" \
      --validation-level ProviderNoRbac --exclude-change-types Ignore NoChange
    ;;
  create)
    az deployment group create -g "$RG" -n heatmap -f main.bicep -p "${params[@]}" \
      --query properties.outputs -o json
    ;;
  *) echo "unknown mode: $mode" >&2; exit 2 ;;
esac
