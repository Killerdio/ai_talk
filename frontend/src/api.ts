export type Provider = {
  id: string
  name: string
  base_url: string
  api_url?: string | null
  api_key?: string | null
  default_headers?: Record<string, string> | null
  created_at: string
  updated_at: string
}

export type ModelParams = {
  temperature?: number | null
  max_tokens?: number | null
}

export type Model = {
  id: string
  provider_id: string
  model_name: string
  params?: ModelParams | null
  created_at: string
  updated_at: string
}

export type Agent = {
  id: string
  name: string
  system_prompt?: string | null
  model_id: string
  variables?: Record<string, unknown> | null
  created_at: string
  updated_at: string
}

export type Session = {
  id: string
  title: string
  agent_ids: string[]
  created_at: string
  updated_at: string
  turn_index: number
}

export type Step = {
  id: string
  session_id: string
  index: number
  created_at: string
  type: 'agent_message' | 'user_message' | 'system_event' | 'error'
  actor_agent_id?: string | null
  input?: unknown
  output?: unknown
  meta?: Record<string, unknown> | null
  error?: unknown
}

export type StepRequest = {
  mode?: 'round_robin' | 'pick'
  actor_agent_id?: string | null
  nudge?: string | null
  expected_last_step_index?: number | null
}

export type InjectEventRequest = {
  type: 'user_message' | 'system_event'
  text: string
}

const API_BASE = (import.meta as any).env?.VITE_API_BASE || 'http://localhost:8000'

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  })
  if (!resp.ok) {
    let detail = `${resp.status} ${resp.statusText}`
    try {
      const j = await resp.json()
      if (j?.detail) detail = String(j.detail)
    } catch {}
    throw new Error(detail)
  }
  return (await resp.json()) as T
}

export const Api = {
  health: () => api<{ status: string }>('/health'),

  listProviders: () => api<Provider[]>('/providers'),
  createProvider: (body: Pick<Provider, 'name' | 'base_url'> & Partial<Provider>) =>
    api<Provider>('/providers', { method: 'POST', body: JSON.stringify(body) }),
  updateProvider: (id: string, body: Partial<Provider>) =>
    api<Provider>(`/providers/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteProvider: (id: string) => api<{ ok: boolean }>(`/providers/${id}`, { method: 'DELETE' }),

  listModels: () => api<Model[]>('/models'),
  createModel: (body: Pick<Model, 'provider_id' | 'model_name'> & { params?: ModelParams | null }) =>
    api<Model>('/models', { method: 'POST', body: JSON.stringify(body) }),
  updateModel: (id: string, body: Partial<Model>) =>
    api<Model>(`/models/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteModel: (id: string) => api<{ ok: boolean }>(`/models/${id}`, { method: 'DELETE' }),

  listAgents: () => api<Agent[]>('/agents'),
  createAgent: (body: Pick<Agent, 'name' | 'model_id'> & Partial<Agent>) =>
    api<Agent>('/agents', { method: 'POST', body: JSON.stringify(body) }),
  updateAgent: (id: string, body: Partial<Agent>) =>
    api<Agent>(`/agents/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteAgent: (id: string) => api<{ ok: boolean }>(`/agents/${id}`, { method: 'DELETE' }),

  listSessions: () => api<Session[]>('/sessions'),
  createSession: (body: Pick<Session, 'title' | 'agent_ids'>) =>
    api<Session>('/sessions', { method: 'POST', body: JSON.stringify(body) }),
  updateSession: (id: string, body: Partial<Session>) =>
    api<Session>(`/sessions/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteSession: (id: string) => api<{ ok: boolean }>(`/sessions/${id}`, { method: 'DELETE' }),

  listSteps: (sessionId: string) => api<Step[]>(`/sessions/${sessionId}/steps`),
  step: (sessionId: string, body: StepRequest) =>
    api<Step[]>(`/sessions/${sessionId}/step`, { method: 'POST', body: JSON.stringify(body) }),
  injectEvent: (sessionId: string, body: InjectEventRequest) =>
    api<Step[]>(`/sessions/${sessionId}/events`, { method: 'POST', body: JSON.stringify(body) }),

  testModel: (modelId: string, body: { message: string }) =>
    api<{ ok: boolean; meta: any; output: any }>(`/models/${modelId}/test`, { method: 'POST', body: JSON.stringify(body) }),

  exportSession: (sessionId: string) => api<any>(`/sessions/${sessionId}/export`),
  importBundle: (bundle: any) => api<{ session_id: string }>('/import', { method: 'POST', body: JSON.stringify(bundle) }),
}
