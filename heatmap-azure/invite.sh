#!/usr/bin/env bash
# Manage who may sign in: the `riders` table of the sign-in service. A rider
# signs in with the Google account of that (verified) email address; the first
# sign-in binds the invitation to that Google account.
#
#   ./invite.sh person@example.com          invite (new, empty rider id)
#   ./invite.sh person@example.com <uid>    invite with an existing rider id (keeps their data)
#   ./invite.sh --import                    invite every existing heatmap profile under its current id
#   ./invite.sh --list                      list invited riders
#   ./invite.sh --remove person@example.com remove (their tokens stop working within an hour)
#
# Needs az logged in with rights to assign roles on the resource group (Owner):
# the first run gives you "Storage Table Data Contributor" on the sign-in
# storage account, since that account allows no shared keys.
set -euo pipefail

RG="${RG:-rg-ride-heatmap}"
AUTH_ST=$(az storage account list -g "$RG" --query "[?contains(name, 'auth')].name | [0]" -o tsv)
[[ -n "$AUTH_ST" ]] || { echo "No sign-in storage account in $RG (deploy main.bicep first)." >&2; exit 1; }
T=(--account-name "$AUTH_ST" --auth-mode login --table-name riders)

ensure_access() {
  local me scope
  me=$(az ad signed-in-user show --query id -o tsv)
  scope=$(az storage account show -n "$AUTH_ST" -g "$RG" --query id -o tsv)
  if [[ -z $(az role assignment list --assignee "$me" --scope "$scope" \
      --role "Storage Table Data Contributor" --query "[0].id" -o tsv) ]]; then
    echo "==> giving you Storage Table Data Contributor on $AUTH_ST (takes a minute to apply)"
    az role assignment create --assignee-object-id "$me" --assignee-principal-type User \
      --role "Storage Table Data Contributor" --scope "$scope" -o none
    for _ in $(seq 1 20); do
      az storage entity query "${T[@]}" --num-results 1 -o none 2>/dev/null && return
      sleep 10
    done
  fi
}

valid_email() { [[ "$1" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]]; }

add() {
  local email uid
  email=$(tr '[:upper:]' '[:lower:]' <<<"$1")
  uid="${2:-$(openssl rand -hex 16)}"
  valid_email "$email" || { echo "Not an email address: $1" >&2; return 1; }
  [[ "$uid" =~ ^[0-9a-f]{32}$ ]] || { echo "A rider id is 32 lower-case hex characters: $uid" >&2; return 1; }
  if az storage entity show "${T[@]}" --partition-key rider --row-key "$email" -o none 2>/dev/null; then
    echo "  [skip] $email is already invited"
    return 0
  fi
  az storage entity insert "${T[@]}" --entity PartitionKey=rider "RowKey=$email" "uid=$uid" -o none
  echo "  [ok] $email -> $uid"
}

ensure_access
case "${1:-}" in
  --list)
    az storage entity query "${T[@]}" --filter "PartitionKey eq 'rider'" \
      --query "items[].{email:RowKey, uid:uid, boundToGoogle:googleSub != null}" -o table
    ;;
  --remove)
    email=$(tr '[:upper:]' '[:lower:]' <<<"${2:?usage: invite.sh --remove email}")
    az storage entity delete "${T[@]}" --partition-key rider --row-key "$email" -o none
    echo "Removed $email. Their data stays; invite them again with the same id to restore access."
    ;;
  --import)
    # Existing riders keep their storage id, so tracks, heatmaps and Garmin keys stay where they are.
    ST=$(az storage account list -g "$RG" --query "[?!contains(name, 'auth') && !contains(name, 'mcp')].name | [0]" -o tsv)
    CONN=$(az storage account show-connection-string -n "$ST" -g "$RG" --query connectionString -o tsv)
    az storage entity query --connection-string "$CONN" --table-name profiles --filter "PartitionKey eq 'user'" \
      --query "items[].[RowKey, displayName]" -o tsv |
    while IFS=$'\t' read -r uid name; do
      [[ "$uid" == 00000000000000000000000000000e2e ]] && continue   # the live test's rider
      if valid_email "$name"; then
        add "$name" "$uid" || true
      else
        echo "  [manual] profile $uid has no email ('$name'): ./invite.sh <their gmail> $uid"
      fi
    done
    echo "Check each address is the one they use with Google; fix with --remove and ./invite.sh <email> <uid>."
    ;;
  ""|-*)
    sed -n '2,13p' "$0"; exit 2 ;;
  *)
    add "$1" "${2:-}"
    echo "They can now sign in at the heatmap site, or connect the MCP connector, with Google."
    ;;
esac
