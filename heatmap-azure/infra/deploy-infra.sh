#!/usr/bin/env bash
# Preview or apply infra/main.bicep to the Ride Heatmap resource group.
# Used by GitHub Actions (what-if on pull requests, create on main) and by
# deploy.sh. Needs az logged in; RG names the resource group.
#
#   RG=rg-ride-heatmap infra/deploy-infra.sh what-if   # prints the diff
#   RG=rg-ride-heatmap infra/deploy-infra.sh create    # prints outputs as JSON
#
# GOOGLE_CLIENT_ID and MCP_RESOURCE_URL come from the environment; left empty,
# they keep the value already set in Azure (create fails if it can't read them;
# the read-only PR identity can't, so its preview may show them as changing).
# SITE_EXTRA_ORIGINS (comma-separated) and GITHUB_REPOSITORY (owner/repo,
# turns on the live end-to-end test client) come from the environment only.
# what-if output has Application Insights keys redacted (public CI logs).
set -euo pipefail
mode="${1:?usage: deploy-infra.sh what-if|create}"
RG="${RG:?set RG to the resource group}"
cd "$(dirname "$0")"

# Reading current settings must succeed when applying, or a transient az error
# would deploy empty values over live ones. The read-only PR identity can't
# read app settings at all, so a preview carries on without them.
try() { if [[ "$mode" == what-if ]]; then "$@" 2>/dev/null || true; else "$@"; fi; }

auth=$(az functionapp list -g "$RG" --query "[?contains(name, '-auth-')].name | [0]" -o tsv)
if [[ -n "$auth" && -z "${GOOGLE_CLIENT_ID:-}" ]]; then
  GOOGLE_CLIENT_ID=$(try az functionapp config appsettings list -n "$auth" -g "$RG" \
    --query "[?name=='GOOGLE_CLIENT_ID'].value | [0]" -o tsv)
fi
mcp=$(az functionapp list -g "$RG" --query "[?contains(name, '-mcp-')].name | [0]" -o tsv)
if [[ -n "$mcp" && -z "${MCP_RESOURCE_URL:-}" ]]; then
  MCP_RESOURCE_URL=$(try az functionapp config appsettings list -n "$mcp" -g "$RG" \
    --query "[?name=='MCP_RESOURCE_URL'].value | [0]" -o tsv)
fi

params=(
  googleClientId="${GOOGLE_CLIENT_ID:-}"
  siteExtraOrigins="${SITE_EXTRA_ORIGINS:-https://heatmap.estebanlopez.ca}"
  githubRepository="${GITHUB_REPOSITORY:-}"
  mcpResourceUrl="${MCP_RESOURCE_URL:-}"
)

case "$mode" in
  what-if)
    # ProviderNoRbac checks read access only, so a read-only identity can run it.
    az deployment group what-if -g "$RG" -n heatmap -f main.bicep -p "${params[@]}" \
      --validation-level ProviderNoRbac --exclude-change-types Ignore NoChange \
      | sed -E 's/(InstrumentationKey|ApplicationId|sig)=[^;&"'"'"' ]*/\1=***/g; s/(x-functions-key["'"'"' :]*)[^"'"'"' ]+/\1***/g'
    ;;
  create)
    az deployment group create -g "$RG" -n heatmap -f main.bicep -p "${params[@]}" \
      --query properties.outputs -o json
    ;;
  *) echo "unknown mode: $mode" >&2; exit 2 ;;
esac
