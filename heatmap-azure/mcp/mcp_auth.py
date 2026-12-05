"""Bearer-token checks for the MCP endpoint (OAuth 2.1 resource server).

The authorization server is the stack's own sign-in service (auth/), whose
only login is Google. MCP clients (Claude, ChatGPT, Gemini) register with it
through Dynamic Client Registration, send the rider through Google and a
consent screen, and call /mcp with the access token. This module verifies
that token: RS256 signature against the sign-in service's JWKS, issuer,
audience (the MCP server URL), expiry and the rides:read scope. Tokens are
only issued to riders on the allow-list, and `sub` is the rider's storage uid.
"""
import json
import re
import os
import threading
import time
import urllib.request

import jwt

REQUIRED_SCOPE_DEFAULT = "rides:read"
JWKS_TIMEOUT_S = 5          # outbound call to the sign-in service on a cache miss
JWKS_COOLDOWN_S = 60        # at most one refetch per minute, whatever kids attackers send
JWKS_MAX_AGE_S = 3600       # refresh known keys hourly
_jwks = {}
UID_RE = re.compile(r"^[0-9a-f]{32}$")


def config():
    issuer = os.environ.get("AUTH_ISSUER", "").strip().rstrip("/")
    host = os.environ.get("WEBSITE_HOSTNAME", "").strip()
    resource = os.environ.get("MCP_RESOURCE_URL", "").strip().rstrip("/") or (f"https://{host}/mcp" if host else "")
    extra = [a.strip().rstrip("/") for a in os.environ.get("MCP_EXTRA_AUDIENCES", "").split(",") if a.strip()]
    # Empty settings fall back to the defaults: a blank value can never switch a check off.
    return {
        "issuer": issuer,
        "resource": resource,
        "audiences": [a for a in [resource, *extra] if a],
        "scope": os.environ.get("MCP_REQUIRED_SCOPE", "").strip() or REQUIRED_SCOPE_DEFAULT,
    }


def protected_resource_metadata(cfg):
    """RFC 9728 document. `resource` must equal the URL users paste into the client."""
    return {
        "resource": cfg["resource"],
        "authorization_servers": [cfg["issuer"]],
        "scopes_supported": [cfg.get("scope", REQUIRED_SCOPE_DEFAULT), "offline_access"],
        "bearer_methods_supported": ["header"],
        "resource_name": "Bikepacking rides",
        "resource_documentation": "https://github.com/estebanl/bikepacking/tree/main/heatmap-azure#mcp-connector",
    }


class AuthError(Exception):
    def __init__(self, status, error, description):
        super().__init__(description)
        self.status, self.error, self.description = status, error, description


class JwksCache:
    """Signing keys for one tenant. Unauthenticated callers choose the `kid` in a
    token header, so an unknown kid may trigger at most one fetch per cooldown
    period (with a short timeout); otherwise it is simply rejected."""

    def __init__(self, url, fetch=None, clock=time.monotonic):
        self.url, self._fetch, self._clock = url, fetch or self._http_get, clock
        self._keys, self._fetched_at, self._lock = {}, None, threading.Lock()

    def _http_get(self):
        with urllib.request.urlopen(self.url, timeout=JWKS_TIMEOUT_S) as r:
            return json.loads(r.read(256 * 1024))

    def _refresh(self, force):
        now = self._clock()
        with self._lock:
            if self._fetched_at is not None:
                age = now - self._fetched_at
                if age < JWKS_COOLDOWN_S or (not force and age < JWKS_MAX_AGE_S):
                    return
            self._fetched_at = now
            data = self._fetch()
            self._keys = {k.key_id: k for k in jwt.PyJWKSet.from_dict(data).keys
                          if k.key_id and getattr(k, "public_key_use", "sig") in (None, "sig")}

    def get_signing_key_from_jwt(self, token):
        kid = jwt.get_unverified_header(token).get("kid")
        if not isinstance(kid, str) or not kid:
            raise jwt.InvalidTokenError("token has no kid")
        try:
            self._refresh(force=False)
            if kid not in self._keys:
                self._refresh(force=True)
        except (OSError, ValueError, jwt.PyJWTError) as e:
            if kid not in self._keys:
                raise jwt.InvalidTokenError(f"signing keys unavailable: {e}")
        if kid not in self._keys:
            raise jwt.InvalidTokenError("unknown kid")
        return self._keys[kid]


def _jwk_client(issuer):
    if issuer not in _jwks:
        _jwks[issuer] = JwksCache(f"{issuer}/jwks")
    return _jwks[issuer]


def verify(authorization, cfg, jwk_client=None):
    """Return the rider's uid for a valid `Authorization: Bearer` header, else raise AuthError."""
    if not cfg["issuer"] or not cfg["audiences"]:
        raise AuthError(503, "server_error", "The MCP server is not configured (AUTH_ISSUER / MCP_RESOURCE_URL).")
    scheme, _, token = (authorization or "").strip().partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise AuthError(401, None, "Sign in required.")
    token = token.strip()
    try:
        key = (jwk_client or _jwk_client(cfg["issuer"])).get_signing_key_from_jwt(token).key
        claims = jwt.decode(token, key, algorithms=["RS256"], audience=cfg["audiences"],
                            issuer=cfg["issuer"], options={"require": ["exp", "sub", "aud", "iss"]},
                            leeway=30)
    except jwt.PyJWTError:
        raise AuthError(401, "invalid_token", "The access token is invalid or expired.")
    sub = claims.get("sub")
    if not isinstance(sub, str) or not UID_RE.match(sub):
        raise AuthError(401, "invalid_token", "The access token has no valid subject.")
    scopes = claims.get("scope")
    if not isinstance(scopes, str) or cfg["scope"] not in scopes.split():
        # The client can fix this by asking for the scope, so say which one (RFC 6750 step-up).
        raise AuthError(403, "insufficient_scope", f"The token needs the {cfg['scope']} scope.")
    return sub


def www_authenticate(cfg, metadata_url, err=None):
    parts = [f'resource_metadata="{metadata_url}"', f'scope="{cfg.get("scope", REQUIRED_SCOPE_DEFAULT)}"']
    if err is not None and err.error:
        parts.insert(0, f'error="{err.error}", error_description="{err.description}"')
    return "Bearer " + ", ".join(parts)
