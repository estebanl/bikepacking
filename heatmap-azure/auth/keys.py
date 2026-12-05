"""Token signing (Key Vault or a local key for tests) and the two outside
identity providers: Google (rider sign-in) and GitHub Actions OIDC (live e2e test)."""
import base64
import hashlib
import json
import threading
import time
import urllib.parse
import urllib.request

import jwt

HTTP_TIMEOUT_S = 8


def _b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _int_b64(n):
    return _b64url(n.to_bytes((n.bit_length() + 7) // 8, "big"))


class LocalSigner:
    """RS256 with an in-process key: tests and local runs only."""

    def __init__(self, private_key, kid="local"):
        self.key, self.kid = private_key, kid

    def sign(self, claims):
        return jwt.encode(claims, self.key, algorithm="RS256", headers={"kid": self.kid})

    def public_jwks(self):
        n = self.key.public_key().public_numbers()
        return [{"kty": "RSA", "use": "sig", "alg": "RS256", "kid": self.kid, "n": _int_b64(n.n), "e": _int_b64(n.e)}]


class KeyVaultSigner:
    """RS256 with a non-exportable Key Vault key: the private half never leaves
    the vault. The JWKS lists the newest enabled versions, so tokens signed just
    before a key rotation keep verifying until they expire."""

    CACHE_S = 600

    def __init__(self, vault_uri, key_name):
        from azure.identity import DefaultAzureCredential
        from azure.keyvault.keys import KeyClient
        self._cred = DefaultAzureCredential()
        self._keys = KeyClient(vault_uri, credential=self._cred)
        self.key_name = key_name
        self._lock, self._loaded_at, self._current, self._jwks = threading.Lock(), 0.0, None, []
        self._crypto = {}

    def _load(self):
        with self._lock:
            if self._current and time.monotonic() - self._loaded_at < self.CACHE_S:
                return
            current = self._keys.get_key(self.key_name)
            versions = sorted((p for p in self._keys.list_properties_of_key_versions(self.key_name) if p.enabled),
                              key=lambda p: p.created_on, reverse=True)[:3]
            jwks = []
            for p in versions:
                k = current if p.version == current.properties.version else self._keys.get_key(self.key_name, p.version)
                jwks.append({"kty": "RSA", "use": "sig", "alg": "RS256", "kid": p.version,
                             "n": _b64url(k.key.n), "e": _b64url(k.key.e)})
            self._current, self._jwks, self._loaded_at = current, jwks, time.monotonic()

    def public_jwks(self):
        self._load()
        return self._jwks

    def sign(self, claims):
        from azure.keyvault.keys.crypto import CryptographyClient, SignatureAlgorithm
        self._load()
        key = self._current
        kid = key.properties.version
        if kid not in self._crypto:
            self._crypto[kid] = CryptographyClient(key, credential=self._cred)
        header = {"alg": "RS256", "typ": "JWT", "kid": kid}
        signing_input = (_b64url(json.dumps(header, separators=(",", ":")).encode()) + "." +
                         _b64url(json.dumps(claims, separators=(",", ":")).encode()))
        digest = hashlib.sha256(signing_input.encode()).digest()
        sig = self._crypto[kid].sign(SignatureAlgorithm.rs256, digest).signature
        return signing_input + "." + _b64url(sig)


class JwksCache:
    """Signing keys of an outside issuer. Callers choose the `kid` in tokens they
    send, so an unknown kid triggers at most one fetch per cooldown."""

    COOLDOWN_S, MAX_AGE_S = 60, 3600

    def __init__(self, url, fetch=None, clock=time.monotonic):
        self.url, self._clock = url, clock
        self._fetch = fetch or (lambda: _get_json(self.url))
        self._keys, self._fetched_at, self._lock = {}, None, threading.Lock()

    def _refresh(self, force):
        now = self._clock()
        with self._lock:
            if self._fetched_at is not None:
                age = now - self._fetched_at
                if age < self.COOLDOWN_S or (not force and age < self.MAX_AGE_S):
                    return
            self._fetched_at = now
            self._keys = {k.key_id: k for k in jwt.PyJWKSet.from_dict(self._fetch()).keys if k.key_id}

    def key_for(self, token):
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
        return self._keys[kid].key


def _get_json(url):
    with urllib.request.urlopen(url, timeout=HTTP_TIMEOUT_S) as r:
        return json.loads(r.read(512 * 1024))


class Google:
    """OpenID Connect against Google: authorization code + PKCE, confidential client."""

    AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
    TOKEN = "https://oauth2.googleapis.com/token"
    JWKS = "https://www.googleapis.com/oauth2/v3/certs"
    ISSUERS = ("https://accounts.google.com", "accounts.google.com")

    def __init__(self, client_id, client_secret, jwks=None, post=None):
        self.client_id, self.client_secret = client_id, client_secret
        self.jwks = jwks or JwksCache(self.JWKS)
        self._post = post or self._http_post

    def auth_url(self, redirect_uri, state, nonce, challenge):
        return self.AUTH + "?" + urllib.parse.urlencode({
            "client_id": self.client_id, "redirect_uri": redirect_uri, "response_type": "code",
            "scope": "openid email", "state": state, "nonce": nonce, "code_challenge": challenge,
            "code_challenge_method": "S256", "prompt": "select_account"})

    def _http_post(self, url, form):
        req = urllib.request.Request(url, data=urllib.parse.urlencode(form).encode(),
                                     headers={"Content-Type": "application/x-www-form-urlencoded"})
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_S) as r:
            return json.loads(r.read(256 * 1024))

    def exchange(self, code, redirect_uri, verifier):
        """Code -> verified ID token claims (signature, issuer, audience, expiry)."""
        tok = self._post(self.TOKEN, {"grant_type": "authorization_code", "code": code,
                                      "redirect_uri": redirect_uri, "code_verifier": verifier,
                                      "client_id": self.client_id, "client_secret": self.client_secret})
        id_token = tok["id_token"]
        claims = jwt.decode(id_token, self.jwks.key_for(id_token), algorithms=["RS256"], audience=self.client_id,
                            options={"require": ["exp", "iat", "iss", "sub", "aud"], "verify_iss": False},
                            leeway=60)
        if claims.get("iss") not in self.ISSUERS:
            raise jwt.InvalidIssuerError("not Google")
        return claims


class GitHubActions:
    ISSUER = "https://token.actions.githubusercontent.com"

    def __init__(self, jwks=None):
        self.jwks = jwks or JwksCache(self.ISSUER + "/.well-known/jwks")

    def verify(self, token, audience):
        return jwt.decode(token, self.jwks.key_for(token), algorithms=["RS256"], audience=audience,
                          issuer=self.ISSUER, options={"require": ["exp", "iss", "aud", "sub"]}, leeway=30)
