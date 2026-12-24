"""Sign-in service (Azure Functions, Python v2 model, Flex Consumption).

A small OAuth 2.1 authorization server whose only login is Google; see
oauth.py. Endpoints (no route prefix):
  GET  /.well-known/oauth-authorization-server   RFC 8414 metadata
  GET  /jwks                                     public signing keys
  POST /register                                 RFC 7591 dynamic registration
  GET  /authorize -> Google -> GET /callback -> (POST /consent) -> client
  POST /token, POST /revoke
"""
import json
import logging
import os
import urllib.parse

import azure.functions as func

import oauth
from keys import GitHubActions, Google, KeyVaultSigner
from store import TableStore

app = func.FunctionApp()
_log = logging.getLogger("auth")
MAX_FORM_BYTES = 16 * 1024
_server = None


def _config():
    host = os.environ.get("WEBSITE_HOSTNAME", "").strip()
    issuer = os.environ.get("AUTH_ISSUER", "").strip().rstrip("/") or (f"https://{host}" if host else "")
    return oauth.Config(
        issuer=issuer,
        mcp_resource=os.environ.get("MCP_RESOURCE_URL", "").strip().rstrip("/"),
        api_audience=os.environ.get("API_AUDIENCE", "").strip().rstrip("/"),
        site_redirect_uris=tuple(u.strip() for u in os.environ.get("SITE_REDIRECT_URIS", "").split(",") if u.strip()),
        google_client_id=os.environ.get("GOOGLE_CLIENT_ID", "").strip(),
        google_client_secret=os.environ.get("GOOGLE_CLIENT_SECRET", "").strip(),
        e2e_workflow_ref=os.environ.get("E2E_WORKFLOW_REF", "").strip(),
        e2e_rider_uid=os.environ.get("E2E_RIDER_UID", "").strip(),
    )


def server():
    global _server
    if _server is None:
        cfg = _config()
        _server = oauth.AuthServer(
            cfg, TableStore(),
            KeyVaultSigner(os.environ["AUTH_KEY_VAULT_URI"], os.environ.get("AUTH_SIGNING_KEY", "oauth-signing")),
            Google(cfg.google_client_id, cfg.google_client_secret),
            GitHubActions())
    return _server


def _request(req: func.HttpRequest, path):
    body = req.get_body() or b""
    form = {}
    ctype = req.headers.get("Content-Type", "").split(";")[0].strip().lower()
    if req.method == "POST" and ctype == "application/x-www-form-urlencoded" and len(body) <= MAX_FORM_BYTES:
        for k, v in urllib.parse.parse_qsl(body.decode("utf-8", "replace"), keep_blank_values=True):
            form.setdefault(k, v)       # OAuth parameters must not repeat; the first one counts
    query = {}
    for k, v in urllib.parse.parse_qsl(urllib.parse.urlsplit(req.url).query, keep_blank_values=True):
        query.setdefault(k, v)
    return oauth.Request(method=req.method, path=path, query=query, form=form,
                         headers={k.lower(): v for k, v in req.headers.items()}, body=body)


def _http(resp: oauth.Response) -> func.HttpResponse:
    return func.HttpResponse(resp.body, status_code=resp.status, headers=resp.headers)


def _run(handler, req, path):
    try:
        return _http(handler(_request(req, path)))
    except Exception:  # noqa: BLE001
        _log.exception("auth %s failed", path)
        return func.HttpResponse(json.dumps({"error": "server_error"}), status_code=500,
                                 headers={"Content-Type": "application/json", "Cache-Control": "no-store"})


def _metadata(req):
    return func.HttpResponse(json.dumps(server().metadata()), status_code=200,
                             headers={"Content-Type": "application/json", "Cache-Control": "public, max-age=300",
                                      "Access-Control-Allow-Origin": "*"})


@app.route(route=".well-known/oauth-authorization-server", methods=["GET"], auth_level=func.AuthLevel.ANONYMOUS)
def as_metadata(req: func.HttpRequest) -> func.HttpResponse:
    return _metadata(req)


# Some clients only look for the OpenID name; the same document answers there.
@app.route(route=".well-known/openid-configuration", methods=["GET"], auth_level=func.AuthLevel.ANONYMOUS)
def oidc_metadata(req: func.HttpRequest) -> func.HttpResponse:
    return _metadata(req)


@app.route(route="jwks", methods=["GET"], auth_level=func.AuthLevel.ANONYMOUS)
def jwks(req: func.HttpRequest) -> func.HttpResponse:
    return _http(server().jwks())


@app.route(route="register", methods=["POST"], auth_level=func.AuthLevel.ANONYMOUS)
def register(req: func.HttpRequest) -> func.HttpResponse:
    return _run(server().register, req, "register")


@app.route(route="authorize", methods=["GET"], auth_level=func.AuthLevel.ANONYMOUS)
def authorize(req: func.HttpRequest) -> func.HttpResponse:
    return _run(server().authorize, req, "authorize")


@app.route(route="callback", methods=["GET"], auth_level=func.AuthLevel.ANONYMOUS)
def callback(req: func.HttpRequest) -> func.HttpResponse:
    return _run(server().callback, req, "callback")


@app.route(route="consent", methods=["POST"], auth_level=func.AuthLevel.ANONYMOUS)
def consent(req: func.HttpRequest) -> func.HttpResponse:
    return _run(server().consent, req, "consent")


@app.route(route="token", methods=["POST"], auth_level=func.AuthLevel.ANONYMOUS)
def token(req: func.HttpRequest) -> func.HttpResponse:
    return _run(server().token, req, "token")


@app.route(route="revoke", methods=["POST"], auth_level=func.AuthLevel.ANONYMOUS)
def revoke(req: func.HttpRequest) -> func.HttpResponse:
    return _run(server().revoke, req, "revoke")


@app.route(route="internal/cleanup", methods=["POST"], auth_level=func.AuthLevel.FUNCTION)
def cleanup(req: func.HttpRequest) -> func.HttpResponse:
    removed = server().cleanup()
    _log.info("auth cleanup removed %d rows", removed)
    return func.HttpResponse(
        json.dumps({"removed": removed}),
        status_code=200,
        headers={"Content-Type": "application/json", "Cache-Control": "no-store"},
    )
