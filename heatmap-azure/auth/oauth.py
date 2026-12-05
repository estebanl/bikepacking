"""A small OAuth 2.1 authorization server whose only login is Google.

It exists because the AI apps (Claude, ChatGPT, Gemini) register themselves
as OAuth clients (RFC 7591 Dynamic Client Registration), which Google's own
OAuth server doesn't allow. Everything else is delegated: this server never
sees a password, it sends the person to Google, checks the verified email
against the `riders` allow-list, and issues its own short-lived JWT access
tokens (RS256, key in Key Vault) plus rotating refresh tokens.

Clients:
  - the heatmap site, first-party, pre-registered (no consent screen), may only
    get tokens for the site API;
  - AI apps, registered through /register, may only get tokens for the MCP
    connector, after a consent screen that names the app and where it sends
    the code;
  - the live end-to-end test (client_credentials), authenticated by a GitHub
    Actions OIDC token from this repository's main branch, for a test rider.

This module has no Azure Functions dependency: function_app.py adapts HTTP
requests to `Request` and `Response`, so tests can drive the whole flow.
"""
import base64
import hashlib
import hmac
import html
import json
import re
import secrets
import time
import urllib.parse
from dataclasses import dataclass, field

ACCESS_TTL = 3600                 # access tokens: one hour
REFRESH_TTL = 30 * 86400          # refresh tokens rotate; an unused one lasts 30 days
FAMILY_TTL = 180 * 86400          # after six months the rider signs in with Google again
CODE_TTL = 120
LOGIN_TTL = 600                   # time to get through Google and the consent screen
REUSE_GRACE = 60                  # a refresh token replayed within this window is refused, not treated as theft
BROWSER_COOKIE = "__Host-hm-browser"

SITE_SCOPE = "heatmap"
MCP_SCOPE = "rides:read"
E2E_CLIENT_ID = "github-e2e"
UID_RE = re.compile(r"^[0-9a-f]{32}$")
EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,255}$")
LOOPBACK = {"localhost", "127.0.0.1", "[::1]"}
JWT_BEARER = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"


@dataclass
class Request:
    method: str
    path: str
    query: dict = field(default_factory=dict)
    form: dict = field(default_factory=dict)
    headers: dict = field(default_factory=dict)      # lower-case names
    body: bytes = b""

    def cookie(self, name):
        for part in self.headers.get("cookie", "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == name:
                return v
        return None


@dataclass
class Response:
    status: int
    body: str = ""
    headers: dict = field(default_factory=dict)


@dataclass
class Config:
    issuer: str                     # https://<auth host>, no trailing slash
    mcp_resource: str               # the MCP connector URL (token audience)
    api_audience: str               # the site API audience
    site_client_id: str = "heatmap-site"
    site_redirect_uris: tuple = ()
    google_client_id: str = ""
    google_client_secret: str = ""
    e2e_workflow_ref: str = ""      # owner/repo/.github/workflows/x.yml@refs/heads/main
    e2e_rider_uid: str = ""

    @property
    def google_ready(self):
        return bool(self.google_client_id and self.google_client_secret
                    and not self.google_client_secret.startswith("@Microsoft.KeyVault"))


class Conflict(Exception):
    """Insert of an existing row, or an etag that no longer matches."""


def _now():
    return int(time.time())


def _hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _norm(url):
    return (url or "").strip().rstrip("/")


def _json(status, obj, extra=None):
    h = {"Content-Type": "application/json", "Cache-Control": "no-store"}
    h.update(extra or {})
    return Response(status, json.dumps(obj), h)


def _oauth_error(status, error, description=""):
    body = {"error": error}
    if description:
        body["error_description"] = description
    return _json(status, body)


def _redirect(url, extra=None):
    h = {"Location": url, "Cache-Control": "no-store"}
    h.update(extra or {})
    return Response(302, "", h)


def _with_params(url, params):
    sep = "&" if urllib.parse.urlsplit(url).query else "?"
    return url + sep + urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})


PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"


def page(status, title, body_html):
    doc = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>{html.escape(title)}</title>
<style>body{{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#222}}
button{{font:inherit;padding:.5rem 1.2rem;margin-right:.5rem;border-radius:6px;border:1px solid #888;cursor:pointer}}
.go{{background:#1a73e8;color:#fff;border-color:#1a73e8}} .muted{{color:#666;font-size:.9em}}</style></head>
<body><h1>{html.escape(title)}</h1>{body_html}</body></html>"""
    return Response(status, doc, {"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
                                  "Content-Security-Policy": PAGE_CSP, "X-Content-Type-Options": "nosniff",
                                  "Referrer-Policy": "no-referrer"})


# The Gemini app registers six callbacks in one request, so allow a few more than that.
MAX_REDIRECT_URIS = 10


def valid_redirect_uri(uri):
    """https anywhere, or http on a loopback host (native apps, RFC 8252). No fragments."""
    if not isinstance(uri, str) or len(uri) > 512:
        return False
    try:
        p = urllib.parse.urlsplit(uri)
    except ValueError:
        return False
    if p.fragment or not p.hostname or p.username or p.password:
        return False
    if p.scheme == "https":
        return True
    return p.scheme == "http" and p.netloc.rsplit(":", 1)[0].lower() in LOOPBACK


def redirect_matches(registered, given):
    """Exact match, except that loopback redirects may use any port (RFC 8252 7.3)."""
    if given in registered:
        return True
    try:
        g = urllib.parse.urlsplit(given)
    except ValueError:
        return False
    if g.scheme != "http" or (g.hostname or "") not in {"localhost", "127.0.0.1", "::1"}:
        return False
    for r in registered:
        p = urllib.parse.urlsplit(r)
        if (p.scheme, p.hostname, p.path, p.query) == (g.scheme, g.hostname, g.path, g.query):
            return True
    return False


class AuthServer:
    """Tables: `oauth` (clients, logins, codes, refresh tokens, families) and
    `riders` (the allow-list: PartitionKey "rider", RowKey = lower-case email,
    uid, googleSub once bound)."""

    def __init__(self, cfg, store, signer, google, github=None, clock=_now):
        self.cfg, self.store, self.signer, self.google, self.github = cfg, store, signer, google, github
        self.now = clock

    # ------------------------------------------------------------ discovery
    def metadata(self):
        i = self.cfg.issuer
        return {
            "issuer": i,
            "authorization_endpoint": f"{i}/authorize",
            "token_endpoint": f"{i}/token",
            "registration_endpoint": f"{i}/register",
            "revocation_endpoint": f"{i}/revoke",
            "jwks_uri": f"{i}/jwks",
            "response_types_supported": ["code"],
            "response_modes_supported": ["query"],
            "grant_types_supported": ["authorization_code", "refresh_token"],
            "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["none", "client_secret_post", "client_secret_basic"],
            "revocation_endpoint_auth_methods_supported": ["none", "client_secret_post", "client_secret_basic"],
            "scopes_supported": [MCP_SCOPE, SITE_SCOPE, "offline_access"],
            "authorization_response_iss_parameter_supported": True,
            "service_documentation": "https://github.com/estebanl/bikepacking/tree/main/heatmap-azure#sign-in",
        }

    def jwks(self):
        return _json(200, {"keys": self.signer.public_jwks()}, {"Cache-Control": "public, max-age=300"})

    # ------------------------------------------------------------ clients
    def _client(self, client_id):
        if not isinstance(client_id, str) or not client_id or len(client_id) > 100:
            return None
        if client_id == self.cfg.site_client_id:
            return {"client_id": client_id, "redirect_uris": list(self.cfg.site_redirect_uris),
                    "client_name": "Ride Heatmap", "first_party": True, "auth_method": "none",
                    "resources": [self.cfg.api_audience]}
        row = self.store.get("oauth", "client", client_id)
        if not row:
            return None
        return {"client_id": client_id, "redirect_uris": json.loads(row["redirect_uris"]),
                "client_name": row.get("client_name") or "An unnamed app", "first_party": False,
                "auth_method": row.get("auth_method", "none"), "secret_hash": row.get("secret_hash", ""),
                "resources": [self.cfg.mcp_resource], "used": row.get("used", False), "_row": row}

    def register(self, req):
        if len(req.body) > 16 * 1024:
            return _oauth_error(400, "invalid_client_metadata", "Registration request too large.")
        try:
            meta = json.loads(req.body or b"{}")
        except ValueError:
            return _oauth_error(400, "invalid_client_metadata", "Body must be JSON.")
        if not isinstance(meta, dict):
            return _oauth_error(400, "invalid_client_metadata", "Body must be a JSON object.")
        uris = meta.get("redirect_uris")
        if not isinstance(uris, list) or not 1 <= len(uris) <= MAX_REDIRECT_URIS or not all(valid_redirect_uri(u) for u in uris):
            return _oauth_error(400, "invalid_redirect_uri",
                                f"Give 1 to {MAX_REDIRECT_URIS} redirect_uris, https (or http on localhost), without fragments.")
        grants = meta.get("grant_types") or ["authorization_code", "refresh_token"]
        if not isinstance(grants, list) or "authorization_code" not in grants or \
                not set(grants) <= {"authorization_code", "refresh_token"}:
            return _oauth_error(400, "invalid_client_metadata", "Only authorization_code and refresh_token.")
        rtypes = meta.get("response_types") or ["code"]
        if rtypes != ["code"]:
            return _oauth_error(400, "invalid_client_metadata", "Only the code response type.")
        method = meta.get("token_endpoint_auth_method") or "none"
        if method not in ("none", "client_secret_post", "client_secret_basic"):
            return _oauth_error(400, "invalid_client_metadata", f"Unsupported token_endpoint_auth_method {method}.")
        name = meta.get("client_name")
        name = re.sub(r"[\x00-\x1f\x7f]", "", name).strip()[:80] if isinstance(name, str) else ""
        client_id = "c_" + secrets.token_urlsafe(18)
        row = {"PartitionKey": "client", "RowKey": client_id, "redirect_uris": json.dumps(uris),
               "client_name": name, "auth_method": method, "created": self.now(), "used": False}
        out = {"client_id": client_id, "client_id_issued_at": self.now(), "redirect_uris": uris,
               "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"],
               "token_endpoint_auth_method": method}
        if name:
            out["client_name"] = name
        if method != "none":
            secret = secrets.token_urlsafe(32)
            row["secret_hash"] = _hash(secret)
            out["client_secret"], out["client_secret_expires_at"] = secret, 0
        self.store.insert("oauth", row)
        return _json(201, out)

    def _authenticate_client(self, req):
        """Client at the token/revoke endpoints: (client, None) or (None, error response)."""
        client_id, secret = req.form.get("client_id"), req.form.get("client_secret")
        basic = req.headers.get("authorization", "")
        if basic.lower().startswith("basic "):
            try:
                cid, _, sec = base64.b64decode(basic[6:].strip()).decode().partition(":")
                client_id, secret = urllib.parse.unquote_plus(cid), urllib.parse.unquote_plus(sec)
            except (ValueError, UnicodeDecodeError):
                return None, _oauth_error(401, "invalid_client")
        client = self._client(client_id)
        if not client:
            return None, _oauth_error(401, "invalid_client", "Unknown client.")
        if client["auth_method"] != "none":
            if not secret or not hmac.compare_digest(_hash(secret), client.get("secret_hash", "")):
                return None, _oauth_error(401, "invalid_client", "Bad client secret.")
        return client, None

    # ------------------------------------------------------------ authorize
    def authorize(self, req):
        q = req.query
        client = self._client(q.get("client_id"))
        redirect_uri = q.get("redirect_uri", "")
        if not client:
            return page(400, "Unknown app", "<p>This app isn't registered here. Remove the connector and add it again.</p>")
        if not redirect_uri or not redirect_matches(client["redirect_uris"], redirect_uri):
            return page(400, "Unexpected redirect", "<p>The app asked to return to an address it didn't register.</p>")
        state = q.get("state")

        def fail(error, desc):
            return _redirect(_with_params(redirect_uri, {"error": error, "error_description": desc,
                                                          "state": state, "iss": self.cfg.issuer}))
        if q.get("response_type") != "code":
            return fail("unsupported_response_type", "Only response_type=code.")
        challenge = q.get("code_challenge", "")
        if q.get("code_challenge_method") != "S256" or not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", challenge):
            return fail("invalid_request", "PKCE with S256 is required.")
        resource = _norm(q.get("resource")) or client["resources"][0]
        if resource not in [_norm(r) for r in client["resources"]]:
            return fail("invalid_target", "This app can't get access to that resource.")
        if not self.cfg.google_ready:
            return page(503, "Sign-in isn't set up yet", "<p>Google sign-in hasn't been configured on the server.</p>")
        browser = req.cookie(BROWSER_COOKIE)
        if not browser or not re.fullmatch(r"[A-Za-z0-9_-]{32}", browser):
            browser = secrets.token_urlsafe(24)
        login_id, nonce, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(24), secrets.token_urlsafe(48)
        self.store.insert("oauth", {
            "PartitionKey": "login", "RowKey": login_id, "stage": "google", "browser": browser,
            "client_id": client["client_id"], "redirect_uri": redirect_uri, "state": state or "",
            "has_state": state is not None, "challenge": challenge, "resource": resource,
            "nonce": nonce, "google_verifier": verifier, "csrf": secrets.token_urlsafe(24),
            "expires": self.now() + LOGIN_TTL})
        url = self.google.auth_url(redirect_uri=f"{self.cfg.issuer}/callback", state=login_id, nonce=nonce,
                                   challenge=_b64url(hashlib.sha256(verifier.encode()).digest()))
        cookie = f"{BROWSER_COOKIE}={browser}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400"
        return _redirect(url, {"Set-Cookie": cookie})

    def _login(self, req, login_id, stage):
        row = self.store.get("oauth", "login", login_id or "-") if login_id else None
        if not row or row["stage"] != stage or row["expires"] < self.now():
            return None, page(400, "Sign-in expired", "<p>This sign-in link has expired or was already used. "
                                                       "Go back to the app and start again.</p>")
        browser = req.cookie(BROWSER_COOKIE) or ""
        if not hmac.compare_digest(browser, row["browser"]):
            # The sign-in was started in another browser: someone may have sent this link.
            return None, page(400, "Start from the app", "<p>This sign-in was started somewhere else. "
                                                          "Start it again from the app you want to connect.</p>")
        return row, None

    def _back_to_client(self, row, params):
        params = dict(params, iss=self.cfg.issuer)
        if row.get("has_state"):
            params["state"] = row["state"]
        return _redirect(_with_params(row["redirect_uri"], params))

    def callback(self, req):
        row, err = self._login(req, req.query.get("state"), "google")
        if err:
            return err
        if req.query.get("error") or not req.query.get("code"):
            self.store.delete("oauth", "login", row["RowKey"])
            return self._back_to_client(row, {"error": "access_denied", "error_description": "Google sign-in was cancelled."})
        try:
            claims = self.google.exchange(req.query["code"], f"{self.cfg.issuer}/callback", row["google_verifier"])
        except Exception:     # noqa: BLE001 — any failure talking to Google ends this login
            return page(502, "Google sign-in failed", "<p>Couldn't confirm the sign-in with Google. Try again.</p>")
        if not hmac.compare_digest(str(claims.get("nonce", "")), row["nonce"]):
            return page(400, "Sign-in failed", "<p>Google's answer didn't match this sign-in. Try again.</p>")
        email = str(claims.get("email", "")).strip().lower()
        sub = str(claims.get("sub", ""))
        if not sub or not EMAIL_RE.match(email) or claims.get("email_verified") is not True:
            return page(403, "Email not verified", "<p>Your Google account needs a verified email address.</p>")
        rider = self.store.get("riders", "rider", email)
        if not rider or not UID_RE.match(rider.get("uid", "")):
            self.store.delete("oauth", "login", row["RowKey"])
            return page(403, "Not invited", f"<p>{html.escape(email)} isn't on the rider list. "
                                            "This app is invite-only: ask whoever invited you to add this address, then try again.</p>"
                                            "<p class=muted>Signed in with a different Google account than you meant? "
                                            "Start again and pick the other account.</p>")
        bound = rider.get("googleSub", "")
        if bound and not hmac.compare_digest(bound, sub):
            return page(403, "Not invited", "<p>This email belongs to a different Google account than the one "
                                            "that was invited. Ask to be invited again.</p>")
        if not bound:
            # Bind the invitation to this Google account, so a recycled address can't take it over.
            try:
                self.store.update("riders", dict(rider, googleSub=sub, firstLogin=self.now()), rider["_etag"])
            except Conflict:
                return page(409, "Try again", "<p>Something changed while you signed in. Try again.</p>")
        client = self._client(row["client_id"])
        if not client:
            return page(400, "Unknown app", "<p>The app that started this sign-in is no longer registered.</p>")
        updated = dict(row, stage="consent", uid=rider["uid"], email=email, google_verifier="")
        try:
            self.store.update("oauth", updated, row["_etag"])
        except Conflict:
            return page(400, "Sign-in expired", "<p>This sign-in was already used. Start again from the app.</p>")
        if client["first_party"]:
            return self._finish(self.store.get("oauth", "login", row["RowKey"]))
        host = urllib.parse.urlsplit(row["redirect_uri"]).netloc
        name = client["client_name"]
        return page(200, "Allow access to your rides?", f"""
<p><b>{html.escape(name)}</b> wants <b>read-only</b> access to your rides and the planned routes.
It can't change or delete anything.</p>
<p>Signed in as {html.escape(email)}. If you allow it, you'll be sent back to <b>{html.escape(host)}</b>.</p>
<p class=muted>Only allow this if you just added the Bikepacking connector to an app yourself.</p>
<form method="post" action="/consent">
<input type="hidden" name="login" value="{html.escape(row['RowKey'])}">
<input type="hidden" name="csrf" value="{html.escape(row['csrf'])}">
<button class="go" name="decision" value="allow">Allow</button>
<button name="decision" value="deny">Cancel</button></form>""")

    def consent(self, req):
        row, err = self._login(req, req.form.get("login"), "consent")
        if err:
            return err
        if not hmac.compare_digest(req.form.get("csrf", ""), row["csrf"]):
            return page(400, "Sign-in failed", "<p>The form didn't match this sign-in. Start again from the app.</p>")
        if req.form.get("decision") != "allow":
            self.store.delete("oauth", "login", row["RowKey"])
            return self._back_to_client(row, {"error": "access_denied", "error_description": "Access was not allowed."})
        return self._finish(row)

    def _finish(self, row):
        """Single use: the login row is deleted (etag-checked) before a code is issued."""
        if not self.store.delete("oauth", "login", row["RowKey"], row["_etag"]):
            return page(400, "Sign-in expired", "<p>This sign-in was already used. Start again from the app.</p>")
        code = secrets.token_urlsafe(32)
        self.store.insert("oauth", {
            "PartitionKey": "code", "RowKey": _hash(code), "client_id": row["client_id"],
            "redirect_uri": row["redirect_uri"], "challenge": row["challenge"], "resource": row["resource"],
            "uid": row["uid"], "email": row["email"], "expires": self.now() + CODE_TTL})
        return self._back_to_client(row, {"code": code})

    # ------------------------------------------------------------ tokens
    def _scope_for(self, resource):
        return MCP_SCOPE if resource == _norm(self.cfg.mcp_resource) else SITE_SCOPE

    def _access_token(self, client_id, uid, email, resource):
        now = self.now()
        scope = self._scope_for(resource)
        claims = {"iss": self.cfg.issuer, "sub": uid, "aud": resource, "iat": now, "nbf": now - 5,
                  "exp": now + ACCESS_TTL, "jti": secrets.token_urlsafe(12), "scope": scope,
                  "client_id": client_id, "email": email}
        return self.signer.sign(claims), scope

    def _new_refresh(self, client_id, uid, email, resource, family, family_expires):
        token = secrets.token_urlsafe(32)
        self.store.insert("oauth", {
            "PartitionKey": "rt", "RowKey": _hash(token), "client_id": client_id, "uid": uid, "email": email,
            "resource": resource, "family": family, "family_expires": family_expires,
            "expires": min(self.now() + REFRESH_TTL, family_expires), "used_at": 0})
        return token

    def _token_response(self, client, uid, email, resource, family=None, family_expires=None):
        access, scope = self._access_token(client["client_id"], uid, email, resource)
        if family is None:
            family, family_expires = secrets.token_urlsafe(12), self.now() + FAMILY_TTL
        refresh = self._new_refresh(client["client_id"], uid, email, resource, family, family_expires)
        if not client["first_party"] and not client.get("used"):
            row = client["_row"]
            try:
                self.store.update("oauth", dict(row, used=True), row["_etag"])
            except Conflict:
                pass
        return _json(200, {"access_token": access, "token_type": "Bearer", "expires_in": ACCESS_TTL,
                           "refresh_token": refresh, "scope": scope})

    def _rider_ok(self, uid, email):
        rider = self.store.get("riders", "rider", email)
        return bool(rider) and rider.get("uid") == uid

    def _revoke_family(self, family):
        self.store.put("oauth", {"PartitionKey": "revoked", "RowKey": family, "expires": self.now() + FAMILY_TTL})

    def token(self, req):
        grant = req.form.get("grant_type")
        if grant == "client_credentials":
            return self._e2e_token(req)
        client, err = self._authenticate_client(req)
        if err:
            return err
        resource = _norm(req.form.get("resource"))
        if grant == "authorization_code":
            code = req.form.get("code", "")
            row = self.store.get("oauth", "code", _hash(code)) if code else None
            if not row or not self.store.delete("oauth", "code", row["RowKey"], row["_etag"]):
                return _oauth_error(400, "invalid_grant", "Unknown or used code.")
            verifier = req.form.get("code_verifier", "")
            if row["expires"] < self.now() or row["client_id"] != client["client_id"] \
                    or row["redirect_uri"] != req.form.get("redirect_uri") \
                    or not re.fullmatch(r"[A-Za-z0-9._~-]{43,128}", verifier) \
                    or not hmac.compare_digest(_b64url(hashlib.sha256(verifier.encode()).digest()), row["challenge"]) \
                    or (resource and resource != row["resource"]):
                return _oauth_error(400, "invalid_grant", "The code doesn't match this request.")
            if not self._rider_ok(row["uid"], row["email"]):
                return _oauth_error(400, "invalid_grant", "No longer invited.")
            return self._token_response(client, row["uid"], row["email"], row["resource"])
        if grant == "refresh_token":
            token = req.form.get("refresh_token", "")
            row = self.store.get("oauth", "rt", _hash(token)) if token else None
            now = self.now()
            if not row or row["client_id"] != client["client_id"]:
                return _oauth_error(400, "invalid_grant", "Unknown refresh token.")
            if row["used_at"]:
                if now - row["used_at"] > REUSE_GRACE:
                    self._revoke_family(row["family"])      # replayed long after rotation: assume it leaked
                return _oauth_error(400, "invalid_grant", "Refresh token already used.")
            if row["expires"] < now or self.store.get("oauth", "revoked", row["family"]) \
                    or (resource and resource != row["resource"]):
                return _oauth_error(400, "invalid_grant", "Refresh token expired or revoked.")
            try:
                self.store.update("oauth", dict(row, used_at=now), row["_etag"])
            except Conflict:
                return _oauth_error(400, "invalid_grant", "Refresh token already used.")
            if not self._rider_ok(row["uid"], row["email"]):
                self._revoke_family(row["family"])
                return _oauth_error(400, "invalid_grant", "No longer invited.")
            return self._token_response(client, row["uid"], row["email"], row["resource"],
                                        row["family"], row["family_expires"])
        return _oauth_error(400, "unsupported_grant_type")

    def _e2e_token(self, req):
        """Live end-to-end test: a GitHub Actions OIDC token from the configured
        workflow on main, as client assertion, buys a short token for the test rider."""
        cfg = self.cfg
        if not (cfg.e2e_workflow_ref and UID_RE.match(cfg.e2e_rider_uid) and self.github):
            return _oauth_error(400, "unsupported_grant_type")
        if req.form.get("client_id") != E2E_CLIENT_ID or req.form.get("client_assertion_type") != JWT_BEARER:
            return _oauth_error(401, "invalid_client")
        try:
            claims = self.github.verify(req.form.get("client_assertion", ""), audience=cfg.issuer)
        except Exception:     # noqa: BLE001
            return _oauth_error(401, "invalid_client", "The GitHub token is not valid.")
        if claims.get("job_workflow_ref") != cfg.e2e_workflow_ref or claims.get("ref") != "refs/heads/main":
            return _oauth_error(401, "invalid_client", "Only the configured workflow on main.")
        resource = _norm(req.form.get("resource"))
        if resource not in (_norm(cfg.mcp_resource), _norm(cfg.api_audience)):
            return _oauth_error(400, "invalid_target")
        access, scope = self._access_token(E2E_CLIENT_ID, cfg.e2e_rider_uid, "e2e-test@github-actions", resource)
        return _json(200, {"access_token": access, "token_type": "Bearer", "expires_in": ACCESS_TTL, "scope": scope})

    def revoke(self, req):
        client, err = self._authenticate_client(req)
        if err:
            return err
        token = req.form.get("token", "")
        row = self.store.get("oauth", "rt", _hash(token)) if token else None
        if row and row["client_id"] == client["client_id"]:
            self._revoke_family(row["family"])
        return Response(200, "", {"Cache-Control": "no-store"})

    # ------------------------------------------------------------ housekeeping
    def cleanup(self):
        """Daily: drop expired logins, codes, refresh tokens and revocations, and
        registrations that never got a token within a day (abandoned or junk)."""
        now, n = self.now(), 0
        for pk in ("login", "code", "rt", "revoked"):
            for row in self.store.list("oauth", pk):
                if row.get("expires", 0) < now:
                    n += self.store.delete("oauth", pk, row["RowKey"])
        for row in self.store.list("oauth", "client"):
            if not row.get("used") and row.get("created", 0) < now - 86400:
                n += self.store.delete("oauth", "client", row["RowKey"])
        return n
