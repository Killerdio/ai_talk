from __future__ import annotations

import json
import sys
import urllib.request
import urllib.error


BASE = "http://127.0.0.1:8000"


def req(method: str, path: str, body: object | None = None) -> object:
    url = BASE + path
    data = None
    headers = {"Content-Type": "application/json"}
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r) as resp:
            return json.load(resp)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"http_{e.code} {raw}") from e


def main() -> int:
    health = req("GET", "/health")
    if not isinstance(health, dict) or health.get("status") != "ok":
        print("health_failed", health)
        return 1

    provider = req(
        "POST",
        "/providers",
        {"name": "mock", "base_url": "mock://", "api_key": "SECRET"},
    )
    model = req(
        "POST",
        "/models",
        {"provider_id": provider["id"], "model_name": "mock-model", "params": {"temperature": 0.1, "max_tokens": 64}},
    )
    test_res = req("POST", f"/models/{model['id']}/test", {"message": "ping"})
    if not isinstance(test_res, dict) or not test_res.get("ok"):
        print("model_test_failed", test_res)
        return 1
    a1 = req("POST", "/agents", {"name": "Agent A", "model_id": model["id"], "system_prompt": "你是A。"})
    a2 = req("POST", "/agents", {"name": "Agent B", "model_id": model["id"], "system_prompt": "你是B。"})
    session = req("POST", "/sessions", {"title": "smoke", "agent_ids": [a1["id"], a2["id"]]})

    s0 = req("GET", f"/sessions/{session['id']}/steps")
    if not isinstance(s0, list) or len(s0) != 0:
        print("steps_not_empty", s0)
        return 1

    ev1 = req("POST", f"/sessions/{session['id']}/events", {"type": "user_message", "text": "你好"})
    ev2 = req("POST", f"/sessions/{session['id']}/events", {"type": "system_event", "text": "规则：简洁回答"})
    if not (isinstance(ev1, list) and isinstance(ev2, list) and ev1 and ev2):
        print("inject_failed", ev1, ev2)
        return 1

    st1 = req("POST", f"/sessions/{session['id']}/step", {"mode": "round_robin"})
    st2 = req("POST", f"/sessions/{session['id']}/step", {"mode": "round_robin"})
    if not (isinstance(st1, list) and isinstance(st2, list) and st1 and st2):
        print("step_failed", st1, st2)
        return 1
    if st1[0].get("index") != 2 or st2[0].get("index") != 3:
        print("index_failed", st1[0].get("index"), st2[0].get("index"))
        return 1

    actor1 = st1[0].get("actor_agent_id")
    actor2 = st2[0].get("actor_agent_id")
    if actor1 == actor2:
        print("round_robin_failed", actor1, actor2)
        return 1

    bundle = req("GET", f"/sessions/{session['id']}/export")
    pid = provider["id"]
    exported_key = bundle.get("providers", {}).get(pid, {}).get("api_key")
    if exported_key is not None:
        print("redaction_failed", exported_key)
        return 1

    imported = req("POST", "/import", bundle)
    if not isinstance(imported, dict) or "session_id" not in imported:
        print("import_failed", imported)
        return 1

    imported_steps = req("GET", f"/sessions/{imported['session_id']}/steps")
    if not isinstance(imported_steps, list) or len(imported_steps) < 2:
        print("import_steps_failed", imported_steps)
        return 1

    print(json.dumps({"ok": True, "session_id": session["id"], "imported_session_id": imported["session_id"]}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
