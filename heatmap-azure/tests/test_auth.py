"""Tests for the sign-in service: the whole OAuth flow with a fake Google, end
to end into the MCP connector's token check. Run:
    pip install -r heatmap-azure/auth/requirements.txt -r heatmap-azure/mcp/requirements.txt
    python3 -m unittest discover -s heatmap-azure/tests
No Azure, Google or network: storage is in memory, tokens are signed locally.
"""
import base64
import hashlib
import json
import os
import sys
import time
import unittest
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "auth"))
sys.path.insert(0, os.path.join(HERE, "..", "mcp"))

import jwt  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import rsa  # noqa: E402

import mcp_auth  # noqa: E402
import oauth  # noqa: E402
from keys import Google, JwksCache, LocalSigner  # noqa: E402
from store import MemoryStore  # noqa: E402

ISSUER = "https://auth.example"
MCP = "https://mcp.example/mcp"
API = "https://site.example/api"
SITE = "https://site.example/"
UID = "a" * 32
GOOGLE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
SIGNING_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


class FakeGoogle:
    """Stands in for accounts.google.com: remembers the auth request, and
    `exchange` returns ID-token claims for whoever 'signed in'."""

    def __init__(self):
        self.person = {"sub": "g-123", "email": "Rider@Example.com", "email_verified": True}
        self.last = None

    def auth_url(self, redirect_uri, state, nonce, challenge):
        self.last = {"redirect_uri": redirect_uri, "state": state, "nonce": nonce, "challenge": challenge}
        return "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode(self.last)

    def exchange(self, code, redirect_uri, verifier):
        assert code == "google-code" and redirect_uri == f"{ISSUER}/callback"
        assert b64(hashlib.sha256(verifier.encode()).digest()) == self.last["challenge"]
        return dict(self.person, nonce=self.last["nonce"])


class FakeGitHub:
    def __init__(self):
        self.claims = {"job_workflow_ref": "o/r/.github/workflows/heatmap-azure.yml@refs/heads/main",
                       "ref": "refs/heads/main"}

    def verify(self, token, audience):
        if token != "gh-token" or audience != ISSUER:
            raise ValueError("bad")
        return self.claims


class Clock:
    def __init__(self):
        self.t = int(time.time())

    def __call__(self):
        return self.t


class Flow(unittest.TestCase):
    def setUp(self):
        self.cfg = oauth.Config(issuer=ISSUER, mcp_resource=MCP, api_audience=API, site_redirect_uris=(SITE,),
                                google_client_id="gid", google_client_secret="gsecret",
                                e2e_workflow_ref="o/r/.github/workflows/heatmap-azure.yml@refs/heads/main",
                                e2e_rider_uid="0" * 29 + "e2e")
        self.store, self.google, self.github, self.clock = MemoryStore(), FakeGoogle(), FakeGitHub(), Clock()
        self.signer = LocalSigner(SIGNING_KEY, kid="k1")
        self.srv = oauth.AuthServer(self.cfg, self.store, self.signer, self.google, self.github, clock=self.clock)
        self.store.put("riders", {"PartitionKey": "rider", "RowKey": "rider@example.com", "uid": UID})
        self.cookie = ""

    # ---------------------------------------------------------- helpers
    def req(self, method, path, query=None, form=None, body=None, headers=None):
        h = {"cookie": self.cookie} if self.cookie else {}
        h.update(headers or {})
        return oauth.Request(method, path, query or {}, form or {}, h, json.dumps(body).encode() if body else b"")

    def register(self, **over):
        meta = {"client_name": "Claude", "redirect_uris": ["https://claude.ai/api/mcp/auth_callback"]}
        meta.update(over)
        r = self.srv.register(self.req("POST", "register", body=meta))
        return r, json.loads(r.body)

    def pkce(self):
        v = "v" * 50
        return v, b64(hashlib.sha256(v.encode()).digest())

    def authorize(self, client_id, redirect_uri, challenge, **over):
        q = {"response_type": "code", "client_id": client_id, "redirect_uri": redirect_uri, "state": "st",
             "code_challenge": challenge, "code_challenge_method": "S256"}
        q.update(over)
        r = self.srv.authorize(self.req("GET", "authorize", query=q))
        if "Set-Cookie" in r.headers:
            self.cookie = r.headers["Set-Cookie"].split(";")[0]
        return r

    def google_returns(self):
        return self.srv.callback(self.req("GET", "callback", query={"state": self.google.last["state"],
                                                                     "code": "google-code"}))

    def params(self, resp):
        self.assertEqual(resp.status, 302, resp.body[:300])
        return dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(resp.headers["Location"]).query))

    def allow(self, consent_page, decision="allow"):
        login = consent_page.body.split('name="login" value="')[1].split('"')[0]
        csrf = consent_page.body.split('name="csrf" value="')[1].split('"')[0]
        return self.srv.consent(self.req("POST", "consent", form={"login": login, "csrf": csrf, "decision": decision}))

    def token(self, **form):
        r = self.srv.token(self.req("POST", "token", form=form))
        return r.status, json.loads(r.body)

    def mcp_check(self, access):
        keys = {k["kid"]: jwt.PyJWK(k) for k in self.signer.public_jwks()}

        class Jwk:
            def get_signing_key_from_jwt(self, token):
                return keys[jwt.get_unverified_header(token)["kid"]]
        cfg = {"issuer": ISSUER, "resource": MCP, "audiences": [MCP], "scope": "rides:read"}
        return mcp_auth.verify(f"Bearer {access}", cfg, Jwk())

    def connect_ai_app(self):
        _, client = self.register()
        verifier, challenge = self.pkce()
        redirect = client["redirect_uris"][0]
        r = self.authorize(client["client_id"], redirect, challenge, resource=MCP)
        self.assertTrue(r.headers["Location"].startswith("https://accounts.google.com/"))
        page = self.google_returns()
        self.assertEqual(page.status, 200)
        self.assertIn("Claude", page.body)
        self.assertIn("claude.ai", page.body)
        p = self.params(self.allow(page))
        self.assertEqual((p["state"], p["iss"]), ("st", ISSUER))
        status, tok = self.token(grant_type="authorization_code", code=p["code"], client_id=client["client_id"],
                                 redirect_uri=redirect, code_verifier=verifier, resource=MCP)
        self.assertEqual(status, 200, tok)
        return client, tok

    # ---------------------------------------------------------- the flows
    def test_ai_app_full_flow_into_mcp(self):
        client, tok = self.connect_ai_app()
        self.assertEqual(self.mcp_check(tok["access_token"]), UID)      # same storage id as before: no migration
        self.assertEqual(tok["scope"], "rides:read")
        claims = jwt.decode(tok["access_token"], options={"verify_signature": False})
        self.assertEqual((claims["aud"], claims["iss"], claims["email"]), (MCP, ISSUER, "rider@example.com"))
        # The invitation is now bound to that Google account.
        self.assertEqual(self.store.get("riders", "rider", "rider@example.com")["googleSub"], "g-123")
        # Refresh rotates.
        self.clock.t += 10
        status, tok2 = self.token(grant_type="refresh_token", refresh_token=tok["refresh_token"],
                                  client_id=client["client_id"])
        self.assertEqual(status, 200)
        self.assertNotEqual(tok2["refresh_token"], tok["refresh_token"])
        self.assertEqual(self.mcp_check(tok2["access_token"]), UID)

    def test_site_flow_has_no_consent_and_only_gets_api_tokens(self):
        verifier, challenge = self.pkce()
        self.authorize("heatmap-site", SITE, challenge, resource=API)
        p = self.params(self.google_returns())          # straight back to the site
        status, tok = self.token(grant_type="authorization_code", code=p["code"], client_id="heatmap-site",
                                 redirect_uri=SITE, code_verifier=verifier)
        self.assertEqual(status, 200)
        claims = jwt.decode(tok["access_token"], options={"verify_signature": False})
        self.assertEqual((claims["aud"], claims["scope"], claims["sub"]), (API, "heatmap", UID))
        with self.assertRaises(mcp_auth.AuthError):
            self.mcp_check(tok["access_token"])          # a site token is useless on /mcp
        r = self.authorize("heatmap-site", SITE, challenge, resource=MCP)
        self.assertEqual(self.params(r)["error"], "invalid_target")

    def test_ai_apps_cannot_get_site_api_tokens(self):
        _, client = self.register()
        _, challenge = self.pkce()
        r = self.authorize(client["client_id"], client["redirect_uris"][0], challenge, resource=API)
        self.assertEqual(self.params(r)["error"], "invalid_target")

    def test_not_invited(self):
        self.google.person = {"sub": "g-999", "email": "stranger@example.com", "email_verified": True}
        _, client = self.register()
        _, challenge = self.pkce()
        self.authorize(client["client_id"], client["redirect_uris"][0], challenge)
        r = self.google_returns()
        self.assertEqual(r.status, 403)
        self.assertIn("isn't on the rider list", r.body)

    def test_unverified_email_and_other_google_account(self):
        _, client = self.register()
        _, challenge = self.pkce()
        self.google.person = {"sub": "g-123", "email": "rider@example.com", "email_verified": False}
        self.authorize(client["client_id"], client["redirect_uris"][0], challenge)
        self.assertEqual(self.google_returns().status, 403)
        # Bound to g-123; another Google account with the same address is refused.
        self.store.put("riders", {"PartitionKey": "rider", "RowKey": "rider@example.com", "uid": UID, "googleSub": "g-123"})
        self.google.person = {"sub": "g-other", "email": "rider@example.com", "email_verified": True}
        self.authorize(client["client_id"], client["redirect_uris"][0], challenge)
        self.assertEqual(self.google_returns().status, 403)

    def test_login_link_from_another_browser_is_refused(self):
        _, client = self.register()
        _, challenge = self.pkce()
        self.authorize(client["client_id"], client["redirect_uris"][0], challenge)
        self.cookie = "__Host-hm-browser=" + "x" * 32               # the victim's browser
        r = self.google_returns()
        self.assertEqual(r.status, 400)
        self.assertIn("started somewhere else", r.body)

    def test_consent_needs_csrf_and_cancel_goes_back(self):
        _, client = self.register()
        _, challenge = self.pkce()
        self.authorize(client["client_id"], client["redirect_uris"][0], challenge)
        page = self.google_returns()
        login = page.body.split('name="login" value="')[1].split('"')[0]
        r = self.srv.consent(self.req("POST", "consent", form={"login": login, "csrf": "wrong", "decision": "allow"}))
        self.assertEqual(r.status, 400)
        self.assertEqual(self.params(self.allow(page, "deny"))["error"], "access_denied")
        self.assertEqual(self.allow(page).status, 400)               # the login is gone

    def test_code_rules(self):
        _, client = self.register()
        verifier, challenge = self.pkce()
        redirect = client["redirect_uris"][0]
        self.authorize(client["client_id"], redirect, challenge)
        code = self.params(self.allow(self.google_returns()))["code"]
        base = dict(grant_type="authorization_code", code=code, client_id=client["client_id"], redirect_uri=redirect)
        self.assertEqual(self.token(**base, code_verifier="w" * 50)[0], 400)  # wrong verifier burns the code
        self.assertEqual(self.token(**base, code_verifier=verifier)[0], 400)  # single use

        self.authorize(client["client_id"], redirect, challenge)
        code = self.params(self.allow(self.google_returns()))["code"]
        self.clock.t += oauth.CODE_TTL + 1
        self.assertEqual(self.token(**dict(base, code=code), code_verifier=verifier)[0], 400)  # expired

    def test_authorize_validation(self):
        _, client = self.register()
        _, challenge = self.pkce()
        cid, redirect = client["client_id"], client["redirect_uris"][0]
        self.assertEqual(self.authorize("nope", redirect, challenge).status, 400)
        self.assertEqual(self.authorize(cid, "https://evil.example/cb", challenge).status, 400)
        self.assertEqual(self.params(self.authorize(cid, redirect, challenge, code_challenge_method="plain"))["error"],
                         "invalid_request")
        self.assertEqual(self.params(self.authorize(cid, redirect, "short"))["error"], "invalid_request")
        self.cfg.google_client_secret = "@Microsoft.KeyVault(VaultName=x;SecretName=y)"   # unresolved reference
        self.assertEqual(self.authorize(cid, redirect, challenge).status, 503)

    def test_registration_rules(self):
        self.assertEqual(self.register(redirect_uris=["http://evil.example/cb"])[0].status, 400)
        self.assertEqual(self.register(redirect_uris=["https://a.example/cb#frag"])[0].status, 400)
        self.assertEqual(self.register(redirect_uris=[])[0].status, 400)
        self.assertEqual(self.register(redirect_uris=[f"https://a.example/{i}" for i in range(11)])[0].status, 400)
        self.assertEqual(self.register(grant_types=["client_credentials"])[0].status, 400)
        r, c = self.register(redirect_uris=["http://localhost:3334/callback"], client_name="Claude\x00 Code")
        self.assertEqual((r.status, c["client_name"]), (201, "Claude Code"))
        # Loopback redirects may change port (RFC 8252).
        _, challenge = self.pkce()
        self.assertEqual(self.authorize(c["client_id"], "http://localhost:51234/callback", challenge).status, 302)
        self.assertEqual(self.authorize(c["client_id"], "http://localhost:51234/other", challenge).status, 400)

    def test_register_accepts_geminis_six_redirects(self):
        # The Gemini app registers six callbacks at once; a cap of 5 made it give up on DCR.
        uris = [f"https://gemini.example/cb{i}" for i in range(6)]
        r, c = self.register(redirect_uris=uris, client_name="Gemini")
        self.assertEqual((r.status, c["redirect_uris"]), (201, uris))

    def test_confidential_client_needs_its_secret(self):
        _, client = self.register(token_endpoint_auth_method="client_secret_post")
        verifier, challenge = self.pkce()
        redirect = client["redirect_uris"][0]
        self.authorize(client["client_id"], redirect, challenge)
        code = self.params(self.allow(self.google_returns()))["code"]
        base = dict(grant_type="authorization_code", code=code, client_id=client["client_id"],
                    redirect_uri=redirect, code_verifier=verifier)
        self.assertEqual(self.token(**base)[0], 401)
        basic = base64.b64encode(f"{client['client_id']}:{client['client_secret']}".encode()).decode()
        r = self.srv.token(self.req("POST", "token", form=base, headers={"authorization": f"Basic {basic}"}))
        self.assertEqual(r.status, 200)

    def test_refresh_reuse_revokes_the_family(self):
        client, tok = self.connect_ai_app()
        cid = client["client_id"]
        status, tok2 = self.token(grant_type="refresh_token", refresh_token=tok["refresh_token"], client_id=cid)
        self.assertEqual(status, 200)
        # Replayed within the grace window (two tabs racing): refused, family survives.
        self.assertEqual(self.token(grant_type="refresh_token", refresh_token=tok["refresh_token"], client_id=cid)[0], 400)
        status, tok3 = self.token(grant_type="refresh_token", refresh_token=tok2["refresh_token"], client_id=cid)
        self.assertEqual(status, 200)
        # Replayed much later: treated as stolen, the whole family is revoked.
        self.clock.t += oauth.REUSE_GRACE + 5
        self.assertEqual(self.token(grant_type="refresh_token", refresh_token=tok["refresh_token"], client_id=cid)[0], 400)
        self.assertEqual(self.token(grant_type="refresh_token", refresh_token=tok3["refresh_token"], client_id=cid)[0], 400)

    def test_removing_a_rider_stops_refresh(self):
        client, tok = self.connect_ai_app()
        self.store.delete("riders", "rider", "rider@example.com")
        self.assertEqual(self.token(grant_type="refresh_token", refresh_token=tok["refresh_token"],
                                    client_id=client["client_id"])[0], 400)

    def test_revoke(self):
        client, tok = self.connect_ai_app()
        r = self.srv.revoke(self.req("POST", "revoke", form={"token": tok["refresh_token"], "client_id": client["client_id"]}))
        self.assertEqual(r.status, 200)
        self.assertEqual(self.token(grant_type="refresh_token", refresh_token=tok["refresh_token"],
                                    client_id=client["client_id"])[0], 400)

    def test_e2e_client(self):
        form = {"grant_type": "client_credentials", "client_id": "github-e2e", "resource": MCP,
                "client_assertion_type": oauth.JWT_BEARER, "client_assertion": "gh-token"}
        status, tok = self.token(**form)
        self.assertEqual(status, 200, tok)
        self.assertEqual(self.mcp_check(tok["access_token"]), "0" * 29 + "e2e")
        self.assertNotIn("refresh_token", tok)
        self.assertEqual(self.token(**dict(form, client_assertion="forged"))[0], 401)
        self.assertEqual(self.token(**dict(form, resource="https://other.example"))[0], 400)
        self.github.claims = dict(self.github.claims, job_workflow_ref="o/r/.github/workflows/heatmap-azure.yml@refs/heads/pr")
        self.assertEqual(self.token(**form)[0], 401)                 # only main
        self.cfg.e2e_workflow_ref = ""
        self.assertEqual(self.token(**form)[0], 400)                 # off unless configured

    def test_cleanup(self):
        self.register()
        client, _ = self.connect_ai_app()
        self.clock.t += 2 * 86400
        self.srv.cleanup()
        clients = [r["RowKey"] for r in self.store.list("oauth", "client")]
        self.assertEqual(clients, [client["client_id"]])             # the used one stays
        self.assertEqual(self.store.list("oauth", "code"), [])

    def test_metadata_and_jwks(self):
        m = self.srv.metadata()
        self.assertEqual(m["issuer"], ISSUER)
        self.assertEqual(m["code_challenge_methods_supported"], ["S256"])
        keys = json.loads(self.srv.jwks().body)["keys"]
        self.assertEqual(keys[0]["kid"], "k1")


class GoogleIdToken(unittest.TestCase):
    """The real Google adapter, with Google's HTTP replaced: ID token checks."""

    def setUp(self):
        from jwt.algorithms import RSAAlgorithm
        jwk = json.loads(RSAAlgorithm.to_jwk(GOOGLE_KEY.public_key()))
        jwk.update(kid="g1", use="sig", alg="RS256")
        self.jwks = JwksCache("x", fetch=lambda: {"keys": [jwk]})

    def google(self, claims, key=GOOGLE_KEY):
        now = int(time.time())
        base = {"iss": "https://accounts.google.com", "aud": "gid", "sub": "1", "iat": now, "exp": now + 300,
                "email": "a@b.c", "email_verified": True, "nonce": "n"}
        base.update(claims)
        tok = jwt.encode(base, key, algorithm="RS256", headers={"kid": "g1"})
        return Google("gid", "secret", jwks=self.jwks, post=lambda url, form: {"id_token": tok})

    def test_accepts_google(self):
        self.assertEqual(self.google({}).exchange("c", "r", "v")["email"], "a@b.c")

    def test_rejects(self):
        other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        for g in (self.google({"aud": "someone-else"}), self.google({"iss": "https://evil"}),
                  self.google({"exp": int(time.time()) - 600}), self.google({}, key=other)):
            with self.assertRaises(jwt.PyJWTError):
                g.exchange("c", "r", "v")

    def test_auth_url(self):
        q = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(
            self.google({}).auth_url("https://a/callback", "s", "n", "c")).query))
        self.assertEqual((q["scope"], q["code_challenge_method"], q["prompt"]), ("openid email", "S256", "select_account"))


class FunctionAdapter(unittest.TestCase):
    def test_request_parsing(self):
        import importlib.util
        import azure.functions as func
        spec = importlib.util.spec_from_file_location("auth_function_app", os.path.join(HERE, "..", "auth", "function_app.py"))
        function_app = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(function_app)      # mcp/ has a function_app.py too
        req = func.HttpRequest("POST", "https://auth.example/token?a=1&a=2", body=b"grant_type=x&code=1&code=2",
                               headers={"Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
                                        "Cookie": "__Host-hm-browser=abc"})
        r = function_app._request(req, "token")
        self.assertEqual((r.form, r.query), ({"grant_type": "x", "code": "1"}, {"a": "1"}))
        self.assertEqual(r.cookie("__Host-hm-browser"), "abc")
        resp = function_app._http(oauth.Response(302, "", {"Location": "https://x"}))
        self.assertEqual((resp.status_code, resp.headers["Location"]), (302, "https://x"))


if __name__ == "__main__":
    unittest.main()
