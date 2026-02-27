from __future__ import annotations

import json
import inspect
import functools
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Generator, TypedDict


class Db(TypedDict):
    providers: dict[str, dict[str, Any]]
    models: dict[str, dict[str, Any]]
    agents: dict[str, dict[str, Any]]
    sessions: dict[str, dict[str, Any]]
    steps: dict[str, list[dict[str, Any]]]


_lock = threading.Lock()


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def db_path() -> Path:
    return Path(__file__).resolve().parents[1] / "data" / "db.json"


def _empty_db() -> Db:
    return {"providers": {}, "models": {}, "agents": {}, "sessions": {}, "steps": {}}


def read_db() -> Db:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        data: Db = _empty_db()
        write_db(data)
        return data
    raw = path.read_text(encoding="utf-8")
    if not raw.strip():
        data = _empty_db()
        write_db(data)
        return data
    loaded = json.loads(raw)
    data = _empty_db()
    for k in data.keys():
        if k in loaded and isinstance(loaded[k], dict):
            data[k] = loaded[k]
    if "steps" in loaded and isinstance(loaded["steps"], dict):
        data["steps"] = loaded["steps"]
    return data


def write_db(data: Db) -> None:
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def with_db(fn):
    sig = inspect.signature(fn)
    params = list(sig.parameters.values())
    if params and params[0].name == "data":
        public_sig = sig.replace(parameters=params[1:])
    else:
        public_sig = sig

    @functools.wraps(fn)
    def wrapped(*args, **kwargs):
        with _lock:
            data = read_db()
            result = fn(data, *args, **kwargs)
            write_db(data)
            return result

    wrapped.__signature__ = public_sig  # type: ignore[attr-defined]
    return wrapped


def db_dep() -> Generator[Db, None, None]:
    with _lock:
        data = read_db()
        try:
            yield data
        finally:
            write_db(data)
