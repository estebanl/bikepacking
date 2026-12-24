"""Ride Heatmap worker (Azure Functions, Python v2 model, Flex Consumption)."""
import json
import logging

import azure.functions as func

import jobs

app = func.FunctionApp()


# 11:00 UTC = 6:00 Toronto in winter, 7:00 in summer (invoked by Logic App).
@app.route(route="morning-refresh", methods=["POST"], auth_level=func.AuthLevel.FUNCTION)
def morning_refresh(req: func.HttpRequest) -> func.HttpResponse:
    logging.info("morning refresh starting")
    drained = jobs.drain_queue()
    jobs.refresh_all()
    return func.HttpResponse(
        json.dumps({"status": "ok", "drained": drained}),
        status_code=200,
        mimetype="application/json",
    )


# Drain jobs queued by the API: set-key, delete-key, refresh, purge-user, publish-key.
@app.route(route="drain", methods=["POST"], auth_level=func.AuthLevel.FUNCTION)
def drain(req: func.HttpRequest) -> func.HttpResponse:
    drained = jobs.drain_queue()
    return func.HttpResponse(
        json.dumps({"status": "ok", "drained": drained}),
        status_code=200,
        mimetype="application/json",
    )
