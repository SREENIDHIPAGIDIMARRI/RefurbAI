"""Persistence: MongoDB when MONGO_URL is set, JSON files otherwise."""

from __future__ import annotations

import json
import logging
import threading
from pathlib import Path

from . import config

log = logging.getLogger(__name__)


class FileStore:
    kind = "file"

    def __init__(self, root: Path):
        self.dir = root / "inspections"
        self.dir.mkdir(parents=True, exist_ok=True)
        self.settings_path = root / "settings.json"
        self._lock = threading.Lock()

    def save(self, doc: dict) -> None:
        with self._lock:
            tmp = self.dir / f"{doc['id']}.json.tmp"
            tmp.write_text(json.dumps(doc), encoding="utf-8")
            tmp.replace(self.dir / f"{doc['id']}.json")

    def get(self, inspection_id: str) -> dict | None:
        path = self.dir / f"{inspection_id}.json"
        if not path.is_file() or path.parent != self.dir:
            return None
        return json.loads(path.read_text(encoding="utf-8"))

    def all(self) -> list[dict]:
        docs = []
        for path in self.dir.glob("*.json"):
            try:
                docs.append(json.loads(path.read_text(encoding="utf-8")))
            except ValueError:
                log.warning("Skipping unreadable record %s", path)
        return sorted(docs, key=lambda d: d["created_at"], reverse=True)

    def delete(self, inspection_id: str) -> bool:
        path = self.dir / f"{inspection_id}.json"
        if path.is_file():
            path.unlink()
            return True
        return False

    def load_settings(self) -> dict:
        if self.settings_path.exists():
            return json.loads(self.settings_path.read_text(encoding="utf-8"))
        return {}

    def save_settings(self, settings: dict) -> None:
        self.settings_path.write_text(json.dumps(settings, indent=2), encoding="utf-8")


class MongoStore:
    kind = "mongodb"

    def __init__(self, url: str, db: str):
        from pymongo import DESCENDING, MongoClient

        self.client = MongoClient(url, serverSelectionTimeoutMS=4000)
        self.client.admin.command("ping")
        self.db = self.client[db]
        self.inspections = self.db["inspections"]
        self.inspections.create_index("id", unique=True)
        self.inspections.create_index([("created_at", DESCENDING)])
        self.settings = self.db["settings"]

    def save(self, doc: dict) -> None:
        self.inspections.replace_one({"id": doc["id"]}, doc, upsert=True)

    def get(self, inspection_id: str) -> dict | None:
        return self.inspections.find_one({"id": inspection_id}, {"_id": 0})

    def all(self) -> list[dict]:
        return list(self.inspections.find({}, {"_id": 0}).sort("created_at", -1))

    def delete(self, inspection_id: str) -> bool:
        return self.inspections.delete_one({"id": inspection_id}).deleted_count > 0

    def load_settings(self) -> dict:
        doc = self.settings.find_one({"_key": "runtime"}, {"_id": 0, "_key": 0})
        return doc or {}

    def save_settings(self, settings: dict) -> None:
        self.settings.replace_one({"_key": "runtime"}, {"_key": "runtime", **settings}, upsert=True)


def create_store():
    if config.MONGO_URL:
        try:
            store = MongoStore(config.MONGO_URL, config.MONGO_DB)
            log.info("Using MongoDB store")
            return store
        except Exception as exc:  # noqa: BLE001
            log.warning("MongoDB unavailable (%s); falling back to file store", exc)
    return FileStore(config.DATA_DIR)
