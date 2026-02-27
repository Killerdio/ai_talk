from __future__ import annotations

from typing import Any

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .models import (
    Agent,
    AgentCreate,
    AgentUpdate,
    InjectEventRequest,
    Model,
    ModelCreate,
    ModelTestRequest,
    ModelUpdate,
    Provider,
    ProviderCreate,
    ProviderUpdate,
    Session,
    SessionCreate,
    SessionUpdate,
    Step,
    StepRequest,
    new_id,
)
from .orchestrator import BadRequestError, NotFoundError, StepConflictError, run_one_step
from .providers import chat_completions
from .store import db_dep, now_iso


app = FastAPI(title="Multi-Agent Chat Lab", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def _http(code: int, detail: str) -> HTTPException:
    return HTTPException(status_code=code, detail=detail)


def _created_base() -> tuple[str, str]:
    ts = now_iso()
    return ts, ts


@app.get("/providers", response_model=list[Provider])
def list_providers(data: dict[str, Any] = Depends(db_dep)) -> list[dict[str, Any]]:
    return list(data.get("providers", {}).values())


@app.post("/providers", response_model=Provider)
def create_provider(body: ProviderCreate, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    pid = new_id()
    created_at, updated_at = _created_base()
    provider = body.model_dump()
    provider.update({"id": pid, "created_at": created_at, "updated_at": updated_at})
    data.setdefault("providers", {})[pid] = provider
    return provider


@app.put("/providers/{provider_id}", response_model=Provider)
def update_provider(provider_id: str, body: ProviderUpdate, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    providers = data.setdefault("providers", {})
    provider = providers.get(provider_id)
    if not isinstance(provider, dict):
        raise _http(404, "provider_not_found")
    patch = body.model_dump(exclude_unset=True)
    provider.update(patch)
    provider["updated_at"] = now_iso()
    return provider


@app.delete("/providers/{provider_id}")
def delete_provider(provider_id: str, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    providers = data.setdefault("providers", {})
    if provider_id not in providers:
        raise _http(404, "provider_not_found")
    del providers[provider_id]
    return {"ok": True}


@app.get("/models", response_model=list[Model])
def list_models(data: dict[str, Any] = Depends(db_dep)) -> list[dict[str, Any]]:
    return list(data.get("models", {}).values())


@app.post("/models", response_model=Model)
def create_model(body: ModelCreate, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    if body.provider_id not in data.get("providers", {}):
        raise _http(400, "provider_not_found")
    mid = new_id()
    created_at, updated_at = _created_base()
    model = body.model_dump()
    model.update({"id": mid, "created_at": created_at, "updated_at": updated_at})
    data.setdefault("models", {})[mid] = model
    return model


@app.put("/models/{model_id}", response_model=Model)
def update_model(model_id: str, body: ModelUpdate, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    models = data.setdefault("models", {})
    model = models.get(model_id)
    if not isinstance(model, dict):
        raise _http(404, "model_not_found")
    patch = body.model_dump(exclude_unset=True)
    if "provider_id" in patch and patch["provider_id"] not in data.get("providers", {}):
        raise _http(400, "provider_not_found")
    model.update(patch)
    model["updated_at"] = now_iso()
    return model


@app.delete("/models/{model_id}")
def delete_model(model_id: str, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    models = data.setdefault("models", {})
    if model_id not in models:
        raise _http(404, "model_not_found")
    del models[model_id]
    return {"ok": True}


@app.get("/agents", response_model=list[Agent])
def list_agents(data: dict[str, Any] = Depends(db_dep)) -> list[dict[str, Any]]:
    return list(data.get("agents", {}).values())


@app.post("/agents", response_model=Agent)
def create_agent(body: AgentCreate, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    if body.model_id not in data.get("models", {}):
        raise _http(400, "model_not_found")
    aid = new_id()
    created_at, updated_at = _created_base()
    agent = body.model_dump()
    agent.update({"id": aid, "created_at": created_at, "updated_at": updated_at})
    data.setdefault("agents", {})[aid] = agent
    return agent


@app.put("/agents/{agent_id}", response_model=Agent)
def update_agent(agent_id: str, body: AgentUpdate, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    agents = data.setdefault("agents", {})
    agent = agents.get(agent_id)
    if not isinstance(agent, dict):
        raise _http(404, "agent_not_found")
    patch = body.model_dump(exclude_unset=True)
    if "model_id" in patch and patch["model_id"] not in data.get("models", {}):
        raise _http(400, "model_not_found")
    agent.update(patch)
    agent["updated_at"] = now_iso()
    return agent


@app.delete("/agents/{agent_id}")
def delete_agent(agent_id: str, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    agents = data.setdefault("agents", {})
    if agent_id not in agents:
        raise _http(404, "agent_not_found")
    del agents[agent_id]
    return {"ok": True}


@app.get("/sessions", response_model=list[Session])
def list_sessions(data: dict[str, Any] = Depends(db_dep)) -> list[dict[str, Any]]:
    return list(data.get("sessions", {}).values())


@app.post("/sessions", response_model=Session)
def create_session(body: SessionCreate, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    for aid in body.agent_ids:
        if aid not in data.get("agents", {}):
            raise _http(400, "agent_not_found")
    sid = new_id()
    created_at, updated_at = _created_base()
    session = body.model_dump()
    session.update({"id": sid, "created_at": created_at, "updated_at": updated_at, "turn_index": 0})
    data.setdefault("sessions", {})[sid] = session
    data.setdefault("steps", {})[sid] = []
    return session


@app.put("/sessions/{session_id}", response_model=Session)
def update_session(session_id: str, body: SessionUpdate, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    sessions = data.setdefault("sessions", {})
    session = sessions.get(session_id)
    if not isinstance(session, dict):
        raise _http(404, "session_not_found")
    patch = body.model_dump(exclude_unset=True)
    if "agent_ids" in patch:
        for aid in patch["agent_ids"]:
            if aid not in data.get("agents", {}):
                raise _http(400, "agent_not_found")
    session.update(patch)
    session["updated_at"] = now_iso()
    return session


@app.delete("/sessions/{session_id}")
def delete_session(session_id: str, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    sessions = data.setdefault("sessions", {})
    if session_id not in sessions:
        raise _http(404, "session_not_found")
    del sessions[session_id]
    data.setdefault("steps", {}).pop(session_id, None)
    return {"ok": True}


@app.get("/sessions/{session_id}/steps", response_model=list[Step])
def list_steps(session_id: str, data: dict[str, Any] = Depends(db_dep)) -> list[dict[str, Any]]:
    if session_id not in data.get("sessions", {}):
        raise _http(404, "session_not_found")
    return data.get("steps", {}).get(session_id, [])


@app.post("/sessions/{session_id}/step", response_model=list[Step])
def step_session(session_id: str, body: StepRequest, data: dict[str, Any] = Depends(db_dep)) -> list[dict[str, Any]]:
    try:
        return run_one_step(data, session_id=session_id, request=body.model_dump())
    except StepConflictError as e:
        raise _http(409, str(e))
    except NotFoundError as e:
        raise _http(404, str(e))
    except BadRequestError as e:
        raise _http(400, str(e))


@app.post("/sessions/{session_id}/events", response_model=list[Step])
def inject_event(session_id: str, body: InjectEventRequest, data: dict[str, Any] = Depends(db_dep)) -> list[dict[str, Any]]:
    session = data.get("sessions", {}).get(session_id)
    if not isinstance(session, dict):
        raise _http(404, "session_not_found")
    steps = data.setdefault("steps", {}).setdefault(session_id, [])
    if not isinstance(steps, list):
        steps = []
        data["steps"][session_id] = steps
    sid = new_id()
    step = {
        "id": sid,
        "session_id": session_id,
        "index": len(steps),
        "created_at": now_iso(),
        "type": body.type,
        "actor_agent_id": None,
        "meta": {"text": body.text},
        "input": None,
        "output": None,
    }
    steps.append(step)
    session["updated_at"] = now_iso()
    return [step]


@app.post("/models/{model_id}/test")
def test_model(model_id: str, body: ModelTestRequest, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    model = data.get("models", {}).get(model_id)
    if not isinstance(model, dict):
        raise _http(404, "model_not_found")
    provider_id = model.get("provider_id")
    if not isinstance(provider_id, str):
        raise _http(400, "model_missing_provider")
    provider = data.get("providers", {}).get(provider_id)
    if not isinstance(provider, dict):
        raise _http(404, "provider_not_found")

    params = model.get("params") or {}
    payload: dict[str, Any] = {
        "model": model.get("model_name"),
        "messages": [{"role": "user", "content": body.message}],
        "temperature": params.get("temperature", 0.7),
        "max_tokens": params.get("max_tokens", 64),
    }
    try:
        raw, meta = chat_completions(
            base_url=str(provider.get("base_url")),
            api_url=provider.get("api_url"),
            api_key=provider.get("api_key"),
            default_headers=provider.get("default_headers"),
            payload=payload,
        )
        return {"ok": True, "meta": meta, "output": raw}
    except Exception as e:
        raise _http(400, str(e))


def _redact_provider(p: dict[str, Any]) -> dict[str, Any]:
    out = dict(p)
    if "api_key" in out:
        out["api_key"] = None
    headers = out.get("default_headers")
    if isinstance(headers, dict):
        redacted = {}
        for k, v in headers.items():
            if k.lower() in {"authorization", "x-api-key"}:
                redacted[k] = None
            else:
                redacted[k] = v
        out["default_headers"] = redacted
    return out


@app.get("/sessions/{session_id}/export")
def export_session(session_id: str, data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    session = data.get("sessions", {}).get(session_id)
    if not isinstance(session, dict):
        raise _http(404, "session_not_found")
    steps = data.get("steps", {}).get(session_id, [])
    agent_ids = session.get("agent_ids", [])
    agents = {aid: data.get("agents", {}).get(aid) for aid in agent_ids}
    models: dict[str, Any] = {}
    providers: dict[str, Any] = {}
    for a in agents.values():
        if isinstance(a, dict):
            mid = a.get("model_id")
            if isinstance(mid, str) and mid in data.get("models", {}):
                m = data["models"][mid]
                models[mid] = m
                pid = m.get("provider_id")
                if isinstance(pid, str) and pid in data.get("providers", {}):
                    providers[pid] = _redact_provider(data["providers"][pid])
    return {
        "session": session,
        "steps": steps,
        "agents": {k: v for k, v in agents.items() if isinstance(v, dict)},
        "models": models,
        "providers": providers,
    }


@app.post("/import")
def import_bundle(bundle: dict[str, Any], data: dict[str, Any] = Depends(db_dep)) -> dict[str, Any]:
    session = bundle.get("session")
    if not isinstance(session, dict):
        raise _http(400, "invalid_bundle")
    old_sid = session.get("id")
    if not isinstance(old_sid, str):
        raise _http(400, "invalid_bundle")

    new_sid = new_id()
    session = dict(session)
    session["id"] = new_sid
    session["created_at"] = now_iso()
    session["updated_at"] = now_iso()
    session["turn_index"] = 0

    data.setdefault("sessions", {})[new_sid] = session
    data.setdefault("steps", {})[new_sid] = []

    incoming_steps = bundle.get("steps", [])
    if isinstance(incoming_steps, list):
        remapped: list[dict[str, Any]] = []
        for i, s in enumerate(incoming_steps):
            if not isinstance(s, dict):
                continue
            ns = dict(s)
            ns["id"] = new_id()
            ns["session_id"] = new_sid
            ns["index"] = i
            remapped.append(ns)
        data["steps"][new_sid] = remapped
        session["turn_index"] = len(remapped)

    session["updated_at"] = now_iso()
    return {"session_id": new_sid}
