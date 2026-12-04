"""Ride Heatmap worker (Azure Functions, Python v2 model, Flex Consumption)."""
import json
import logging
import os

import azure.functions as func

import jobs

app = func.FunctionApp()


# 11:00 UTC = 6:00 Toronto in winter, 7:00 in summer (Linux plans run cron in UTC).
@app.timer_trigger(arg_name="timer", schedule="0 0 11 * * *", run_on_startup=False)
def morning_refresh(timer: func.TimerRequest) -> None:
    logging.info("morning refresh starting")
    jobs.refresh_all()


# Jobs from the API: set-key, delete-key, refresh, purge-user, publish-key.
@app.queue_trigger(arg_name="msg", queue_name="jobs", connection="AzureWebJobsStorage")
def job(msg: func.QueueMessage) -> None:
    jobs.handle(json.loads(msg.get_body()))


# ------------------------------------------------------------------ MCP connector
# Remote MCP server (Streamable HTTP, stateless JSON) over the signed-in rider's
# rides and the planned-route catalog. See mcp_server.py and README "MCP connector".
import mcp_auth          # noqa: E402
import mcp_server        # noqa: E402
from ride_store import RideStore  # noqa: E402

_mcp_log = logging.getLogger("mcp")
_JSON = {"Content-Type": "application/json", "Cache-Control": "no-store"}
_PRM_PATH = "oauth-protected-resource"
MAX_BODY_BYTES = 64 * 1024      # a JSON-RPC request is a few hundred bytes
MAX_BATCH = 10                  # batches only come from 2024-11-05 / 2025-03-26 clients
# MCP Streamable HTTP asks servers to validate Origin (against DNS rebinding).
# The AI apps call from their servers, normally with no Origin header; a request
# that does carry one must come from a known app or from MCP_ALLOWED_ORIGINS.
_DEFAULT_ORIGINS = "https://claude.ai,https://chatgpt.com,https://gemini.google.com"
_ALLOWED_ORIGINS = {o.strip().rstrip("/") for o in
                    (os.environ.get("MCP_ALLOWED_ORIGINS", "").strip() or _DEFAULT_ORIGINS).split(",") if o.strip()}


def _rpc_error(status, code, message):
    return func.HttpResponse(json.dumps(mcp_server._error(None, code, message)), status_code=status, headers=_JSON)


def _metadata_url(req: func.HttpRequest) -> str:
    cfg = mcp_auth.config()
    base = cfg["resource"].rsplit("/mcp", 1)[0] if cfg["resource"].endswith("/mcp") else cfg["resource"]
    return f"{base}/{_PRM_PATH}"


def _prm(req: func.HttpRequest) -> func.HttpResponse:
    cfg = mcp_auth.config()
    if not cfg["domain"] or not cfg["resource"]:
        return func.HttpResponse(json.dumps({"error": "not configured"}), status_code=503, headers=_JSON)
    return func.HttpResponse(json.dumps(mcp_auth.protected_resource_metadata(cfg)), status_code=200,
                             headers={"Content-Type": "application/json", "Cache-Control": "public, max-age=300",
                                      "Access-Control-Allow-Origin": "*"})


# The client finds this through the WWW-Authenticate header on a 401. The
# .well-known paths are the RFC 9728 fallbacks clients probe without one.
@app.route(route=_PRM_PATH, methods=["GET"], auth_level=func.AuthLevel.ANONYMOUS)
def mcp_resource_metadata(req: func.HttpRequest) -> func.HttpResponse:
    return _prm(req)


@app.route(route=".well-known/oauth-protected-resource/{*rest}", methods=["GET"],
           auth_level=func.AuthLevel.ANONYMOUS)
def mcp_resource_metadata_wellknown(req: func.HttpRequest) -> func.HttpResponse:
    return _prm(req)


@app.route(route="mcp", methods=["GET", "POST", "DELETE"], auth_level=func.AuthLevel.ANONYMOUS)
def mcp(req: func.HttpRequest) -> func.HttpResponse:
    origin = req.headers.get("Origin")
    if origin and origin.rstrip("/") not in _ALLOWED_ORIGINS:
        return func.HttpResponse(json.dumps({"error": "origin not allowed"}), status_code=403, headers=_JSON)
    cfg = mcp_auth.config()
    try:
        uid = mcp_auth.verify(req.headers.get("Authorization"), cfg)
    except mcp_auth.AuthError as e:
        headers = dict(_JSON)
        if e.status == 401 or e.error == "insufficient_scope":
            headers["WWW-Authenticate"] = mcp_auth.www_authenticate(cfg, _metadata_url(req), e)
        return func.HttpResponse(json.dumps({"error": e.error or "unauthorized", "error_description": e.description}),
                                 status_code=e.status, headers=headers)
    if req.method != "POST":
        # Stateless server: no server-to-client SSE stream and no sessions to delete.
        return func.HttpResponse(status_code=405, headers={"Allow": "POST"})
    raw = req.get_body() or b""
    if len(raw) > MAX_BODY_BYTES:
        return _rpc_error(413, mcp_server.INVALID_REQUEST, "Request body too large")
    try:
        body = json.loads(raw or b"null")
    except ValueError:
        return _rpc_error(400, mcp_server.PARSE_ERROR, "Parse error")
    if isinstance(body, list) and not 1 <= len(body) <= MAX_BATCH:
        return _rpc_error(400, mcp_server.INVALID_REQUEST, f"A batch must hold 1 to {MAX_BATCH} messages")
    store = RideStore(uid)
    headers = {k.lower(): v for k, v in req.headers.items()}
    status = 200
    if isinstance(body, list):        # JSON-RPC batch (2024-11-05 / 2025-03-26 clients)
        out = [r for r in (mcp_server.handle(m, store, _mcp_log, headers) for m in body) if r is not None]
    else:
        out = mcp_server.handle(body, store, _mcp_log, headers)
        status = mcp_server.http_status(body, out)
    if not out:
        return func.HttpResponse(status_code=202)
    return func.HttpResponse(json.dumps(out, separators=(",", ":")), status_code=status, headers=_JSON)
