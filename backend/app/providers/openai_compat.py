from __future__ import annotations

import time
from typing import Any
from urllib.parse import urljoin

import httpx


def build_chat_completions_url(*, base_url: str, api_url: str | None) -> str:
    if base_url.startswith("mock://"):
        return "mock://chat/completions"
    base = base_url.rstrip("/") + "/"
    if api_url:
        if api_url.startswith("http://") or api_url.startswith("https://"):
            return api_url
        return urljoin(base, api_url.lstrip("/"))
    return urljoin(base, "v1/chat/completions")


def chat_completions(
    *,
    base_url: str,
    api_url: str | None,
    api_key: str | None,
    default_headers: dict[str, str] | None,
    payload: dict[str, Any],
    timeout_s: float = 60.0,
) -> tuple[dict[str, Any], dict[str, Any]]:
    url = build_chat_completions_url(base_url=base_url, api_url=api_url)
    if url.startswith("mock://"):
        text = (
            payload.get("messages", [{}])[-1]
            .get("content", "")
        )
        content = f"[mock] {str(text)[:200]}"
        return (
            {"choices": [{"message": {"role": "assistant", "content": content}}]},
            {"url": url, "status_code": 200, "duration_ms": 0},
        )
    headers: dict[str, str] = {}
    if default_headers:
        headers.update(default_headers)
    if api_key and "authorization" not in {k.lower() for k in headers.keys()}:
        headers["Authorization"] = f"Bearer {api_key}"

    started = time.perf_counter()
    with httpx.Client(timeout=timeout_s) as client:
        resp = client.post(url, headers=headers, json=payload)
    duration_ms = int((time.perf_counter() - started) * 1000)

    meta = {"url": url, "status_code": resp.status_code, "duration_ms": duration_ms}
    resp.raise_for_status()
    data = resp.json()
    return data, meta
