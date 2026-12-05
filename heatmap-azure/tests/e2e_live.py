"""Live end-to-end test of sign-in, the MCP connector and the site API.

Runs in GitHub Actions on main (see .github/workflows/heatmap-azure.yml), with
no person involved:

  1. the site's /api/config names the sign-in service and the MCP URL;
  2. the MCP URL answers 401 pointing at its protected-resource metadata, which
     names the sign-in service; the sign-in service's metadata and JWKS load;
  3. a client registers itself (as Claude, ChatGPT and Gemini do), and
     /authorize sends the browser to Google with PKCE (Google's own page is
     where the test stops: nobody types a password);
  4. the workflow's GitHub OIDC token buys short tokens for the test rider,
     used on /mcp (handshake, tools/list, list_rides, list_routes) and on the
     site API; a tampered token and a site token on /mcp are refused.

Usage: python heatmap-azure/tests/e2e_live.py https://<site host>
Needs ACTIONS_ID_TOKEN_REQUEST_URL / _TOKEN (a job with id-token: write).
Standard library only.
"""
import base64
import hashlib
import json
import os
import secrets
import sys
import urllib.error
import urllib.parse
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


_open = urllib.request.build_opener(NoRedirect).open


def http(method, url, body=None, headers=None, form=None):
    data = None
    headers = dict(headers or {})
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with _open(req, timeout=60) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def check(cond, what):
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        sys.exit(1)


def github_oidc(audience):
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"] + "&audience=" + urllib.parse.quote(audience, safe="")
    s, _, b = http("GET", url, headers={"Authorization": "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    check(s == 200, "GitHub OIDC token")
    return json.loads(b)["value"]


def mcp(url, token, method, params=None, mid=1):
    msg = {"jsonrpc": "2.0", "id": mid, "method": method}
    if params is not None:
        msg["params"] = params
    s, _, b = http("POST", url, body=msg, headers={"Authorization": f"Bearer {token}",
                                                  "Accept": "application/json, text/event-stream",
                                                  "MCP-Protocol-Version": "2025-06-18"})
    return s, (json.loads(b) if b else None)


def main(site):
    site = site.rstrip("/")
    s, _, b = http("GET", f"{site}/api/config")
    check(s == 200, f"{site}/api/config")
    cfg = json.loads(b)
    issuer, mcp_url, api_aud = cfg["issuer"], cfg["mcpUrl"], cfg["audience"]
    print(f"     issuer={issuer} mcp={mcp_url}")

    # -- discovery, as an AI app does it
    s, h, _ = http("POST", mcp_url, body={"jsonrpc": "2.0", "id": 1, "method": "initialize"})
    challenge = h.get("WWW-Authenticate", "")
    check(s == 401 and "resource_metadata=" in challenge, "MCP without a token: 401 + resource_metadata")
    prm_url = challenge.split('resource_metadata="', 1)[1].split('"', 1)[0]
    s, _, b = http("GET", prm_url)
    prm = json.loads(b)
    check(s == 200 and prm["resource"] == mcp_url and prm["authorization_servers"] == [issuer],
          "protected-resource metadata names the MCP URL and the sign-in service")
    s, _, b = http("GET", f"{issuer}/.well-known/oauth-authorization-server")
    meta = json.loads(b)
    check(s == 200 and meta["issuer"] == issuer and "S256" in meta["code_challenge_methods_supported"]
          and meta.get("registration_endpoint"), "authorization server metadata (PKCE, registration)")
    s, _, b = http("GET", meta["jwks_uri"])
    check(s == 200 and json.loads(b)["keys"], "JWKS has a signing key")

    # -- registration and the hop to Google
    s, _, b = http("POST", meta["registration_endpoint"],
                   body={"client_name": "e2e test", "redirect_uris": ["https://e2e.invalid/callback"],
                         "token_endpoint_auth_method": "none"})
    check(s == 201, "dynamic client registration")
    client_id = json.loads(b)["client_id"]
    verifier = secrets.token_urlsafe(48)
    chal = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    q = urllib.parse.urlencode({"response_type": "code", "client_id": client_id, "redirect_uri": "https://e2e.invalid/callback",
                                "code_challenge": chal, "code_challenge_method": "S256", "state": "xyz",
                                "resource": mcp_url, "scope": "rides:read offline_access"})
    s, h, _ = http("GET", f"{meta['authorization_endpoint']}?{q}")
    loc = h.get("Location", "")
    gq = urllib.parse.parse_qs(urllib.parse.urlsplit(loc).query)
    check(s == 302 and loc.startswith("https://accounts.google.com/") and gq.get("code_challenge_method") == ["S256"]
          and gq.get("redirect_uri") == [f"{issuer}/callback"], "authorize redirects to Google with PKCE")
    s, _, _ = http("GET", f"{meta['authorization_endpoint']}?" + q.replace("e2e.invalid", "evil.invalid"))
    check(s == 400, "authorize refuses an unregistered redirect_uri")
    s, _, _ = http("POST", meta["token_endpoint"], form={"grant_type": "authorization_code", "code": "nope",
                                                         "client_id": client_id, "redirect_uri": "https://e2e.invalid/callback",
                                                         "code_verifier": verifier})
    check(s == 400, "token endpoint refuses a made-up code")

    # -- test rider tokens from the GitHub OIDC token
    def e2e_token(resource):
        s, _, b = http("POST", meta["token_endpoint"], form={
            "grant_type": "client_credentials", "client_id": "github-e2e", "resource": resource,
            "client_assertion_type": "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
            "client_assertion": github_oidc(issuer)})
        check(s == 200, f"test-rider token for {resource}")
        return json.loads(b)["access_token"]

    mtok = e2e_token(mcp_url)
    s, r = mcp(mcp_url, mtok, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                                              "clientInfo": {"name": "e2e", "version": "1"}})
    check(s == 200 and r["result"]["serverInfo"], "MCP initialize")
    s, r = mcp(mcp_url, mtok, "tools/list", mid=2)
    names = {t["name"] for t in r["result"]["tools"]}
    check({"list_rides", "list_routes", "get_ride"} <= names, "MCP tools/list")
    s, r = mcp(mcp_url, mtok, "tools/call", {"name": "list_routes", "arguments": {}}, mid=3)
    check(s == 200 and not r["result"].get("isError"), "MCP list_routes")
    s, r = mcp(mcp_url, mtok, "tools/call", {"name": "list_rides", "arguments": {}}, mid=4)
    check(s == 200 and "result" in r, "MCP list_rides for the test rider")
    head, body, sig = mtok.split(".")
    s, _ = mcp(mcp_url, f"{head}.{body}.{sig[:-4]}AAAA", "tools/list", mid=5)
    check(s == 401, "MCP refuses a tampered token")

    atok = e2e_token(api_aud)
    s, _, b = http("GET", f"{site}/api/profile", headers={"X-Auth-Token": atok})
    check(s == 200, "site API answers the test rider")
    s, _ = mcp(mcp_url, atok, "tools/list", mid=6)
    check(s == 401, "MCP refuses a token minted for the site API")
    s, _, _ = http("GET", f"{site}/api/profile", headers={"X-Auth-Token": mtok})
    check(s in (401, 403), "site API refuses a token minted for MCP")
    print("all live checks passed")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.environ["SITE_URL"])
