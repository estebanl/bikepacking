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
  subgraph Auth["Sign-in service func-heatmap-auth-* (auth/)"]
    REG[POST /register<br/>DCR]
    AZ["/authorize → Google<br/>riders allow-list + consent"]
    TOK["/token<br/>aud = MCP URL, signed in Key Vault"]
  end
  GO[Google<br/>the only login]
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
  Apps -- "2 register + sign in" --> Auth
  AZ --> GO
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
| Token checks | `mcp/mcp_auth.py` | Validates the sign-in service's access token; its `sub` is the rider's storage id. Builds the metadata document and the `WWW-Authenticate` challenge. |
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
  participant O as Sign-in service
  participant G as Google
  A->>F: POST /mcp (no token)
  F-->>A: 401 WWW-Authenticate: Bearer resource_metadata=".../oauth-protected-resource"
  A->>F: GET /oauth-protected-resource
  F-->>A: { resource: MCP URL, authorization_servers: [sign-in service] }
  A->>O: GET /.well-known/oauth-authorization-server
  A->>O: POST /register (Dynamic Client Registration)
  A->>R: open /authorize (PKCE, resource = MCP URL)
  O->>G: redirect (openid email, PKCE, select_account)
  R->>G: pick their Google account
  G-->>O: /callback: verified email, checked against the riders list
  O->>R: consent screen: app name + where it returns
  R->>O: Allow
  O-->>A: authorization code → access + refresh token (aud = MCP URL, scope rides:read)
  A->>F: POST /mcp, Authorization: Bearer <token>
```

1. The app has only the URL. Its first request gets a **401** whose
   `WWW-Authenticate` header points to the **protected resource metadata**.
   That document names the MCP URL as the `resource` and the sign-in service
   as the only authorization server.
2. The app reads the sign-in service's metadata and **registers itself**
   with Dynamic Client Registration (Claude, ChatGPT and Gemini all support
   it). A registration is only a client id; it grants nothing by itself.
3. The rider is sent to **Google**. Back at the sign-in service, the verified
   email must be on the `riders` allow-list (the first sign-in binds the
   invitation to that Google account). The service then shows a **consent
   screen** that names the app and the site the code goes back to.
4. The app exchanges the code (with its PKCE verifier) for a one-hour access
   token whose audience is the MCP URL and whose `sub` is the rider's storage
   id, plus a rotating refresh token. From then on every call carries
   `Authorization: Bearer <token>`.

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

- RS256 signature against the sign-in service's JWKS (`<AUTH_ISSUER>/jwks`).
  Keys are cached for an hour. A token with an unknown `kid` can trigger at
  most **one refetch per minute** (5 s timeout), so unauthenticated callers
  can't use random `kid`s to hammer the sign-in service or tie up instances.
- `iss` = `AUTH_ISSUER`, `aud` includes the MCP URL, `exp` not passed (30 s
  leeway), `sub` a 32-hex rider id
- the `scope` claim contains `rides:read`, otherwise **403** with
  `error="insufficient_scope", scope="rides:read"` so the app can ask for it.
  Tokens for the site API carry `heatmap` instead, so they don't work here.

Missing, malformed or expired tokens get **401** with the
`WWW-Authenticate` challenge (which also names `scope="rides:read"`), telling
the app to refresh or sign in again. Blank settings never switch a check off:
an empty `MCP_REQUIRED_SCOPE` falls back to `rides:read`, and an empty
`AUTH_ISSUER` refuses every request (503).

**Request limits.** Bodies over 64 KiB get **413**. JSON-RPC batches (only
used by 2024-11-05 / 2025-03-26 clients) must hold 1 to 10 messages. A request
carrying an `Origin` header is refused (403) unless it is one of the AI apps
(`https://claude.ai`, `https://chatgpt.com`, `https://gemini.google.com`) or
listed in `MCP_ALLOWED_ORIGINS`; the apps call from their servers and normally
send no `Origin` at all.

**Rider identity.** The token's `sub` is the rider's storage id, taken from
their row in the allow-list when the token was issued. The heatmap API uses
the same id, so a rider sees the same blobs through the site and through any
AI app, and can only see their own: the uid comes from the verified token,
never from a tool argument.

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
- **Invite-only.** Open client registration lets any app *ask* to connect, but a token is only issued after a Google sign-in with a verified email on the `riders` allow-list, and the rider's *Allow* on the consent screen.
- **Open registration, on purpose.** `POST /register` is unauthenticated, as the AI apps need. A registered app can only ever get read-only tokens for `/mcp` (never for the site API), every sign-in through it shows a consent screen with the app's name and return site, and the sign-in is bound to the browser that started it, so a forwarded Google link can't deliver someone else's code. Registrations that never got a token are deleted after a day.
- **Third-party text.** Route names and waypoint notes come from RideWithGPS/Trailforks GPX files and go to the model as data. Skim new GPX waypoint text for anything instruction-like before committing it.
- **No new secrets.** The MCP server holds no client secrets or keys. It trusts the sign-in service's public signing keys (the private key never leaves Key Vault) and uses the managed identity for storage.
- **Token audience.** Tokens for the heatmap site (`aud = https://<site>/api`, scope `heatmap`) are rejected at `/mcp`, and `/mcp` tokens aren't accepted by the site API.

## Configuration

| Setting (MCP Function App) | Default | Meaning |
|---|---|---|
| `AUTH_ISSUER` | from main.bicep | The sign-in service that issues tokens |
| `MCP_RESOURCE_URL` | `https://$WEBSITE_HOSTNAME/mcp` | The MCP URL. Also the token audience |
| `MCP_EXTRA_AUDIENCES` | empty | Comma-separated extra audiences to accept (e.g. during a domain move) |
| `MCP_REQUIRED_SCOPE` | `rides:read` | Scope the token must carry (blank = default) |
| `MCP_ALLOWED_ORIGINS` | the three AI app origins | Comma-separated browser origins allowed to send an `Origin` header |
| `ROUTES_SITE_URL`, `ROUTES_RAW_URL` | GitHub Pages / raw.githubusercontent.com | Base URLs for route links |

## Testing

- `python3 -m unittest discover -s heatmap-azure/tests` covers both protocol eras, every tool, argument validation, the token checks, and the whole sign-in flow (registration, authorize, a fake Google, consent, code, refresh, revocation) into `mcp_auth.verify`. CI runs it on every PR.
- After each deploy, the `e2e-live` job runs `tests/e2e_live.py` against the real stack: discovery, registration, the redirect to Google, and test-rider tokens on `/mcp` and the site API. No person is needed; see the README.
- To try the real endpoint by hand, take a token from a signed-in client and run `curl -X POST <MCP URL> -H "Authorization: Bearer $T" -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`.
