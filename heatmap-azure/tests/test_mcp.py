"""Tests for the MCP connector (protocol, tools, token checks). Run:
    pip install -r heatmap-azure/mcp/requirements.txt
    python3 -m unittest discover -s heatmap-azure/tests
No Azure services needed: storage is faked and tokens are signed with a local key.
"""
import json
import os
import sys
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "mcp"))

import jwt  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import rsa  # noqa: E402

import mcp_auth  # noqa: E402
import mcp_server  # noqa: E402

RIDES = [
    {"id": "300", "name": "Gravel loop Elora", "date": "2026-11-02", "km": 82.4, "start": "2026-11-02T08:10:00",
     "moving_s": 12600, "elev_gain_m": 640, "avg_kmh": 23.5, "location": "Elora"},
    {"id": "200", "name": "Commute", "date": "2026-06-15", "km": 12.1, "moving_s": 2400, "elev_gain_m": 40},
    {"id": "100", "name": "Old ride", "date": "2025-07-01", "km": 150.0},
]
TRACK = [[-80.43 + i * 0.001, 43.68 + (i % 7) * 0.0005] for i in range(500)] + [[-80.43, 43.68]]


class FakeStore:
    def rides(self):
        return RIDES

    def track(self, rid):
        return TRACK if rid == "300" else None

    def heatmap_stats(self, year):
        return {"unique_km": 90, "repeat_km": 10, "max_count": 4, "updated_at": "2026-12-04T11:00:00+00:00"}

    def current_year(self):
        return "2026"


def rpc(method, params=None, mid=1):
    msg = {"jsonrpc": "2.0", "method": method, "id": mid}
    if params is not None:
        msg["params"] = params
    return mcp_server.handle(msg, FakeStore())


def call(name, **args):
    res = rpc("tools/call", {"name": name, "arguments": args})["result"]
    return res, res.get("structuredContent")


class Protocol(unittest.TestCase):
    def test_initialize_negotiates_version(self):
        r = rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                               "clientInfo": {"name": "t", "version": "1"}})["result"]
        self.assertEqual(r["protocolVersion"], "2025-06-18")
        self.assertIn("tools", r["capabilities"])
        r = rpc("initialize", {"protocolVersion": "1999-01-01"})["result"]
        self.assertEqual(r["protocolVersion"], "2025-11-25")

    def test_notification_has_no_response(self):
        self.assertIsNone(mcp_server.handle({"jsonrpc": "2.0", "method": "notifications/initialized"}, FakeStore()))

    def test_unknown_method_and_tool(self):
        self.assertEqual(rpc("nope")["error"]["code"], -32601)
        self.assertEqual(rpc("tools/call", {"name": "nope"})["error"]["code"], -32602)

    def test_tools_are_read_only(self):
        tools = rpc("tools/list")["result"]["tools"]
        self.assertEqual({t["name"] for t in tools},
                         {"list_rides", "get_ride", "ride_stats", "list_routes", "get_route"})
        for t in tools:
            self.assertTrue(t["annotations"]["readOnlyHint"])
            self.assertFalse(t["annotations"]["destructiveHint"])
            self.assertEqual(t["inputSchema"]["type"], "object")


MODERN_META = {"io.modelcontextprotocol/protocolVersion": "2026-07-28",
               "io.modelcontextprotocol/clientCapabilities": {},
               "io.modelcontextprotocol/clientInfo": {"name": "t", "version": "1"}}


def modern(method, params=None, headers="auto", version="2026-07-28", mid=7):
    p = dict(params or {})
    p["_meta"] = dict(MODERN_META, **{"io.modelcontextprotocol/protocolVersion": version})
    msg = {"jsonrpc": "2.0", "id": mid, "method": method, "params": p}
    if headers == "auto":
        headers = {"mcp-protocol-version": version, "mcp-method": method}
        if method == "tools/call":
            headers["mcp-name"] = p.get("name")
    return msg, mcp_server.handle(msg, FakeStore(), headers=headers)


class ModernProtocol(unittest.TestCase):
    """Protocol 2026-07-28: no handshake, per-request _meta envelope, routing headers."""

    def test_discover(self):
        msg, r = modern("server/discover")
        res = r["result"]
        self.assertEqual(res["supportedVersions"], ["2026-07-28"])
        self.assertEqual(res["resultType"], "complete")
        self.assertIn("tools", res["capabilities"])
        self.assertEqual(res["_meta"]["io.modelcontextprotocol/serverInfo"]["name"], "bikepacking-rides")
        self.assertEqual(mcp_server.http_status(msg, r), 200)

    def test_tools_without_initialize(self):
        _, r = modern("tools/list")
        self.assertEqual(r["result"]["resultType"], "complete")
        self.assertEqual(r["result"]["cacheScope"], "public")
        self.assertGreater(r["result"]["ttlMs"], 0)
        _, r = modern("tools/call", {"name": "list_rides", "arguments": {"year": 2026}})
        self.assertEqual(r["result"]["structuredContent"]["total"], 2)
        self.assertEqual(r["result"]["resultType"], "complete")

    def test_base64_name_header(self):
        import base64
        msg = {"name": "list_routes", "arguments": {}}
        enc = "=?base64?" + base64.b64encode(b"list_routes").decode() + "?="
        _, r = modern("tools/call", msg, headers={"mcp-protocol-version": "2026-07-28",
                                                  "mcp-method": "tools/call", "mcp-name": enc})
        self.assertIn("result", r)

    def test_rejections(self):
        msg, r = modern("server/discover", version="2027-01-01")
        self.assertEqual(r["error"]["code"], -32022)
        self.assertEqual(r["error"]["data"], {"supported": ["2026-07-28"], "requested": "2027-01-01"})
        self.assertEqual(mcp_server.http_status(msg, r), 400)
        _, r = modern("tools/call", {"name": "list_rides"},
                      headers={"mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "get_ride"})
        self.assertEqual(r["error"]["code"], -32020)
        _, r = modern("tools/list", headers={"mcp-protocol-version": "2025-11-25", "mcp-method": "tools/list"})
        self.assertEqual(r["error"]["code"], -32020)
        msg, r = modern("ping")
        self.assertEqual(r["error"]["code"], -32601)
        self.assertEqual(mcp_server.http_status(msg, r), 404)
        # discover without an envelope is an error, so auto-negotiating clients fall back to initialize
        self.assertEqual(rpc("server/discover")["error"]["code"], -32602)


class Validation(unittest.TestCase):
    def test_malformed_jsonrpc_is_an_error_not_a_crash(self):
        for msg in ({"jsonrpc": "2.0", "id": 1, "method": 5},
                    {"jsonrpc": "2.0", "id": 1, "method": ["tools/list"]},
                    {"jsonrpc": "2.0", "id": {"x": 1}, "method": "tools/list"},
                    {"jsonrpc": "2.0", "id": 1}):
            r = mcp_server.handle(msg, FakeStore())
            self.assertEqual(r["error"]["code"], -32600, msg)
        r = rpc("tools/call", {"name": ["list_rides"]})
        self.assertEqual(r["error"]["code"], -32602)
        msg, r = modern("tools/call", {"name": {"a": 1}},
                        headers={"mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "x"})
        self.assertEqual(r["error"]["code"], -32020)

    def test_wrong_argument_types_are_tool_errors(self):
        for name, args in (("list_rides", {"sort": ["date_desc"]}), ("list_rides", {"query": {"a": 1}}),
                           ("list_routes", {"region": 3}), ("get_route", {"route_id": "manitoba", "waypoint_type": []}),
                           ("get_route", {"route_id": ["manitoba"]}), ("get_ride", {"ride_id": None}),
                           ("ride_stats", {"year": "2026\n"}), ("ride_stats", {"year": [2026]}),
                           ("list_rides", {"from_date": "2026-01-01\n"}),
                           ("get_ride", {"ride_id": "300", "include_track": "yes"})):
            res, _ = call(name, **args)
            self.assertTrue(res.get("isError"), (name, args))

    def test_store_refuses_bad_paths(self):
        from ride_store import RideStore
        with self.assertRaises(ValueError):
            RideStore("../other")
        st = RideStore("a" * 32, blobs=object())
        for bad in ("../x", "1/2", "300\n"):
            with self.assertRaises(ValueError):
                st.track(bad)
        with self.assertRaises(ValueError):
            st.heatmap_stats("2026\n")


class Rides(unittest.TestCase):
    def test_list_filters_and_totals(self):
        _, d = call("list_rides", year=2026)
        self.assertEqual(d["total"], 2)
        self.assertEqual(d["rides"][0]["id"], "300")
        self.assertEqual(d["totals"]["distance_km"], 94.5)
        _, d = call("list_rides", query="elora")
        self.assertEqual([r["id"] for r in d["rides"]], ["300"])
        _, d = call("list_rides", sort="distance_desc", limit=1)
        self.assertEqual(d["rides"][0]["id"], "100")
        self.assertEqual(d["next_offset"], 1)
        _, d = call("list_rides", from_date="2026-01-01", to_date="2026-06-30")
        self.assertEqual([r["id"] for r in d["rides"]], ["200"])

    def test_bad_input_is_tool_error(self):
        res, _ = call("list_rides", from_date="yesterday")
        self.assertTrue(res["isError"])
        res, _ = call("get_ride", ride_id="../../etc")
        self.assertTrue(res["isError"])

    def test_get_ride_with_track(self):
        _, d = call("get_ride", ride_id="300", include_track=True, max_points=50)
        self.assertEqual(d["moving_time_s"], 12600)
        self.assertTrue(d["gps"]["loop"])
        self.assertLessEqual(len(d["track"]), 50)
        _, d = call("get_ride", ride_id="200")
        self.assertIsNone(d["gps"])

    def test_stats(self):
        _, d = call("ride_stats")
        self.assertEqual(d["period"], "2026")
        self.assertEqual(d["totals"]["rides"], 2)
        self.assertEqual([m["period"] for m in d["by_month"]], ["2026-06", "2026-11"])
        self.assertEqual(d["longest_ride"]["id"], "300")
        self.assertEqual(d["roads"]["unique_km"], 90)
        _, d = call("ride_stats", year="all")
        self.assertEqual([y["period"] for y in d["by_year"]], ["2025", "2026"])
        self.assertEqual(d["totals"]["elevation_gain_rides_counted"], 2)


class Routes(unittest.TestCase):
    def test_catalog(self):
        _, d = call("list_routes", region="bc")
        self.assertEqual({r["id"] for r in d["routes"]}, {"bc_part_one", "bc_part_two"})
        self.assertTrue(d["routes"][0]["links"]["gpx"].endswith(".gpx"))

    def test_get_route(self):
        _, d = call("get_route", route_id="manitoba", waypoint_type="danger", include_track=True, max_points=100)
        self.assertEqual(d["distance_km"], 849.7)
        self.assertTrue(d["waypoint_list"])
        self.assertTrue(all("danger" in (w.get("type") or "") or "danger" in w["name"].lower()
                            for w in d["waypoint_list"]))
        self.assertLessEqual(len(d["track"]), 100)
        res, _ = call("get_route", route_id="index")
        self.assertTrue(res["isError"])


class FakeJwk:
    def __init__(self, key):
        self.key = key

    def get_signing_key_from_jwt(self, token):
        return self


class Auth(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        cls.jwk = FakeJwk(cls.key.public_key())
        cls.cfg = {"domain": "t.us.auth0.com", "resource": "https://f.example/mcp",
                   "audiences": ["https://f.example/mcp"], "roles_claim": "https://ride-heatmap/roles",
                   "role": "rider", "scope": "rides:read"}

    def token(self, **over):
        claims = {"iss": "https://t.us.auth0.com/", "sub": "auth0|abc",
                  "aud": ["https://f.example/mcp", "https://t.us.auth0.com/userinfo"],
                  "exp": int(time.time()) + 600, "https://ride-heatmap/roles": ["rider"],
                  "scope": "openid rides:read offline_access"}
        claims.update(over)
        return "Bearer " + jwt.encode(claims, self.key, algorithm="RS256")

    def test_valid_token_maps_to_heatmap_uid(self):
        uid = mcp_auth.verify(self.token(), self.cfg, self.jwk)
        import hashlib
        self.assertEqual(uid, hashlib.sha256(b"auth0:auth0|abc").hexdigest()[:32])

    def test_rejections(self):
        cases = [(None, 401), ("Basic xyz", 401), (self.token(aud="https://ride-heatmap-api"), 401),
                 (self.token(iss="https://evil/"), 401), (self.token(exp=int(time.time()) - 600), 401),
                 (self.token(**{"https://ride-heatmap/roles": []}), 403),
                 (self.token(scope="openid"), 403), (self.token(sub=""), 401)]
        for header, status in cases:
            with self.assertRaises(mcp_auth.AuthError) as cm:
                mcp_auth.verify(header, self.cfg, self.jwk)
            self.assertEqual(cm.exception.status, status, header)

    def test_metadata_and_challenge(self):
        prm = mcp_auth.protected_resource_metadata(self.cfg)
        self.assertEqual(prm["resource"], "https://f.example/mcp")
        self.assertEqual(prm["authorization_servers"], ["https://t.us.auth0.com/"])
        self.assertIn("rides:read", prm["scopes_supported"])
        h = mcp_auth.www_authenticate(self.cfg, "https://f.example/oauth-protected-resource")
        self.assertEqual(h, 'Bearer resource_metadata="https://f.example/oauth-protected-resource", scope="rides:read"')

    def test_scope_vs_role_errors(self):
        with self.assertRaises(mcp_auth.AuthError) as cm:
            mcp_auth.verify(self.token(scope="openid"), self.cfg, self.jwk)
        self.assertEqual(cm.exception.error, "insufficient_scope")
        with self.assertRaises(mcp_auth.AuthError) as cm:
            mcp_auth.verify(self.token(**{"https://ride-heatmap/roles": ["guest"]}), self.cfg, self.jwk)
        self.assertIsNone(cm.exception.error)   # re-consenting can't add a role, so no challenge

    def test_blank_settings_fail_closed(self):
        env = {"AUTH0_DOMAIN": "t.us.auth0.com", "MCP_RESOURCE_URL": "https://f.example/mcp/",
               "MCP_REQUIRED_ROLE": "  ", "MCP_REQUIRED_SCOPE": "", "AUTH0_ROLES_CLAIM": ""}
        old = {k: os.environ.get(k) for k in env}
        os.environ.update(env)
        try:
            cfg = mcp_auth.config()
        finally:
            for k, v in old.items():
                os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)
        self.assertEqual((cfg["role"], cfg["scope"], cfg["roles_claim"]),
                         ("rider", "rides:read", "https://ride-heatmap/roles"))
        self.assertEqual(cfg["resource"], "https://f.example/mcp")


class Jwks(unittest.TestCase):
    def setUp(self):
        from jwt.algorithms import RSAAlgorithm
        self.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        jwk = json.loads(RSAAlgorithm.to_jwk(self.key.public_key()))
        jwk.update(kid="k1", use="sig", alg="RS256")
        self.calls, self.now = 0, 1000.0

        def fetch():
            self.calls += 1
            return {"keys": [jwk]}
        self.cache = mcp_auth.JwksCache("https://t/jwks", fetch=fetch, clock=lambda: self.now)

    def tok(self, kid):
        return jwt.encode({"sub": "x"}, self.key, algorithm="RS256", headers={"kid": kid})

    def test_unknown_kids_cannot_force_refetches(self):
        self.assertIsNotNone(self.cache.get_signing_key_from_jwt(self.tok("k1")))
        self.assertEqual(self.calls, 1)
        for i in range(50):
            with self.assertRaises(jwt.InvalidTokenError):
                self.cache.get_signing_key_from_jwt(self.tok(f"random-{i}"))
        self.assertEqual(self.calls, 1)          # inside the cooldown: no outbound calls
        self.now += mcp_auth.JWKS_COOLDOWN_S + 1
        with self.assertRaises(jwt.InvalidTokenError):
            self.cache.get_signing_key_from_jwt(self.tok("rotated"))
        self.assertEqual(self.calls, 2)          # one refetch per cooldown period
        self.cache.get_signing_key_from_jwt(self.tok("k1"))
        self.assertEqual(self.calls, 2)


if __name__ == "__main__":
    unittest.main()
