"""Read-only access to one rider's data in the heatmap storage account.

Blob layout (written by jobs.py):
  tracks/<uid>/rides.json      [{id, name, date, km, ...summary}], newest first
  tracks/<uid>/<rideId>.json   [[lng, lat], ...]
  heatmaps/<uid>/<year|all>.json  {stats, updated_at, lines, ...}
Uses the Function App's managed identity, like the worker.
"""
import json
import os
from datetime import datetime, timezone

from azure.core.exceptions import ResourceNotFoundError
from azure.identity import DefaultAzureCredential
from azure.storage.blob import BlobServiceClient

_client = None


def _blobs():
    global _client
    if _client is None:
        account = os.environ["STORAGE_ACCOUNT_NAME"]
        _client = BlobServiceClient(f"https://{account}.blob.core.windows.net", credential=DefaultAzureCredential())
    return _client


class RideStore:
    def __init__(self, uid, blobs=None):
        self.uid = uid
        self._svc = blobs
        self._rides = None

    def _json(self, container, name):
        svc = self._svc or _blobs()
        try:
            return json.loads(svc.get_blob_client(container, name).download_blob().readall())
        except ResourceNotFoundError:
            return None

    def rides(self):
        if self._rides is None:
            self._rides = self._json("tracks", f"{self.uid}/rides.json") or []
        return self._rides

    def track(self, ride_id):
        return self._json("tracks", f"{self.uid}/{ride_id}.json")

    def heatmap_stats(self, year_key):
        doc = self._json("heatmaps", f"{self.uid}/{year_key}.json")
        if not doc:
            return None
        return dict(doc.get("stats") or {}, updated_at=doc.get("updated_at"))

    @staticmethod
    def current_year():
        return datetime.now(timezone.utc).strftime("%Y")
