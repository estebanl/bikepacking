# Ride Heatmap on Azure

Each invited rider signs in, adds their own Garmin Connect **Personal API**
key, and gets a heatmap of this year's rides: every road drawn once as a
continuous line, colored by how many rides covered it. Maps rebuild every
morning, or on demand.

Built to cost close to nothing for a handful of users, with no secrets in
this (public) repository.

```
Browser ──Auth0 SPA SDK (PKCE + refresh tokens)──> Static Web App (Free)
  web/  page                                       GET /api/config (public IDs)
  api/  managed functions (Node 22)                /api/* verifies Auth0 JWT + role "rider"
     │ PUT /api/key: key encrypted with a Key Vault RSA public key, then queued
     │ GET /api/heatmap: the rider's own blob
     ▼
Storage (private): queue jobs · table profiles · blobs tracks/, heatmaps/, config/
     ▲
Function App (Flex Consumption, Python 3.12, managed identity)   worker/
  queue "jobs": set-key · delete-key · refresh · purge-user
  timer 11:00 UTC daily: rebuild every rider with a key
Key Vault (RBAC): secret garmin-<uid> per rider + RSA key garmin-wrap
```

## Security model

- **Sign-in:** Auth0 Universal Login via `@auth0/auth0-spa-js` (Authorization
  Code + PKCE). Anyone who signs in still needs the `rider` role in their
  Auth0 access token; the API verifies the JWT signature against Auth0's JWKS
  endpoint and requires the `rider` role on every `/api/*` call (except
  `GET /api/config`, which returns the non-secret `domain`, `clientId`, and
  `audience`).
- **Rider identity:** an opaque id (`sha256("auth0:" + sub)`, 32 hex chars).
  The raw provider `sub` is never stored; the display name sits in the profile
  row only.
- **Garmin keys:** the API never stores them. It encrypts each submitted key
  with a one-time AES-256-GCM key, wraps that with the public half of the
  Key Vault RSA key (RSA-OAEP-2048), and queues it. The worker has Key Vault
  unwrap the AES key, decrypts the Garmin key, validates it with Garmin, and
  saves it as a Key Vault secret. Keys are never returned to the browser.
  "Remove Garmin key" deletes the secret; "Delete my data" also removes the
  rider's tracks, heatmap and profile.
- **Deleting data:** "Delete my data" marks the profile before the purge is
  queued. A sync still running for that rider (possibly on another worker
  instance) checks the mark around every write, stops, and removes what it
  just wrote, so nothing reappears after the purge. Queued jobs carry the
  profile's generation id, so one delayed until after the rider starts over
  is dropped.
- **The one stored secret:** the Static Web Apps Free managed API can't use
  a managed identity, so its app settings hold a storage connection string.
  It lives in Azure (not in git), and it cannot decrypt Garmin keys.
- **Worker:** uses its managed identity for storage and Key Vault. There are
  no keys in its settings.
- **CI:** GitHub Actions logs in with OIDC, so there are no Azure secrets in
  GitHub. Pushes to `main` use a deploy identity with Contributor on the app
  resource group plus Role Based Access Control Administrator, limited by a
  condition to assigning the data roles in `infra/roles.json`, and only to
  the worker's and MCP connector's own managed identities. It can't grant
  any role to itself, to another identity, or any admin role. Pull requests
  use a separate read-only identity that can only run a what-if preview,
  whose output has Application Insights keys redacted because the logs are
  public. Both identities live in their own resource group
  (`rg-ride-heatmap-ci`) where CI has no rights, so CI can't add a federated
  credential to them; an Owner applies `infra/ci-identity.bicep` by hand. The
  Static Web Apps deployment token is fetched and masked at run time.
  Repository variables hold only IDs.
- **Headers:** a strict Content-Security-Policy (no inline scripts), with
  Leaflet and `@auth0/auth0-spa-js` loaded with Subresource Integrity (SRI) hashes.

## Cost (a few riders)

| Resource | Tier | Expected |
|---|---|---|
| Static Web App | Free | $0 |
| Function App | Flex Consumption (on-demand) | $0, inside the monthly free grant |
| Storage | Standard LRS | cents (a few MB, low transactions) |
| Key Vault | Standard, RSA 2048 software key | cents ($0.03 / 10k operations) |
| Log Analytics / App Insights | pay-as-you-go, 0.1 GB/day cap | $0, inside the 5 GB free tier |
| Auth0 | Free | $0 (up to 25,000 MAU) |

## Auth0 setup (one-time)

You can run `./setup-auth0.sh https://<your-swa-hostname>` (requires `auth0 login` with the [Auth0 CLI](https://auth0.github.io/auth0-cli/)), or configure it manually in the Auth0 Dashboard:

1. **Create an API** in Auth0 Dashboard → *Applications → APIs* (e.g. identifier `https://ride-heatmap-api`, signing algorithm `RS256`).
2. **Create a Single Page Application** in *Applications → Applications*:
   - Allowed Callback URLs, Allowed Logout URLs, Allowed Web Origins: `https://<your-swa-hostname>` (and `http://localhost:4280` if testing locally).
   - Enable **Refresh Token Rotation** (required when third-party cookies are blocked).
3. **Create the `rider` role** in *User Management → Roles* (`rider`).
4. **Add a Post-Login Action** (*Actions → Triggers → post-login*) to include roles in the access token:
   ```js
   exports.onExecutePostLogin = async (event, api) => {
     const roles = event.authorization ? event.authorization.roles : [];
     api.accessToken.setCustomClaim('https://ride-heatmap/roles', roles);
     if (event.user.email) {
       api.accessToken.setCustomClaim('email', event.user.email);
     }
   };
   ```
5. *(Recommended)* Disable public sign-ups on your Database connection (*Authentication → Database → Settings → Disable Sign Ups*) so only invited users can log in.

## Deploy

Infrastructure (`infra/main.bicep`) and code are deployed by
`.github/workflows/heatmap-azure.yml`:

- **Pull request:** tests, plus a Bicep what-if of `main.bicep` against the
  live resource group in the job summary (*Actions → run → Summary*).
- **Push to `main`:** tests, then `main.bicep`, then the worker, MCP connector
  and site + API.

The only part CI can't do is create its own identities and their roles, so an
Owner runs that once.

### First time

From a machine with `az` (Owner on the subscription), `func`, `gh`, `jq` and
Node, this creates everything and deploys once from the laptop:

```bash
cd heatmap-azure
AUTH0_DOMAIN=dev-xxxx.us.auth0.com \
AUTH0_CLIENT_ID=<spa-client-id> \
AUTH0_AUDIENCE=https://ride-heatmap-api \
./deploy.sh
```

`deploy.sh` runs `bootstrap-ci.sh`, which creates both resource groups,
applies `main.bicep`, creates the two GitHub identities in
`rg-ride-heatmap-ci` (`infra/ci-identity.bicep`) with their roles on the app
group (`infra/ci-access.bicep`), and sets the `AZURE_*` repository variables.
`deploy.sh` then publishes the code.

Add `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID` and `AUTH0_AUDIENCE` as repository
secrets so the what-if preview compares against the real values. CI keeps
whatever is already set in Azure when they are missing, and fails rather than
deploying empty values if it can't read them. For a custom MCP domain, set
the repository variable `MCP_RESOURCE_URL`.

### Already deployed with the old `deploy.sh`

Run the bootstrap once as an Owner, from this branch, before merging:

```bash
cd heatmap-azure && ./bootstrap-ci.sh
```

It applies `main.bicep` (creating the MCP connector app if it isn't there
yet), creates the new CI identities in `rg-ride-heatmap-ci`, points
`AZURE_CLIENT_ID` at the new deploy identity, sets `AZURE_PLAN_CLIENT_ID`,
and deletes the old `id-heatmap-github-*` identity and its Contributor role
from `rg-ride-heatmap`. The old `HEATMAP_FUNCTION_APP`, `HEATMAP_SWA_NAME`
and `MCP_FUNCTION_APP` variables are no longer read (CI takes the names from
the Bicep outputs) and can be deleted.

### When to run things by hand

Re-run `bootstrap-ci.sh` as an Owner, before merging, when a change:

- assigns a role not yet in `infra/roles.json` (add its ID there),
- adds or recreates a managed identity that gets roles (a new Function App),
  since CI may only assign roles to the identities it was bootstrapped with,
- or edits `infra/ci-identity.bicep` / `infra/ci-access.bicep`.

Otherwise CI is refused the role assignment and the deploy fails at that
step. Preview locally with `RG=rg-ride-heatmap infra/deploy-infra.sh what-if`.

Invite a rider (creates the Auth0 user if needed, assigns `rider`, and prints a one-time setup link):

```bash
AUTH0_MGMT_TOKEN=<mgmt-api-token> ./invite.sh friend@example.com
# or using an Auth0 Machine-to-Machine app:
AUTH0_M2M_CLIENT_ID=... AUTH0_M2M_CLIENT_SECRET=... ./invite.sh friend@example.com
```

### Migrating existing Entra riders

If you have existing riders from the previous Microsoft Entra setup, list their old `uid`s and copy each rider's profile, tracks, heatmaps, and Key Vault secret to their Auth0 `sub` (from Auth0 Dashboard → *User Management → Users*):

```bash
./migrate-uid.sh --list
./migrate-uid.sh <old-uid> "<auth0-user-id>"
```

## MCP connector

A separate, read-only Function App (`func-heatmap-mcp-*`, code in `mcp/`)
serves a **remote MCP server** at
`https://<mcp-function-app-host>/mcp`, so a rider can ask Claude, ChatGPT or
Gemini about their own rides and the planned GPX routes. It signs in with the
same Auth0 tenant and `rider` role as the heatmap site, and reads only that
rider's blobs. **How it works** (components, sign-in flow, request handling,
protocol versions, data sources): [docs/mcp-architecture.md](docs/mcp-architecture.md).

```
Claude / ChatGPT / Gemini ──OAuth (CIMD or DCR, PKCE)──> Auth0 Universal Login
        │ Authorization: Bearer <access token, aud = MCP URL, roles has "rider">
        ▼
MCP Function App  POST /mcp  (Streamable HTTP, stateless JSON; MCP 2026-07-28 + 2024-11-05..2025-11-25)
   mcp/mcp_server.py  tools  →  tracks/<uid>/rides.json, tracks/<uid>/<id>.json,
                                   heatmaps/<uid>/<year>.json, mcp/routes/*.json
```

| Tool | What it returns |
|---|---|
| `list_rides` | Rides filtered by year, date range, text, distance; sorted and paged, with totals |
| `get_ride` | One ride's summary plus GPS start/end, bounding box, and an optional simplified track |
| `ride_stats` | Totals for a year or all years, per-month or per-year breakdown, longest ride, unique vs repeated road km |
| `list_routes` | The planned bikepacking routes from `gpx/` (distance, climbing, region, links) |
| `get_route` | One planned route with its waypoints (services, cautions...) and an optional simplified track |

**Protocol versions.** The server speaks MCP **2026-07-28** (no handshake:
`server/discover`, the per-request `_meta` envelope, and the
`MCP-Protocol-Version` / `Mcp-Method` / `Mcp-Name` headers checked against the
body) and, for clients that haven't moved yet, the `initialize` handshake at
2025-11-25 back to 2024-11-05. Clients that probe `server/discover` get
2026-07-28; the others fall back to `initialize` automatically.

All tools are annotated `readOnlyHint: true`, so ChatGPT doesn't ask for a
confirmation on each call. There are no write tools.

**Ride fields.** Garmin's activity summary now also lands in `rides.json`
(start time, moving and elapsed time, elevation gain and loss, average and max
speed, heart rate, power, calories, location). Rows for a year fill in the next
time that year syncs: the current year at the next morning run, earlier years
when "Sync" is pressed for them on the heatmap page. Until then those rides
show name, date and distance only.

**Planned routes.** `mcp/routes/` is generated from `gpx/` and committed.
After adding or editing a GPX file run `python3 heatmap-azure/build_routes.py`
and commit the result (CI fails if it is stale).

### Auth0 setup for the connector (one-time)

The AI apps register themselves as OAuth clients, so Auth0 has to allow that,
and has to issue tokens whose audience is the MCP URL. Run
`./setup-auth0-mcp.sh https://<mcp-function-app-host>/mcp` (Auth0 CLI, `auth0 login`
first), or in the Auth0 Dashboard:

1. **API for the connector.** *Applications → APIs → Create API*, identifier
   exactly the MCP URL (`https://<mcp-function-app-host>/mcp`), RS256, *Allow
   Offline Access* on, one permission `rides:read`. Under its *Settings*, set
   **Default Permissions for Third-Party Applications** to *User-Delegated
   Access* with `rides:read`.
2. **Tenant settings → Advanced.** Turn on **Resource Parameter Compatibility
   Profile** (the apps send the MCP URL as the OAuth `resource`; this makes it
   the token audience) and **Dynamic Client Registration (DCR)**, which all
   three apps use. Leave **Client ID Metadata Document Registration** off unless
   the tenant is on an Enterprise plan: ChatGPT's CIMD document asks for
   Private Key JWT, which Auth0 allows only on Enterprise, and with CIMD
   advertised its sign-in fails with "Unknown client".
   Each connector attempt registers a new third-party app, and the tenant caps
   how many it holds: when DCR answers `too_many_entities`, delete the stale
   ones under *Applications*.
3. **Promote the login connection to domain level** (*Authentication →
   Database → Username-Password-Authentication*, or whichever connection riders
   use → *Promote Connection to Domain Level*). Apps registered through
   CIMD/DCR are third-party apps and can only use domain-level connections.
4. Keep **Disable Sign Ups** on, so the open registration endpoint never lets a
   stranger create an account. DCR does let anyone register an OAuth *client*:
   leave third-party consent on, prune unknown apps under *Applications* now and
   then. Keep DCR on: with CIMD off, Claude, ChatGPT and Gemini all register
   through it, so `ENABLE_DCR=0` only makes sense on an Enterprise tenant with
   `ENABLE_CIMD=1` (and Gemini then needs a pre-registered client). Only invited riders have the `rider` role, and
   the server rejects tokens without it. The existing Post-Login Action already
   adds the role claim to every access token, so nothing changes there.

### Deploying the connector

The MCP Function App, its storage account and its read-only role
assignments are in `infra/main.bicep`. Because the app's identity is new,
CI can't assign its roles until `bootstrap-ci.sh` has run (see *Already
deployed with the old `deploy.sh`*); that run creates the app, and the next
push to `main` publishes `mcp/`. The connector URL is the `mcpUrl` output
of the deployment (*Resource group → Deployments → heatmap → Outputs*),
normally `https://func-heatmap-mcp-*.azurewebsites.net/mcp`.
Run `setup-auth0-mcp.sh` after that, since it needs the URL.

Using a custom domain in front of the MCP app? Set the repository variable
`MCP_RESOURCE_URL=https://<custom-host>/mcp` and use that URL as the API
identifier instead.

Check it: `curl -i -X POST https://<mcp-function-app-host>/mcp` returns `401` with a
`WWW-Authenticate: Bearer resource_metadata="…/oauth-protected-resource"`
header, and that URL returns JSON whose `resource` is the MCP URL.

### Adding it to each app

Use the URL `https://<mcp-function-app-host>/mcp` everywhere, and sign in as an
invited rider when Auth0's login page opens. Leave client ID and secret empty:
each app registers itself.

- **Claude** (claude.ai web, desktop, mobile once added): *Settings →
  Connectors → Add custom connector*, name it "Bikepacking rides", paste the URL,
  *Add*, then *Connect*. Available on Free (one custom connector), Pro, Max,
  Team and Enterprise; on Team/Enterprise an owner adds it under *Organization
  settings → Connectors* first. Claude's callback is
  `https://claude.ai/api/mcp/auth_callback`; Claude Code works too:
  `claude mcp add --transport http bikepacking https://<mcp-function-app-host>/mcp`.
- **ChatGPT** (web): open <https://chatgpt.com/plugins>, *Add → Add custom MCP
  server*, name, paste the URL, authentication *OAuth*, tick the risk notice,
  *Create as a plugin*, then sign in. Custom MCP servers need a paid plan
  (read-only tools like these work on Pro as well as Business/Enterprise/Edu).
  After changing the tool list, press *Refresh* on the plugin and start a new chat.
- **Gemini** (gemini.google.com, web only): *Settings → Connected apps → Custom
  apps → Add a custom app* (the menu may read *Customize → Connectors → + Custom*),
  paste the URL, *Next*, approve in the browser. As of late 2026 this needs a
  personal Google account (not Workspace), age 18+ in the US, English, and
  Gemini Apps Activity on. Once added it also works in the Gemini mobile app.

These menus move often; the URL plus "sign in through Auth0" is what stays the same.

### Local test

```bash
pip install -r heatmap-azure/mcp/requirements.txt
python3 -m unittest discover -s heatmap-azure/tests
```

## Notes

- **Garmin's terms:** Garmin describes the Personal API as for individuals
  accessing their own data, "not intended for commercial applications
  serving multiple end users." Keep this a small, free, invite-only app for
  people who knowingly add their own key.
- **Key expiry:** Personal API keys expire after 30 days to 1 year. When
  Garmin rejects a key, the rider's status shows "Garmin rejected your key"
  and they can add a new one.
- **Schedule:** the timer runs at 11:00 UTC (6:00 Toronto in winter, 7:00 in
  summer), since Linux Function Apps use UTC.
- **Shared code:** `worker/heatmap_core.py` holds the same builder as
  `ride-map/garmin_heatmap.py`. Keep the two in sync.
