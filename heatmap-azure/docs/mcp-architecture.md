# MCP connector: architecture and how it works

The MCP connector lets an AI app (Claude, ChatGPT, Gemini) read a rider's own
rides and the planned GPX routes. It is a **remote MCP server** that runs as
its own small Function App (`func-heatmap-mcp-*`, code in `mcp/`) with
read-only access to the riders' data, and serves one endpoint, `/mcp`.

This page covers the components, the sign-in flow, what happens on a request,
how protocol versions are negotiated, and where the data comes from. Setup
steps are in the [README](../README.md#mcp-connector).

## Components

```mermaid
flowchart LR
  subgraph Apps["AI apps (MCP clients)"]
    C[Claude]
    G[ChatGPT]
    M[Gemini]
  end
  subgraph Auth0["Auth0 tenant (existing)"]
    UL[Universal Login<br/>rider role]
    REG[Client registration<br/>CIMD / DCR]
    TOK[Token endpoint<br/>aud = MCP URL]
  end
  subgraph Func["MCP Function App func-heatmap-mcp-* (Python 3.12, Flex Consumption)"]
    FA[function_app.py<br/>HTTP routes]
    AU[mcp_auth.py<br/>token checks]
    MS[mcp_server.py<br/>JSON-RPC + tools]
    RS[ride_store.py<br/>blob reads]
    RT[(routes/*.json<br/>bundled catalog)]
  end
  subgraph Worker["Worker Function App func-heatmap-* (no HTTP)"]
    JB[jobs.py<br/>daily Garmin sync]
  end
  ST[(Heatmap storage<br/>tracks/ · heatmaps/)]
  KV[(Key Vault<br/>Garmin keys)]
  GA[Garmin Connect<br/>Personal API]

  Apps -- "1 discover auth" --> FA
  Apps -- "2 register + sign in" --> Auth0
  Apps -- "3 POST /mcp + Bearer token" --> FA
  FA --> AU --> MS
  MS --> RS --> ST
  MS --> RT
  GA --> JB --> ST
  KV --- JB
```

| Piece | File | Role |
|---|---|---|
| HTTP routes | `mcp/function_app.py` | `POST /mcp`, plus `GET /oauth-protected-resource` and `GET /.well-known/oauth-protected-resource/*` (RFC 9728 metadata). `host.json` sets an empty route prefix so these sit at the root. |
| Token checks | `mcp/mcp_auth.py` | Validates the Auth0 access token and turns its `sub` into the rider's storage id. Builds the metadata document and the `WWW-Authenticate` challenge. |
| Protocol + tools | `mcp/mcp_server.py` | Pure Python, no I/O of its own. Parses one JSON-RPC message, routes it by protocol era, runs a tool, builds the response. |
| Data access | `mcp/ride_store.py` | Reads one rider's blobs with the MCP app's managed identity (Storage Blob Data Reader on `tracks` and `heatmaps` only). |
| Route catalog | `mcp/routes/*.json` | Generated from `gpx/` by `build_routes.py` and deployed with the code. |
| Geometry | `mcp/geo.py` | Haversine distance, bounding box, Douglas-Peucker track simplification. |
| Ride sync | `worker/jobs.py` | Existing daily Garmin sync. Now also stores each ride's summary fields (time, climbing, speed, HR, power) in `rides.json`. |

**Why a Function App and not the Static Web App API?** Azure Static Web
Apps overwrites the `Authorization` header before it reaches its managed
functions (which is why the heatmap site sends `X-Auth-Token`). MCP clients
always send `Authorization: Bearer …`, which a Function App receives untouched.

**Why its own Function App and not the worker?** The worker holds Key Vault
Secrets Officer (the Garmin keys), Crypto User, and owner rights on every
rider's blobs, queues and tables, and it has no HTTP endpoints. Putting an
internet-facing endpoint on it would put any future bug in the MCP code next to
all of that. The MCP app instead has:

| | Worker | MCP app |
|---|---|---|
| HTTP endpoints | none | `/mcp` + metadata |
| Heatmap storage | Blob Data Owner, Queue + Table Contributor | Blob Data **Reader**, on `tracks` and `heatmaps` only |
| Key Vault | Secrets Officer, Crypto User | none |
| Functions host storage | the heatmap account | its own account (`stheatmapmcp*`, shared keys off) |

Flex Consumption bills per execution and has no idle cost, so the second app is
effectively free. It shares Application Insights with the rest of the stack.

**Stateless by design.** Each POST carries one JSON-RPC message and gets one
JSON response. There are no sessions (`Mcp-Session-Id`), no SSE stream, and no
server-to-client messages, so any Flex Consumption instance can answer any
request and nothing needs to be shared between instances.

## Connecting an app (one time per rider and app)

```mermaid
sequenceDiagram
  autonumber
  actor R as Rider
  participant A as AI app
  participant F as /mcp (Function App)
  participant O as Auth0
  A->>F: POST /mcp (no token)
  F-->>A: 401 WWW-Authenticate: Bearer resource_metadata=".../oauth-protected-resource"
  A->>F: GET /oauth-protected-resource
  F-->>A: { resource: MCP URL, authorization_servers: [Auth0 tenant] }
  A->>O: GET /.well-known/openid-configuration
  A->>O: register client (CIMD client_id URL, or DCR POST /oidc/register)
  A->>R: open Auth0 Universal Login (PKCE, resource = MCP URL)
  R->>O: sign in as an invited rider
  O-->>A: authorization code → access + refresh token (aud = MCP URL, roles claim)
  A->>F: POST /mcp, Authorization: Bearer <token>
```

1. The app has only the URL. Its first request gets a **401** whose
   `WWW-Authenticate` header points to the **protected resource metadata**.
   That document names the MCP URL as the `resource` and the Auth0 tenant as
   the only authorization server.
2. The app reads Auth0's discovery document and **registers itself**: with a
   Client ID Metadata Document (Claude and ChatGPT prefer this) or with
   Dynamic Client Registration (Gemini, and the fallback). Auth0 treats these
   as third-party apps, which is why the login connection has to be promoted
   to domain level.
3. The rider signs in through **Auth0 Universal Login**. Sign-ups are off,
   so only existing (invited) accounts can sign in.
4. The app sends `resource=<MCP URL>`. With the tenant's **Resource
   Parameter Compatibility Profile** on, Auth0 issues the access token with
   that URL as its audience. The existing Post-Login Action adds the
   `https://ride-heatmap/roles` claim, as it does for the heatmap site.
5. The app stores the tokens and refreshes them on its own. From then on
   every call carries `Authorization: Bearer <token>`.

## Handling one request

```mermaid
sequenceDiagram
  autonumber
  participant A as AI app
  participant F as function_app.mcp
  participant U as mcp_auth.verify
  participant S as mcp_server.handle
  participant B as ride_store / routes
  A->>F: POST /mcp {jsonrpc, method, params}
  F->>U: Authorization header
  U-->>F: uid, or 401 / 403
  F->>S: message, RideStore(uid), headers
  S->>S: pick protocol era, validate envelope + headers
  S->>B: read rides.json / track / heatmap stats / route file
  B-->>S: data
  S-->>F: JSON-RPC response
  F-->>A: 200 (or 202 for notifications, 4xx for 2026-07-28 errors)
```

**Token check (`mcp_auth.verify`).** Every request, including the first one,
must carry a valid token:

- RS256 signature against the tenant's JWKS (`/.well-known/jwks.json`). Keys are
  cached for an hour. A token with an unknown `kid` can trigger at most **one
  refetch per minute** (5 s timeout), so unauthenticated callers can't use
  random `kid`s to hammer Auth0 or tie up instances.
- `iss` = `https://<AUTH0_DOMAIN>/`, `aud` includes the MCP URL, `exp` not passed (30 s leeway), `sub` a non-empty string
- the `scope` claim contains `rides:read`, otherwise **403** with
  `error="insufficient_scope", scope="rides:read"` so the app can ask for it
- the roles claim contains `rider`, otherwise **403** with no OAuth challenge
  (signing in again can't add a role, so the app shouldn't loop on consent)

Missing, malformed or expired tokens get **401** with the
`WWW-Authenticate` challenge (which also names `scope="rides:read"`), telling
the app to refresh or sign in again. Blank settings never switch a check off:
an empty `MCP_REQUIRED_ROLE`, `MCP_REQUIRED_SCOPE` or `AUTH0_ROLES_CLAIM` falls
back to its default.

**Request limits.** Bodies over 64 KiB get **413**. JSON-RPC batches (only
used by 2024-11-05 / 2025-03-26 clients) must hold 1 to 10 messages. A request
carrying an `Origin` header is refused (403) unless it is one of the AI apps
(`https://claude.ai`, `https://chatgpt.com`, `https://gemini.google.com`) or
listed in `MCP_ALLOWED_ORIGINS`; the apps call from their servers and normally
send no `Origin` at all.

**Rider identity.** The storage id is `sha256("auth0:" + sub)[:32]`, the same
function the heatmap API uses in `api/src/lib.js`. The same Auth0 user
therefore sees the same blobs through the site and through any AI app, and
can only see their own: the uid comes from the verified token, never from a
tool argument.

**Tool call.** `mcp_server.handle` checks the JSON-RPC shape (string
`method`, string or integer `id`) and the arguments (types, `fullmatch`
dates and years, numeric ride ids, known route ids), so malformed input gets a
JSON-RPC or tool error rather than a 500, and no argument can reach another
blob path. `RideStore` checks the uid, ride id and year again before building
a blob name, runs the tool, and returns the data twice: as `structuredContent` (a
JSON object) and as a JSON `text` block for clients that only read text. Bad
input comes back as a tool result with `isError: true`, which the model can
read and correct. A storage failure is logged and reported the same way
without details.

## Protocol versions

The server speaks two eras of the MCP spec on the same URL and decides per
request:

| | 2026-07-28 ("modern") | 2024-11-05 … 2025-11-25 ("handshake") |
|---|---|---|
| How it's recognised | `params._meta["io.modelcontextprotocol/protocolVersion"]` is present | no version in `_meta` |
| Start of a connection | optional `server/discover` → `supportedVersions: ["2026-07-28"]` | `initialize` → negotiated `protocolVersion` |
| Every request | `_meta` must carry the version and `clientCapabilities`; `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name` headers must match the body (`Mcp-Name` may be `=?base64?…?=`) | plain JSON-RPC |
| Results | `resultType: "complete"` and `_meta["io.modelcontextprotocol/serverInfo"]`; `tools/list` adds `ttlMs` and `cacheScope: "public"` | as in that version |
| Errors | `-32020` header mismatch, `-32022` unsupported version (with `supported`/`requested`), `-32601`, `-32602`; HTTP 400/404 | JSON-RPC error, HTTP 200 |
| `ping` | removed in this version (`-32601`) | supported |
| Batches | not allowed | accepted (2024-11-05 / 2025-03-26 clients) |

A client that negotiates automatically (like the official SDKs) sends
`server/discover` first. A server that answers it is a 2026-07-28 server.
An older client never sends it and goes straight to `initialize`. A
`server/discover` without the `_meta` envelope gets `-32602`, which makes an
auto-negotiating client fall back to `initialize`. So the same URL works for
apps that have moved to 2026-07-28 and for those that haven't.

## Tools and data sources

All five tools are read-only and say so in their annotations (`readOnlyHint:
true`, `destructiveHint: false`, `idempotentHint: true`,
`openWorldHint: false`). ChatGPT uses `readOnlyHint` to skip its confirmation
prompt.

| Tool | Reads | Notes |
|---|---|---|
| `list_rides` | `tracks/<uid>/rides.json` | Filters by year, date range, name or location text, distance. Sorts by date, distance or climbing. Pages with `limit`/`offset` (max 200). Returns totals for the whole filtered set. |
| `get_ride` | `rides.json` + `tracks/<uid>/<rideId>.json` | Adds GPS distance, start/end, bounding box, loop detection. `include_track` returns a Douglas-Peucker simplified `[lng, lat]` track (≤ `max_points`, default 300). |
| `ride_stats` | `rides.json` + `heatmaps/<uid>/<year\|all>.json` | Totals, longest and most-climbing ride, per-month or per-year breakdown. `roads` gives unique vs repeated km from the heatmap build. |
| `list_routes` | `mcp/routes/index.json` | Planned routes: distance, climbing (5 m hysteresis), min/max elevation, region, start/end, links to the GPX file, map page and RideWithGPS. |
| `get_route` | `mcp/routes/<id>.json` | Waypoints (filterable by type or name, e.g. `danger`, `camp`) and an optional simplified track from the stored 1,500-point copy. |

**Ride data.** `jobs.py` writes `rides.json` during the daily Garmin sync
(11:00 UTC) and on demand. Each row has `id`, `name`, `date`, `km`, and now
also `start`, `type`, `location`, `moving_s`, `elapsed_s`, `elev_gain_m`,
`elev_loss_m`, `avg_kmh`, `max_kmh`, `avg_hr`, `max_hr`, `avg_power` and
`calories` when Garmin provides them. Rows written before this change keep
only the first four until their year syncs again. Tools leave missing fields
out rather than guessing, and `ride_stats` reports how many rides its
elevation and time totals are based on.

**Planned routes.** The GPX files are public in this repository, so the
catalog is bundled with the code and needs no storage. `build_routes.py`
regenerates it, and CI fails if it is out of date with `gpx/`.

## Security summary

- **Read-only, least privilege.** No tool writes anything, and the MCP app's identity couldn't if one tried: it can only read the `tracks` and `heatmaps` containers, and has no Key Vault, queue or table access. The worker, which holds the Garmin keys, still has no HTTP surface.
- **Per-rider isolation.** The uid comes only from the verified token. Ride ids must be numeric and route ids must match a catalog entry, so arguments can't build other blob paths.
- **Invite-only.** Open client registration lets any app *ask* to connect, but a person still needs an Auth0 account (sign-ups off), the `rider` role and the `rides:read` scope to get a usable token.
- **Open registration, on purpose.** Dynamic Client Registration exposes an unauthenticated `POST /oidc/register` on the tenant, so anyone can create third-party clients (clutter, or a look-alike consent screen). Claude, ChatGPT and Gemini all register through it: CIMD stays off by default because ChatGPT's CIMD document needs Private Key JWT, which Auth0 offers only on Enterprise plans. Mitigations: Auth0 always shows a consent screen for third-party clients (leave it on), and review *Applications* now and then and delete clients you don't recognise (the tenant also caps how many it holds). On an Enterprise tenant, `ENABLE_CIMD=1 ENABLE_DCR=0 ./setup-auth0-mcp.sh …` closes the endpoint; Gemini then needs a pre-registered client id/secret under its *Advanced* options.
- **Third-party text.** Route names and waypoint notes come from RideWithGPS/Trailforks GPX files and go to the model as data. Skim new GPX waypoint text for anything instruction-like before committing it.
- **No new secrets.** The server holds no client secrets or keys. It trusts Auth0's public signing keys and uses the managed identity for storage.
- **Token audience.** Tokens for the heatmap site (`aud = https://ride-heatmap-api`) are rejected at `/mcp`, and `/mcp` tokens aren't accepted by the site API.

## Configuration

| Setting (MCP Function App) | Default | Meaning |
|---|---|---|
| `AUTH0_DOMAIN` | from deploy / workflow | Tenant that issues tokens |
| `MCP_RESOURCE_URL` | `https://$WEBSITE_HOSTNAME/mcp` | The MCP URL. Also the token audience and the Auth0 API identifier |
| `MCP_EXTRA_AUDIENCES` | empty | Comma-separated extra audiences to accept (e.g. during a domain move) |
| `AUTH0_ROLES_CLAIM` | `https://ride-heatmap/roles` | Claim holding the roles |
| `MCP_REQUIRED_ROLE` | `rider` | Role needed to use the connector (blank = default) |
| `MCP_REQUIRED_SCOPE` | `rides:read` | Scope the token must carry (blank = default) |
| `MCP_ALLOWED_ORIGINS` | the three AI app origins | Comma-separated browser origins allowed to send an `Origin` header |
| `ROUTES_SITE_URL`, `ROUTES_RAW_URL` | GitHub Pages / raw.githubusercontent.com | Base URLs for route links |

## Testing

- `python3 -m unittest discover -s heatmap-azure/tests` covers both protocol eras, every tool, argument validation, and the token checks (signed with a throwaway RSA key). CI runs it on every PR.
- To try the real endpoint without an AI app, take a token from a signed-in client and run `curl -X POST <MCP URL> -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`.
