"""Read-only MCP server over a rider's rides and the planned GPX routes.

Transport: MCP Streamable HTTP in stateless mode, protocol 2026-07-28 plus the
earlier handshake versions (2024-11-05 .. 2025-11-25). Each POST carries one
JSON-RPC message and gets one JSON response (no SSE stream, no session id),
which is what Claude, ChatGPT and Gemini custom connectors all accept.

This module is pure: function_app.py does HTTP and auth, and passes in a
store object with rides(), track(ride_id) and heatmap_stats(year_key).
"""
import base64
import binascii
import json
import os
import re
from collections import OrderedDict

import geo

SERVER_INFO = {"name": "bikepacking-rides", "title": "Bikepacking rides", "version": "1.0.0"}
INSTRUCTIONS = (
    "Read-only access to the signed-in rider's own bike rides (synced daily from Garmin Connect) "
    "and to a catalog of planned bikepacking routes (GPX). Use list_rides / get_ride / ride_stats "
    "for rides that were actually ridden, and list_routes / get_route for planned routes. "
    "Distances are km, elevations m, speeds km/h, durations seconds, coordinates WGS84."
)
ROUTES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "routes")
SITE_URL = os.environ.get("ROUTES_SITE_URL", "https://estebanl.github.io/bikepacking/").rstrip("/") + "/"
REPO_RAW = os.environ.get("ROUTES_RAW_URL", "https://raw.githubusercontent.com/estebanl/bikepacking/main/").rstrip("/") + "/"
RIDE_ID = re.compile(r"^\d{1,20}$")
ROUTE_ID = re.compile(r"^[a-z0-9_]{1,64}$")
DATE = re.compile(r"^\d{4}(-\d{2}(-\d{2})?)?$")

READ_ONLY = {"readOnlyHint": True, "destructiveHint": False, "idempotentHint": True, "openWorldHint": False}


class ToolError(Exception):
    """A problem with the tool's input, reported back to the model as isError."""


def _tool(name, title, description, properties, required=()):
    return {
        "name": name,
        "title": title,
        "description": description,
        "inputSchema": {"type": "object", "properties": properties, "required": list(required),
                        "additionalProperties": False},
        "annotations": dict(READ_ONLY, title=title),
    }


TOOLS = [
    _tool("list_rides", "List rides",
          "List the rider's bike rides, newest first by default. Filter by year or date range, name text, "
          "or distance. Returns id, name, date, distance and (when known) duration, elevation gain and speed.",
          {
              "year": {"type": "integer", "description": "Only rides from this calendar year."},
              "from_date": {"type": "string", "description": "Earliest ride date, YYYY-MM-DD (inclusive)."},
              "to_date": {"type": "string", "description": "Latest ride date, YYYY-MM-DD (inclusive)."},
              "query": {"type": "string", "description": "Case-insensitive text to match in the ride name or location."},
              "min_km": {"type": "number"},
              "max_km": {"type": "number"},
              "sort": {"type": "string", "enum": ["date_desc", "date_asc", "distance_desc", "elevation_desc"],
                       "default": "date_desc"},
              "limit": {"type": "integer", "minimum": 1, "maximum": 200, "default": 50},
              "offset": {"type": "integer", "minimum": 0, "default": 0},
          }),
    _tool("get_ride", "Get ride details",
          "Details for one ride by id (from list_rides): summary fields plus GPS-derived start/end points, "
          "bounding box and GPS distance. Set include_track to also get a simplified [lng, lat] track.",
          {
              "ride_id": {"type": "string", "description": "Ride id from list_rides."},
              "include_track": {"type": "boolean", "default": False},
              "max_points": {"type": "integer", "minimum": 10, "maximum": 2000, "default": 300,
                             "description": "Track size limit when include_track is true."},
          }, required=["ride_id"]),
    _tool("ride_stats", "Ride statistics",
          "Totals for a year or all years: ride count, distance, elevation, time, longest ride, averages, "
          "a per-month or per-year breakdown, and unique vs repeated road km from the heatmap.",
          {
              "year": {"type": ["integer", "string"],
                       "description": "A calendar year such as 2026, or \"all\". Defaults to the current year."},
              "group_by": {"type": "string", "enum": ["month", "year", "none"],
                           "description": "Breakdown. Defaults to month for one year, year for all."},
          }),
    _tool("list_routes", "List planned routes",
          "List the planned bikepacking routes (GPX catalog): distance, climbing, region, start/end and "
          "map links. Filter by text or region (e.g. \"bc\", \"ontario\", \"bt700\").",
          {
              "query": {"type": "string", "description": "Case-insensitive text to match in the route name or id."},
              "region": {"type": "string", "description": "Region path fragment, e.g. canada/bc or newfoundland."},
          }),
    _tool("get_route", "Get planned route",
          "One planned route by id (from list_routes) with its waypoints (services, cautions, campsites...). "
          "Set include_track for a simplified [lng, lat] track.",
          {
              "route_id": {"type": "string"},
              "waypoint_type": {"type": "string",
                                "description": "Only waypoints whose type or name contains this text (e.g. danger, camp)."},
              "include_waypoints": {"type": "boolean", "default": True},
              "include_track": {"type": "boolean", "default": False},
              "max_points": {"type": "integer", "minimum": 10, "maximum": 1500, "default": 300},
          }, required=["route_id"]),
]
TOOL_NAMES = {t["name"] for t in TOOLS}


# --------------------------------------------------------------------------- helpers
def _int(args, key, default, lo, hi):
    v = args.get(key, default)
    if isinstance(v, bool) or not isinstance(v, (int, float)) or int(v) != v:
        raise ToolError(f"{key} must be an integer")
    return max(lo, min(hi, int(v)))


def _num(args, key):
    v = args.get(key)
    if v is None:
        return None
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise ToolError(f"{key} must be a number")
    return float(v)


def _str(args, key, default=None, max_len=200):
    v = args.get(key, default)
    if v is None:
        return None
    if not isinstance(v, str):
        raise ToolError(f"{key} must be a string")
    if len(v) > max_len:
        raise ToolError(f"{key} is too long (max {max_len} characters)")
    return v


def _bool(args, key, default=False):
    v = args.get(key, default)
    if not isinstance(v, bool):
        raise ToolError(f"{key} must be true or false")
    return v


def _id(args, key):
    v = args.get(key)
    if isinstance(v, int) and not isinstance(v, bool):
        v = str(v)
    if not isinstance(v, str):
        raise ToolError(f"{key} is required")
    return v.strip()


def _date(args, key):
    v = args.get(key)
    if v is None:
        return None
    if not isinstance(v, str) or not DATE.fullmatch(v):
        raise ToolError(f"{key} must be YYYY-MM-DD")
    return v


def _ride_view(r):
    out = OrderedDict(id=r["id"], name=r.get("name") or "Ride", date=r.get("date"), distance_km=r.get("km"))
    for src, dst in (("start", "start_time_local"), ("type", "type"), ("location", "location"),
                     ("moving_s", "moving_time_s"), ("elapsed_s", "elapsed_time_s"),
                     ("elev_gain_m", "elevation_gain_m"), ("elev_loss_m", "elevation_loss_m"),
                     ("avg_kmh", "avg_speed_kmh"), ("max_kmh", "max_speed_kmh"),
                     ("avg_hr", "avg_heart_rate"), ("max_hr", "max_heart_rate"),
                     ("avg_power", "avg_power_w"), ("calories", "calories")):
        if r.get(src) is not None:
            out[dst] = r[src]
    return out


def _sum(rides, key):
    vals = [r[key] for r in rides if r.get(key) is not None]
    return (round(sum(vals), 1), len(vals)) if vals else (None, 0)


def _totals(rides):
    km = round(sum(r.get("km") or 0 for r in rides), 1)
    t = OrderedDict(rides=len(rides), distance_km=km)
    gain, n_gain = _sum(rides, "elev_gain_m")
    if gain is not None:
        t["elevation_gain_m"] = round(gain)
        if n_gain < len(rides):
            t["elevation_gain_rides_counted"] = n_gain
    moving, n_mov = _sum(rides, "moving_s")
    if moving is not None:
        t["moving_time_h"] = round(moving / 3600, 1)
        if n_mov < len(rides):
            t["moving_time_rides_counted"] = n_mov
    if rides:
        t["avg_ride_km"] = round(km / len(rides), 1)
        t["days_ridden"] = len({r["date"] for r in rides if r.get("date")})
    return t


# --------------------------------------------------------------------------- rides
def list_rides(store, args):
    rides = store.rides()
    year = args.get("year")
    if year is not None:
        year = str(_int(args, "year", None, 1900, 2200))
        rides = [r for r in rides if (r.get("date") or "").startswith(year)]
    lo, hi = _date(args, "from_date"), _date(args, "to_date")
    if lo:
        rides = [r for r in rides if (r.get("date") or "") >= lo]
    if hi:
        rides = [r for r in rides if (r.get("date") or "")[:len(hi)] <= hi]
    q = _str(args, "query")
    if q:
        q = q.lower()
        rides = [r for r in rides if q in (r.get("name") or "").lower() or q in (r.get("location") or "").lower()]
    mn, mx = _num(args, "min_km"), _num(args, "max_km")
    if mn is not None:
        rides = [r for r in rides if (r.get("km") or 0) >= mn]
    if mx is not None:
        rides = [r for r in rides if (r.get("km") or 0) <= mx]
    sort = _str(args, "sort", "date_desc")
    keys = {
        "date_desc": (lambda r: (r.get("date") or "", r.get("start") or ""), True),
        "date_asc": (lambda r: (r.get("date") or "", r.get("start") or ""), False),
        "distance_desc": (lambda r: r.get("km") or 0, True),
        "elevation_desc": (lambda r: r.get("elev_gain_m") or 0, True),
    }
    if sort not in keys:
        raise ToolError("sort must be one of " + ", ".join(keys))
    key, rev = keys[sort]
    rides = sorted(rides, key=key, reverse=rev)
    limit = _int(args, "limit", 50, 1, 200)
    offset = _int(args, "offset", 0, 0, 10**9)
    page = rides[offset:offset + limit]
    return OrderedDict(total=len(rides), offset=offset, returned=len(page),
                       next_offset=offset + len(page) if offset + len(page) < len(rides) else None,
                       totals=_totals(rides), rides=[_ride_view(r) for r in page])


def get_ride(store, args):
    rid = _id(args, "ride_id")
    if not RIDE_ID.fullmatch(rid):
        raise ToolError("ride_id must be a numeric ride id from list_rides")
    ride = next((r for r in store.rides() if r["id"] == rid), None)
    if ride is None:
        raise ToolError(f"No ride with id {rid}. Use list_rides to find ids.")
    out = _ride_view(ride)
    pts = store.track(rid) or []
    if pts:
        out["gps"] = OrderedDict(
            points=len(pts),
            distance_km=round(sum(geo.haversine_km(a, b) for a, b in zip(pts, pts[1:])), 1),
            start={"lat": pts[0][1], "lng": pts[0][0]},
            end={"lat": pts[-1][1], "lng": pts[-1][0]},
            bbox=geo.bbox(pts),
            loop=geo.haversine_km(pts[0], pts[-1]) < 1.0,
        )
        if _bool(args, "include_track"):
            out["track"] = geo.simplify(pts, _int(args, "max_points", 300, 10, 2000))
    else:
        out["gps"] = None
    return out


def ride_stats(store, args):
    rides = store.rides()
    year = args.get("year")
    if year is not None and (isinstance(year, bool) or not isinstance(year, (int, str))):
        raise ToolError("year must be a 4-digit year or \"all\"")
    if year is None or year == "":
        years = sorted({(r.get("date") or "")[:4] for r in rides if r.get("date")}, reverse=True)
        year = store.current_year() if hasattr(store, "current_year") else (years[0] if years else "all")
    year = str(year).lower()
    if year != "all":
        if not re.fullmatch(r"\d{4}", year):
            raise ToolError("year must be a 4-digit year or \"all\"")
        rides = [r for r in rides if (r.get("date") or "").startswith(year)]
    group_by = _str(args, "group_by") or ("year" if year == "all" else "month")
    if group_by not in ("month", "year", "none"):
        raise ToolError("group_by must be month, year or none")
    out = OrderedDict(period=year, totals=_totals(rides))
    if rides:
        longest = max(rides, key=lambda r: r.get("km") or 0)
        out["longest_ride"] = _ride_view(longest)
        climbs = [r for r in rides if r.get("elev_gain_m") is not None]
        if climbs:
            out["most_climbing"] = _ride_view(max(climbs, key=lambda r: r["elev_gain_m"]))
    if group_by != "none":
        n = 7 if group_by == "month" else 4
        groups = OrderedDict()
        for r in sorted(rides, key=lambda r: r.get("date") or ""):
            groups.setdefault((r.get("date") or "????")[:n], []).append(r)
        out["by_" + group_by] = [OrderedDict(period=k, **_totals(v)) for k, v in groups.items()]
    hm = store.heatmap_stats(year)
    if hm:
        out["roads"] = OrderedDict(
            unique_km=hm.get("unique_km"), repeat_km=hm.get("repeat_km"),
            most_rides_on_one_road=hm.get("max_count"), heatmap_updated_at=hm.get("updated_at"),
        )
    return out


# --------------------------------------------------------------------------- routes
_route_cache = {}


def _routes_index():
    if "index" not in _route_cache:
        with open(os.path.join(ROUTES_DIR, "index.json")) as f:
            _route_cache["index"] = json.load(f)
    return _route_cache["index"]


def _route_links(r):
    links = {"gpx": REPO_RAW + r["gpx_path"]}
    if r.get("map_page"):
        links["map"] = SITE_URL + r["map_page"]
    if r.get("source_url"):
        links["source"] = r["source_url"]
    return links


def _route_view(r):
    out = OrderedDict((k, v) for k, v in r.items()
                      if k not in ("gpx_path", "map_page", "source_url", "track", "waypoint_list", "waypoints"))
    out["waypoint_count"] = r.get("waypoints", 0)
    out["links"] = _route_links(r)
    return out


def list_routes(store, args):
    routes = _routes_index()
    q = (_str(args, "query") or "").lower().strip()
    if q:
        routes = [r for r in routes if q in r["name"].lower() or q in r["id"]]
    region = (_str(args, "region") or "").lower().strip().replace(" ", "_")
    if region:
        routes = [r for r in routes if region in r["region"]]
    return OrderedDict(total=len(routes),
                       total_distance_km=round(sum(r.get("distance_km") or 0 for r in routes), 1),
                       routes=[_route_view(r) for r in routes])


def get_route(store, args):
    rid = _id(args, "route_id").lower()
    if not ROUTE_ID.fullmatch(rid) or rid == "index" or not any(r["id"] == rid for r in _routes_index()):
        raise ToolError(f"No route with id {rid!r}. Use list_routes to find ids.")
    with open(os.path.join(ROUTES_DIR, f"{rid}.json")) as f:
        r = json.load(f)
    out = _route_view(r)
    if _bool(args, "include_waypoints", True):
        wpts = r.get("waypoint_list", [])
        t = (_str(args, "waypoint_type") or "").lower().strip()
        if t:
            wpts = [w for w in wpts if t in (w.get("type") or "").lower() or t in (w.get("name") or "").lower()]
        out["waypoint_list"] = wpts
    if _bool(args, "include_track"):
        out["track"] = geo.simplify(r.get("track", []), _int(args, "max_points", 300, 10, 1500))
    return out


HANDLERS = {"list_rides": list_rides, "get_ride": get_ride, "ride_stats": ride_stats,
            "list_routes": list_routes, "get_route": get_route}


# --------------------------------------------------------------------------- JSON-RPC
# Two protocol eras are served side by side:
#   * 2026-07-28 ("modern"): no handshake. Every request carries its protocol
#     version and client capabilities in params._meta, mirrored in the
#     MCP-Protocol-Version / Mcp-Method / Mcp-Name headers; clients find the
#     server's versions with server/discover. Results carry resultType.
#   * 2024-11-05 .. 2025-11-25 ("handshake"): initialize first, then requests.
# A request is modern when its params._meta names a protocol version.
MODERN_VERSIONS = ("2026-07-28",)
HANDSHAKE_VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
PROTOCOL_VERSIONS = MODERN_VERSIONS + HANDSHAKE_VERSIONS
META_VERSION = "io.modelcontextprotocol/protocolVersion"
META_CLIENT_CAPS = "io.modelcontextprotocol/clientCapabilities"
META_SERVER_INFO = "io.modelcontextprotocol/serverInfo"
NAME_BEARING = {"tools/call": "name", "prompts/get": "name", "resources/read": "uri"}
_B64_SENTINEL = re.compile(r"^=\?base64\?(?P<payload>.*)\?=$")

PARSE_ERROR, INVALID_REQUEST, METHOD_NOT_FOUND, INVALID_PARAMS = -32700, -32600, -32601, -32602
HEADER_MISMATCH, UNSUPPORTED_PROTOCOL_VERSION = -32020, -32022
# HTTP status for a modern-era JSON-RPC error (handshake-era errors stay 200).
ERROR_HTTP_STATUS = {PARSE_ERROR: 400, INVALID_REQUEST: 400, INVALID_PARAMS: 400, HEADER_MISMATCH: 400,
                     UNSUPPORTED_PROTOCOL_VERSION: 400, METHOD_NOT_FOUND: 404}
CAPABILITIES = {"tools": {"listChanged": False}}
TOOLS_TTL_MS = 3600 * 1000


def _result(mid, result):
    return {"jsonrpc": "2.0", "id": mid, "result": result}


def _error(mid, code, message, data=None):
    err = {"code": code, "message": message}
    if data is not None:
        err["data"] = data
    return {"jsonrpc": "2.0", "id": mid, "error": err}


def _header_value(v):
    """Mcp-Name may be sent as =?base64?<utf-8 base64>?= when the name isn't plain ASCII."""
    if v is None:
        return None
    m = _B64_SENTINEL.fullmatch(v)
    if not m:
        return v
    try:
        raw = base64.b64decode(m.group("payload"), validate=True)
        return raw.decode("utf-8") if base64.b64encode(raw).decode() == m.group("payload") else None
    except (binascii.Error, UnicodeDecodeError):
        return None


def call_tool(store, name, args, log=None):
    if not isinstance(name, str) or name not in HANDLERS:
        return None
    try:
        data = HANDLERS[name](store, args or {})
    except ToolError as e:
        return {"content": [{"type": "text", "text": str(e)}], "isError": True}
    except Exception:  # storage hiccups etc.: tell the model, keep details in the log
        if log:
            log.exception("tool %s failed", name)
        return {"content": [{"type": "text", "text": "The ride store could not be read. Try again shortly."}],
                "isError": True}
    return {"content": [{"type": "text", "text": json.dumps(data, separators=(",", ":"))}],
            "structuredContent": data}


def _dispatch(method, params, store, log, modern):
    """Run one request. Returns (result, None) or (None, (code, message))."""
    if method == "tools/list":
        result = {"tools": TOOLS}
        if modern:
            result.update(ttlMs=TOOLS_TTL_MS, cacheScope="public")
        return result, None
    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}
        if not isinstance(args, dict):
            return None, (INVALID_PARAMS, "arguments must be an object")
        result = call_tool(store, name, args, log)
        return (result, None) if result is not None else (None, (INVALID_PARAMS, f"Unknown tool: {name}"))
    if method == "resources/list":
        return {"resources": []}, None
    if method == "resources/templates/list":
        return {"resourceTemplates": []}, None
    if method == "prompts/list":
        return {"prompts": []}, None
    return None, (METHOD_NOT_FOUND, f"Method not found: {method}")


def _handle_modern(message, method, mid, params, store, log, headers):
    meta = params["_meta"]
    if META_CLIENT_CAPS not in meta:
        return _error(mid, INVALID_PARAMS, f"params._meta is missing the required envelope key: {META_CLIENT_CAPS}")
    version = meta[META_VERSION]
    if headers is not None:
        if headers.get("mcp-protocol-version") != version:
            return _error(mid, HEADER_MISMATCH, "MCP-Protocol-Version header does not match params._meta")
        if headers.get("mcp-method") != method:
            return _error(mid, HEADER_MISMATCH, "Mcp-Method header does not match the request method")
        key = NAME_BEARING.get(method)
        if key and params.get(key) is not None and _header_value(headers.get("mcp-name")) != params.get(key):
            return _error(mid, HEADER_MISMATCH, f"Mcp-Name header does not match params.{key}")
    if not isinstance(version, str):
        return _error(mid, INVALID_PARAMS, "protocol version must be a string")
    if version not in MODERN_VERSIONS:
        return _error(mid, UNSUPPORTED_PROTOCOL_VERSION, f"Unsupported protocol version: {version}",
                      {"supported": list(MODERN_VERSIONS), "requested": version})
    if "id" not in message:  # the modern core protocol defines no client-to-server notifications
        return None
    if method == "server/discover":
        result = {"supportedVersions": list(MODERN_VERSIONS), "capabilities": CAPABILITIES,
                  "instructions": INSTRUCTIONS, "ttlMs": TOOLS_TTL_MS, "cacheScope": "public"}
    else:
        result, err = _dispatch(method, params, store, log, modern=True)
        if err:
            return _error(mid, *err)
    result = dict(result, resultType="complete")
    result["_meta"] = dict(result.get("_meta") or {}, **{META_SERVER_INFO: SERVER_INFO})
    return _result(mid, result)


def handle(message, store, log=None, headers=None):
    """Handle one JSON-RPC message. Returns a response dict, or None for notifications/responses.

    headers: the HTTP request headers with lowercase names, used to check the
    2026-07-28 routing headers against the body (None skips that check).
    """
    if not isinstance(message, dict) or message.get("jsonrpc") != "2.0":
        return _error(None, INVALID_REQUEST, "Invalid Request")
    method, mid = message.get("method"), message.get("id")
    if method is None and ("result" in message or "error" in message):
        return None                         # a response from the client; nothing to do
    if mid is not None and (isinstance(mid, bool) or not isinstance(mid, (str, int))):
        return _error(None, INVALID_REQUEST, "id must be a string or integer")
    if not isinstance(method, str):
        return _error(mid, INVALID_REQUEST, "method must be a string")
    is_notification = "id" not in message
    params = message.get("params")
    if params is None:
        params = {}
    if not isinstance(params, dict):
        return None if is_notification else _error(mid, INVALID_PARAMS, "params must be an object")

    if is_modern(message):
        return _handle_modern(message, method, mid, params, store, log, headers)
    if method == "server/discover":         # a discover without the envelope: let the client fall back
        return _error(mid, INVALID_PARAMS, f"server/discover requires params._meta[{META_VERSION!r}]")

    # Handshake era (2024-11-05 .. 2025-11-25).
    if method == "initialize":
        asked = params.get("protocolVersion")
        version = asked if asked in HANDSHAKE_VERSIONS else HANDSHAKE_VERSIONS[0]
        result = {"protocolVersion": version, "capabilities": CAPABILITIES,
                  "serverInfo": SERVER_INFO, "instructions": INSTRUCTIONS}
    elif method == "ping":
        result = {}
    elif method.startswith("notifications/"):
        return None
    else:
        result, err = _dispatch(method, params, store, log, modern=False)
        if err:
            return None if is_notification else _error(mid, *err)
    return None if is_notification else _result(mid, result)


def is_modern(message):
    params = message.get("params") if isinstance(message, dict) else None
    meta = params.get("_meta") if isinstance(params, dict) else None
    return isinstance(meta, dict) and META_VERSION in meta and message.get("method") != "initialize"


def http_status(message, response):
    """HTTP status for handle()'s response: modern-era errors map to 4xx, everything else is 200."""
    if isinstance(response, dict) and "error" in response and is_modern(message):
        return ERROR_HTTP_STATUS.get(response["error"]["code"], 200)
    return 200
