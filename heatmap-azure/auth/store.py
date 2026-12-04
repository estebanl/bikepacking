"""Table storage for the auth server, plus an in-memory twin for tests.

Rows are dicts with PartitionKey and RowKey; `get` and `list` add `_etag`,
which `update` and `delete` take for optimistic concurrency (single-use codes
and refresh-token rotation rely on it).
"""
import copy
import itertools
import os

from oauth import Conflict


class MemoryStore:
    def __init__(self):
        self.tables, self._etags = {}, itertools.count(1)

    def _t(self, table):
        return self.tables.setdefault(table, {})

    def get(self, table, pk, rk):
        row = self._t(table).get((pk, rk))
        return copy.deepcopy(row) if row else None

    def list(self, table, pk):
        return [copy.deepcopy(r) for (p, _), r in list(self._t(table).items()) if p == pk]

    def _save(self, table, row):
        row = {k: v for k, v in row.items() if k != "_etag"}
        row["_etag"] = str(next(self._etags))
        self._t(table)[(row["PartitionKey"], row["RowKey"])] = row

    def insert(self, table, row):
        if (row["PartitionKey"], row["RowKey"]) in self._t(table):
            raise Conflict()
        self._save(table, row)

    def put(self, table, row):
        self._save(table, row)

    def update(self, table, row, etag):
        cur = self._t(table).get((row["PartitionKey"], row["RowKey"]))
        if not cur or cur["_etag"] != etag:
            raise Conflict()
        self._save(table, row)

    def delete(self, table, pk, rk, etag=None):
        cur = self._t(table).get((pk, rk))
        if not cur or (etag is not None and cur["_etag"] != etag):
            return False
        del self._t(table)[(pk, rk)]
        return True


class TableStore:
    """Azure Table storage through the app's managed identity (no keys)."""

    def __init__(self, account=None):
        from azure.data.tables import TableServiceClient
        from azure.identity import DefaultAzureCredential
        account = account or os.environ["AUTH_STORAGE_ACCOUNT"]
        self._svc = TableServiceClient(f"https://{account}.table.core.windows.net", credential=DefaultAzureCredential())
        self._clients = {}

    def _c(self, table):
        if table not in self._clients:
            self._clients[table] = self._svc.get_table_client(table)
        return self._clients[table]

    @staticmethod
    def _row(entity):
        row = dict(entity)
        row["_etag"] = entity.metadata["etag"]
        return row

    @staticmethod
    def _clean(row):
        return {k: v for k, v in row.items() if k != "_etag"}

    def get(self, table, pk, rk):
        from azure.core.exceptions import ResourceNotFoundError
        try:
            return self._row(self._c(table).get_entity(pk, rk))
        except ResourceNotFoundError:
            return None

    def list(self, table, pk):
        return [self._row(e) for e in self._c(table).query_entities("PartitionKey eq @pk", parameters={"pk": pk})]

    def insert(self, table, row):
        from azure.core.exceptions import ResourceExistsError
        try:
            self._c(table).create_entity(self._clean(row))
        except ResourceExistsError:
            raise Conflict()

    def put(self, table, row):
        from azure.data.tables import UpdateMode
        self._c(table).upsert_entity(self._clean(row), mode=UpdateMode.REPLACE)

    def update(self, table, row, etag):
        from azure.core import MatchConditions
        from azure.core.exceptions import HttpResponseError
        from azure.data.tables import UpdateMode
        try:
            self._c(table).update_entity(self._clean(row), mode=UpdateMode.REPLACE, etag=etag,
                                         match_condition=MatchConditions.IfNotModified)
        except HttpResponseError as e:
            if e.status_code in (404, 409, 412):
                raise Conflict()
            raise

    def delete(self, table, pk, rk, etag=None):
        from azure.core import MatchConditions
        from azure.core.exceptions import HttpResponseError
        client = self._c(table)
        if etag is None:
            if self.get(table, pk, rk) is None:
                return False
            client.delete_entity(pk, rk)
            return True
        try:
            client.delete_entity(pk, rk, etag=etag, match_condition=MatchConditions.IfNotModified)
            return True
        except HttpResponseError as e:
            if e.status_code in (404, 412):
                return False
            raise
