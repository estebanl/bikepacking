#!/usr/bin/env bash
# One-time Auth0 setup for the MCP connector (see README, "MCP connector").
# Lets Claude, ChatGPT and Gemini register themselves as OAuth clients and get
# access tokens for the MCP URL. Re-runnable. Uses the Auth0 CLI
# (https://auth0.github.io/auth0-cli/), logged in with `auth0 login`.
#
#   ./setup-auth0-mcp.sh https://<mcp-function-app-host>/mcp [connection-name]
#
# It:
#   1. creates an API whose identifier is the MCP URL (RS256, offline access, scope rides:read)
#   2. grants third-party (self-registered) apps user-delegated access to that API
#   3. tenant: resource_parameter_profile=compatibility and DCR, with CIMD off.
#      ChatGPT's CIMD document asks for private_key_jwt, which Auth0 allows only on
#      Enterprise plans; with CIMD advertised, its sign-in fails with "Unknown
#      client". ENABLE_CIMD=1 turns it on for tenants that have it.
#      ENABLE_DCR=0 skips DCR: then apps can't register themselves unless CIMD is
#      on, and Gemini needs a pre-registered client id/secret (its "Advanced" options).
#   4. promotes the riders' login connection to domain level (third-party apps need it)
# Sign-ups stay as they are: keep "Disable Sign Ups" on so only invited riders get in.
set -euo pipefail

MCP_URL="${1:?usage: setup-auth0-mcp.sh https://<mcp-function-app-host>/mcp [connection-name]}"
MCP_URL="${MCP_URL%/}"
CONNECTION="${2:-Username-Password-Authentication}"
command -v auth0 >/dev/null || { echo "Install the Auth0 CLI first: https://auth0.github.io/auth0-cli/" >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required." >&2; exit 1; }

# 1. API for the connector
if ! auth0 apis list --json < /dev/null | jq -e --arg a "$MCP_URL" '.[] | select(.identifier == $a)' >/dev/null; then
  echo "==> Creating API $MCP_URL"
  auth0 apis create --data "$(jq -cn --arg id "$MCP_URL" '{name:"Bikepacking rides (MCP)", identifier:$id,
    signing_alg:"RS256", allow_offline_access:true, token_lifetime:86400,
    scopes:[{value:"rides:read", description:"Read your rides and routes"}]}')" --json < /dev/null >/dev/null
else
  echo "==> API already exists ($MCP_URL)"
fi

# 2. Default permissions for third-party applications (user-delegated)
if ! auth0 api get client-grants --query "audience=$MCP_URL" < /dev/null 2>/dev/null \
     | jq -e '.[]? | select(.default_for == "third_party_clients")' >/dev/null; then
  echo "==> Granting third-party apps user-delegated access"
  auth0 api post client-grants --data "$(jq -cn --arg a "$MCP_URL" \
    '{default_for:"third_party_clients", audience:$a, scope:["rides:read"], subject_type:"user"}')" < /dev/null >/dev/null
else
  echo "==> Third-party grant already exists"
fi

# 3. Tenant settings
if [[ "${ENABLE_CIMD:-0}" == "1" ]]; then
  echo "==> Tenant: resource parameter profile, CIMD"
  auth0 api patch tenants/settings --data '{"resource_parameter_profile":"compatibility",
    "client_id_metadata_document_supported":true,
    "client_id_metadata_document_dynamic_registration_supported":true}' < /dev/null >/dev/null
else
  echo "==> Tenant: resource parameter profile (CIMD off; ENABLE_CIMD=1 to turn it on)"
  # Two calls, in this order: Auth0 rejects turning off client_id_metadata_document_supported
  # while dynamic CIMD registration is still on, so that must go first.
  auth0 api patch tenants/settings --data '{"resource_parameter_profile":"compatibility",
    "client_id_metadata_document_dynamic_registration_supported":false}' < /dev/null >/dev/null
  auth0 api patch tenants/settings --data '{"client_id_metadata_document_supported":false}' < /dev/null >/dev/null
fi
if [[ "${ENABLE_DCR:-1}" == "1" ]]; then
  echo "==> Tenant: Dynamic Client Registration (open /oidc/register endpoint; see README)"
  auth0 api patch tenants/settings --data '{"flags":{"enable_dynamic_client_registration":true}}' < /dev/null >/dev/null
fi

# 4. Domain-level connection
CONN_ID=$(auth0 api get connections --query "name=$CONNECTION" < /dev/null | jq -r '.[0].id // empty')
if [[ -n "$CONN_ID" ]]; then
  echo "==> Promoting connection $CONNECTION to domain level"
  auth0 api patch "connections/$CONN_ID" --data '{"is_domain_connection":true}' < /dev/null >/dev/null
else
  echo "!! Connection '$CONNECTION' not found; promote the riders' connection in the Dashboard." >&2
fi

DISABLED=$(auth0 api get connections --query "name=$CONNECTION" < /dev/null | jq -r '.[0].options.disable_signup // false')
[[ "$DISABLED" == "true" ]] || echo "!! Sign-ups are enabled on $CONNECTION. Disable them so only invited riders can log in." >&2

echo
echo "Done. Add $MCP_URL as a custom connector in Claude, ChatGPT or Gemini (README, MCP connector)."
