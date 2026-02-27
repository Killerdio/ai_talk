from __future__ import annotations

from typing import Any

import httpx

from .models import new_id
from .providers import chat_completions
from .store import now_iso


class StepConflictError(Exception):
    pass


class NotFoundError(Exception):
    pass


class BadRequestError(Exception):
    pass


def _agent_name(data: dict[str, Any], agent_id: str) -> str:
    agent = data.get("agents", {}).get(agent_id)
    if isinstance(agent, dict):
        name = agent.get("name")
        if isinstance(name, str) and name.strip():
            return name.strip()
    return agent_id


def _build_transcript(data: dict[str, Any], session_id: str) -> str:
    steps = data.get("steps", {}).get(session_id, [])
    lines: list[str] = []
    for s in steps:
        t = s.get("type")
        if t == "agent_message":
            agent_id = s.get("actor_agent_id")
            content = s.get("output_text")
            if not isinstance(content, str):
                content = s.get("meta", {}).get("text")
            if not isinstance(content, str):
                content = s.get("output", {}).get("choices", [{}])[0].get("message", {}).get("content")
            if not isinstance(content, str):
                content = ""
            if isinstance(agent_id, str):
                lines.append(f"{_agent_name(data, agent_id)}: {content}")
        elif t == "user_message":
            msg = s.get("meta", {}).get("text")
            if not isinstance(msg, str):
                msg = s.get("meta", {}).get("message")
            if isinstance(msg, str) and msg.strip():
                lines.append(f"[user]: {msg.strip()}")
        elif t == "system_event":
            msg = s.get("meta", {}).get("text")
            if not isinstance(msg, str):
                msg = s.get("meta", {}).get("message")
            if isinstance(msg, str) and msg.strip():
                lines.append(f"[system]: {msg.strip()}")
        elif t == "error":
            msg = s.get("meta", {}).get("message")
            if isinstance(msg, str) and msg.strip():
                lines.append(f"[error]: {msg.strip()}")
    return "\n".join(lines)


def run_one_step(data: dict[str, Any], *, session_id: str, request: dict[str, Any]) -> list[dict[str, Any]]:
    session = data.get("sessions", {}).get(session_id)
    if not isinstance(session, dict):
        raise NotFoundError("session_not_found")

    agent_ids = session.get("agent_ids")
    if not isinstance(agent_ids, list) or not agent_ids:
        raise BadRequestError("session_has_no_agents")

    expected_last = request.get("expected_last_step_index")
    steps = data.setdefault("steps", {}).setdefault(session_id, [])
    if not isinstance(steps, list):
        steps = []
        data["steps"][session_id] = steps

    last_index = len(steps) - 1
    if expected_last is not None and expected_last != last_index:
        raise StepConflictError("step_index_conflict")

    mode = request.get("mode") or "round_robin"
    picked_agent_id: str | None = None
    if mode == "pick":
        picked_agent_id = request.get("actor_agent_id")
        if not isinstance(picked_agent_id, str) or picked_agent_id not in agent_ids:
            raise BadRequestError("invalid_actor_agent_id")
    else:
        turn_index = int(session.get("turn_index") or 0)
        picked_agent_id = agent_ids[turn_index % len(agent_ids)]

    agent = data.get("agents", {}).get(picked_agent_id)
    if not isinstance(agent, dict):
        raise NotFoundError("agent_not_found")
    model_id = agent.get("model_id")
    if not isinstance(model_id, str):
        raise BadRequestError("agent_missing_model")

    model = data.get("models", {}).get(model_id)
    if not isinstance(model, dict):
        raise NotFoundError("model_not_found")
    provider_id = model.get("provider_id")
    if not isinstance(provider_id, str):
        raise BadRequestError("model_missing_provider")

    provider = data.get("providers", {}).get(provider_id)
    if not isinstance(provider, dict):
        raise NotFoundError("provider_not_found")

    system_prompt = agent.get("system_prompt") or ""
    if not isinstance(system_prompt, str):
        system_prompt = ""

    transcript = _build_transcript(data, session_id)
    agent_name = _agent_name(data, picked_agent_id)
    nudge = request.get("nudge")
    extra = ""
    if isinstance(nudge, str) and nudge.strip():
        extra = f"\n\n额外指令：{nudge.strip()}\n"

    user_prompt = (
        "这是一个多智能体对话记录（按时间顺序）：\n"
        f"{transcript}\n\n"
        f"请你作为 {agent_name} 继续对话，输出下一条消息。"
        f"{extra}"
    )

    params = model.get("params") or {}
    temperature = params.get("temperature", 0.7)
    max_tokens = params.get("max_tokens", 512)

    payload: dict[str, Any] = {
        "model": model.get("model_name"),
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": temperature,
        "max_tokens": max_tokens,
    }

    step_id = new_id()
    created_at = now_iso()
    index = len(steps)

    try:
        raw, meta = chat_completions(
            base_url=str(provider.get("base_url")),
            api_url=provider.get("api_url"),
            api_key=provider.get("api_key"),
            default_headers=provider.get("default_headers"),
            payload=payload,
        )
        text = (
            raw.get("choices", [{}])[0]
            .get("message", {})
            .get("content")
        )
        if not isinstance(text, str):
            raise BadRequestError("model_response_missing_content")
        step = {
            "id": step_id,
            "session_id": session_id,
            "index": index,
            "created_at": created_at,
            "type": "agent_message",
            "actor_agent_id": picked_agent_id,
            "input": payload,
            "output": raw,
            "meta": {"provider": meta, "text": text},
        }
        steps.append(step)
        session["turn_index"] = int(session.get("turn_index") or 0) + 1
        session["updated_at"] = now_iso()
        return [step]
    except (httpx.HTTPError, BadRequestError, Exception) as e:
        msg = str(e)
        step = {
            "id": step_id,
            "session_id": session_id,
            "index": index,
            "created_at": created_at,
            "type": "error",
            "actor_agent_id": picked_agent_id,
            "input": payload,
            "output": None,
            "meta": {"message": msg},
            "error": {"message": msg},
        }
        steps.append(step)
        session["updated_at"] = now_iso()
        return [step]
