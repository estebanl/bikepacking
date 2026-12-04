"""Bearer-token checks for the MCP endpoint (OAuth 2.1 resource server).

Auth0 is the authorization server, the same tenant the heatmap site uses.
MCP clients (Claude, ChatGPT, Gemini) register themselves with Auth0 through
Client ID Metadata Documents or Dynamic Client Registration, send the rider
through Auth0 Universal Login, and call /mcp with the access token. This
module verifies that token: RS256 signature against the tenant JWKS, issuer,
audience (the MCP server URL), expiry, and the "rider" role that the
existing Post-Login Action puts in the token.
"""
import hashlib
import os

import jwt

_jwks = {}


def config():
    domain = os.environ.get("AUTH0_DOMAIN", "").strip()
    domain = domain.removeprefix("https://").removeprefix("http://").rstrip("/")
    host = os.environ.get("WEBSITE_HOSTNAME", "").strip()
    resource = os.environ.get("MCP_RESOURCE_URL", "").strip() or (f"https://{host}/mcp" if host else "")
    extra = [a.strip() for a in os.environ.get("MCP_EXTRA_AUDIENCES", "").split(",") if a.strip()]
    return {
        "domain": domain,
        "resource": resource,
        "audiences": [a for a in [resource, *extra] if a],
        "roles_claim": os.environ.get("AUTH0_ROLES_CLAIM", "https://ride-heatmap/roles").strip(),
        "role": os.environ.get("MCP_REQUIRED_ROLE", "rider").strip(),
    }


def protected_resource_metadata(cfg):
    """RFC 9728 document. `resource` must equal the URL users paste into the client."""
    return {
        "resource": cfg["resource"],
        "authorization_servers": [f"https://{cfg['domain']}/"],
        "scopes_supported": ["openid", "profile", "email", "offline_access", "rides:read"],
        "bearer_methods_supported": ["header"],
        "resource_name": "Bikepacking rides",
        "resource_documentation": "https://github.com/estebanl/bikepacking/tree/main/heatmap-azure#mcp-connector",
    }


def uid_for(sub):
    # Same opaque id the heatmap API derives (api/src/lib.js), so a rider sees their own data.
    return hashlib.sha256(f"auth0:{sub}".encode()).hexdigest()[:32]


class AuthError(Exception):
    def __init__(self, status, error, description):
        super().__init__(description)
        self.status, self.error, self.description = status, error, description


def _jwk_client(domain):
    if domain not in _jwks:
        _jwks[domain] = jwt.PyJWKClient(f"https://{domain}/.well-known/jwks.json", cache_keys=True, lifespan=3600)
    return _jwks[domain]


def verify(authorization, cfg, jwk_client=None):
    """Return the rider's uid for a valid `Authorization: Bearer` header, else raise AuthError."""
    if not cfg["domain"] or not cfg["audiences"]:
        raise AuthError(503, "server_error", "The MCP server is not configured (AUTH0_DOMAIN / MCP_RESOURCE_URL).")
    scheme, _, token = (authorization or "").strip().partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise AuthError(401, None, "Sign in required.")
    token = token.strip()
    try:
        key = (jwk_client or _jwk_client(cfg["domain"])).get_signing_key_from_jwt(token).key
        claims = jwt.decode(token, key, algorithms=["RS256"], audience=cfg["audiences"],
                            issuer=f"https://{cfg['domain']}/", options={"require": ["exp", "sub", "aud", "iss"]},
                            leeway=30)
    except jwt.PyJWTError:
        raise AuthError(401, "invalid_token", "The access token is invalid or expired.")
    roles = claims.get(cfg["roles_claim"])
    if cfg["role"] and (not isinstance(roles, list) or cfg["role"] not in roles):
        raise AuthError(403, "insufficient_scope", "An invitation (the rider role) is required.")
    return uid_for(claims["sub"])


def www_authenticate(cfg, metadata_url, err=None):
    parts = [f'resource_metadata="{metadata_url}"']
    if err is not None and err.error:
        parts.insert(0, f'error="{err.error}", error_description="{err.description}"')
    return "Bearer " + ", ".join(parts)
