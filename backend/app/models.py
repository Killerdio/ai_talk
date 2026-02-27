from __future__ import annotations

from datetime import datetime
from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, Field


def new_id() -> str:
    return uuid4().hex


class ProviderBase(BaseModel):
    name: str = Field(min_length=1)
    base_url: str = Field(min_length=1)
    api_url: str | None = None
    api_key: str | None = None
    default_headers: dict[str, str] | None = None


class ProviderCreate(ProviderBase):
    pass


class ProviderUpdate(BaseModel):
    name: str | None = None
    base_url: str | None = None
    api_url: str | None = None
    api_key: str | None = None
    default_headers: dict[str, str] | None = None


class Provider(ProviderBase):
    id: str
    created_at: datetime
    updated_at: datetime


class ModelParams(BaseModel):
    temperature: float | None = 0.7
    max_tokens: int | None = 512


class ModelBase(BaseModel):
    provider_id: str
    model_name: str = Field(min_length=1)
    params: ModelParams | None = None


class ModelCreate(ModelBase):
    pass


class ModelUpdate(BaseModel):
    provider_id: str | None = None
    model_name: str | None = None
    params: ModelParams | None = None


class Model(ModelBase):
    id: str
    created_at: datetime
    updated_at: datetime


class AgentBase(BaseModel):
    name: str = Field(min_length=1)
    system_prompt: str | None = None
    model_id: str
    variables: dict[str, Any] | None = None


class AgentCreate(AgentBase):
    pass


class AgentUpdate(BaseModel):
    name: str | None = None
    system_prompt: str | None = None
    model_id: str | None = None
    variables: dict[str, Any] | None = None


class Agent(AgentBase):
    id: str
    created_at: datetime
    updated_at: datetime


class SessionBase(BaseModel):
    title: str = Field(min_length=1)
    agent_ids: list[str] = Field(default_factory=list)


class SessionCreate(SessionBase):
    pass


class SessionUpdate(BaseModel):
    title: str | None = None
    agent_ids: list[str] | None = None


class Session(SessionBase):
    id: str
    created_at: datetime
    updated_at: datetime
    turn_index: int = 0


StepType = Literal["agent_message", "user_message", "system_event", "error"]


class Step(BaseModel):
    id: str
    session_id: str
    index: int
    created_at: datetime
    type: StepType
    actor_agent_id: str | None = None
    input: Any | None = None
    output: Any | None = None
    meta: dict[str, Any] | None = None
    error: Any | None = None


class StepRequest(BaseModel):
    mode: Literal["round_robin", "pick"] = "round_robin"
    actor_agent_id: str | None = None
    nudge: str | None = None
    expected_last_step_index: int | None = None


class InjectEventRequest(BaseModel):
    type: Literal["user_message", "system_event"] = "user_message"
    text: str = Field(min_length=1)


class ModelTestRequest(BaseModel):
    message: str = Field(min_length=1, default="ping")
