import { useEffect, useMemo, useState } from 'react'
import './App.css'
import { Api } from './api'
import type { Agent, Model, Provider, Session, Step } from './api'

type Tab = 'providers' | 'models' | 'agents' | 'sessions' | 'viewer'

function useLocalStorageState<T>(key: string, initial: T): [T, (v: T | ((prev: T) => T)) => void] {
  const read = () => {
    try {
      const raw = localStorage.getItem(key)
      if (raw == null) return initial
      return JSON.parse(raw) as T
    } catch {
      return initial
    }
  }

  const [value, setValue] = useState<T>(() => read())

  useEffect(() => {
    setValue(read())
  }, [key])

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {}
  }, [key, value])

  return [value, setValue]
}

function isTab(x: unknown): x is Tab {
  return x === 'providers' || x === 'models' || x === 'agents' || x === 'sessions' || x === 'viewer'
}

function readStepText(step: Step): string {
  const meta = step.meta || {}
  const mt = (meta as any).text
  if (typeof mt === 'string') return mt
  const mm = (meta as any).message
  if (typeof mm === 'string') return mm
  const output = step.output as any
  const t = output?.choices?.[0]?.message?.content
  if (typeof t === 'string') return t
  return ''
}

function Json({ value }: { value: unknown }) {
  return <pre className="json">{JSON.stringify(value, null, 2)}</pre>
}

function App() {
  const [rawTab, setRawTab] = useLocalStorageState<unknown>('ui:tab', 'providers')
  const tab: Tab = isTab(rawTab) ? rawTab : 'providers'
  const setTab = (t: Tab) => setRawTab(t)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [providers, setProviders] = useState<Provider[]>([])
  const [models, setModels] = useState<Model[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [sessions, setSessions] = useState<Session[]>([])

  const [selectedSessionId, setSelectedSessionId] = useLocalStorageState<string | null>('ui:selectedSessionId', null)
  const [steps, setSteps] = useState<Step[]>([])

  const sessionById = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions])

  async function refreshAll() {
    const [ps, ms, as, ss] = await Promise.all([
      Api.listProviders(),
      Api.listModels(),
      Api.listAgents(),
      Api.listSessions(),
    ])
    setProviders(ps)
    setModels(ms)
    setAgents(as)
    setSessions(ss)
  }

  async function refreshSteps(sessionId: string) {
    const s = await Api.listSteps(sessionId)
    setSteps(s)
  }

  useEffect(() => {
    ;(async () => {
      try {
        await Api.health()
        await refreshAll()
      } catch (e: any) {
        setError(String(e?.message || e))
      }
    })()
  }, [])

  useEffect(() => {
    if (!selectedSessionId) return
    refreshSteps(selectedSessionId).catch((e) => setError(String((e as any)?.message || e)))
  }, [selectedSessionId])

  useEffect(() => {
    if (!selectedSessionId && tab === 'viewer') setTab('sessions')
  }, [selectedSessionId, tab])

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError(null)
    try {
      await fn()
    } catch (e: any) {
      setError(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  const selectedSession = selectedSessionId ? sessionById.get(selectedSessionId) || null : null

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="title">Multi-Agent Chat Lab</div>
          <div className="subtitle">手动单步推进，多智能体对话观测</div>
        </div>
        <div className="tabs">
          <button className={tab === 'providers' ? 'active' : ''} onClick={() => setTab('providers')}>
            Providers
          </button>
          <button className={tab === 'models' ? 'active' : ''} onClick={() => setTab('models')}>
            Models
          </button>
          <button className={tab === 'agents' ? 'active' : ''} onClick={() => setTab('agents')}>
            Agents
          </button>
          <button className={tab === 'sessions' ? 'active' : ''} onClick={() => setTab('sessions')}>
            Sessions
          </button>
          <button
            className={tab === 'viewer' ? 'active' : ''}
            onClick={() => setTab('viewer')}
            disabled={!selectedSessionId}
            title={!selectedSessionId ? '先选择一个会话' : ''}
          >
            Viewer
          </button>
        </div>
      </header>

      {error ? (
        <div className="banner error">
          <div className="banner-title">错误</div>
          <div className="banner-body">{error}</div>
        </div>
      ) : null}

      <main className="main">
        {tab === 'providers' ? (
          <ProvidersView
            busy={busy}
            providers={providers}
            onCreate={(p) =>
              run(async () => {
                await Api.createProvider(p)
                await refreshAll()
              })
            }
            onUpdate={(id, p) =>
              run(async () => {
                await Api.updateProvider(id, p)
                await refreshAll()
              })
            }
            onDelete={(id) =>
              run(async () => {
                await Api.deleteProvider(id)
                await refreshAll()
              })
            }
          />
        ) : null}

        {tab === 'models' ? (
          <ModelsView
            busy={busy}
            providers={providers}
            models={models}
            onCreate={(m) =>
              run(async () => {
                await Api.createModel(m)
                await refreshAll()
              })
            }
            onUpdate={(id, m) =>
              run(async () => {
                await Api.updateModel(id, m)
                await refreshAll()
              })
            }
            onDelete={(id) =>
              run(async () => {
                await Api.deleteModel(id)
                await refreshAll()
              })
            }
          />
        ) : null}

        {tab === 'agents' ? (
          <AgentsView
            busy={busy}
            models={models}
            agents={agents}
            onCreate={(a) =>
              run(async () => {
                await Api.createAgent(a)
                await refreshAll()
              })
            }
            onUpdate={(id, a) =>
              run(async () => {
                await Api.updateAgent(id, a)
                await refreshAll()
              })
            }
            onDelete={(id) =>
              run(async () => {
                await Api.deleteAgent(id)
                await refreshAll()
              })
            }
          />
        ) : null}

        {tab === 'sessions' ? (
          <SessionsView
            busy={busy}
            agents={agents}
            sessions={sessions}
            selectedSessionId={selectedSessionId}
            onSelect={(id) => {
              setSelectedSessionId(id)
              setTab('viewer')
            }}
            onCreate={(s) =>
              run(async () => {
                const created = await Api.createSession(s)
                await refreshAll()
                setSelectedSessionId(created.id)
                setTab('viewer')
              })
            }
            onDelete={(id) =>
              run(async () => {
                await Api.deleteSession(id)
                await refreshAll()
                if (selectedSessionId === id) {
                  setSelectedSessionId(null)
                  setSteps([])
                }
              })
            }
          />
        ) : null}

        {tab === 'viewer' ? (
          <ViewerView
            busy={busy}
            session={selectedSession}
            agents={agents}
            steps={steps}
            onRefresh={() =>
              selectedSessionId
                ? run(async () => {
                    await refreshSteps(selectedSessionId)
                  })
                : Promise.resolve()
            }
            onStep={(req) =>
              selectedSessionId
                ? run(async () => {
                    const last = steps.length ? steps[steps.length - 1].index : -1
                    const out = await Api.step(selectedSessionId, { ...req, expected_last_step_index: last })
                    setSteps((prev) => [...prev, ...out])
                    await refreshAll()
                  })
                : Promise.resolve()
            }
            onInject={(ev) =>
              selectedSessionId
                ? run(async () => {
                    const out = await Api.injectEvent(selectedSessionId, ev)
                    setSteps((prev) => [...prev, ...out])
                    await refreshAll()
                  })
                : Promise.resolve()
            }
            onExport={() =>
              selectedSessionId
                ? run(async () => {
                    const bundle = await Api.exportSession(selectedSessionId)
                    await navigator.clipboard.writeText(JSON.stringify(bundle, null, 2))
                  })
                : Promise.resolve()
            }
            onImport={(text) =>
              run(async () => {
                const bundle = JSON.parse(text)
                const res = await Api.importBundle(bundle)
                await refreshAll()
                setSelectedSessionId(res.session_id)
                setTab('viewer')
              })
            }
          />
        ) : null}
      </main>

      <footer className="footer">
        <div className="muted">
          API: <span className="mono">{(import.meta as any).env?.VITE_API_BASE || 'http://localhost:8000'}</span>
        </div>
      </footer>
    </div>
  )
}

export default App

function ProvidersView({
  busy,
  providers,
  onCreate,
  onUpdate,
  onDelete,
}: {
  busy: boolean
  providers: Provider[]
  onCreate: (p: { name: string; base_url: string; api_url?: string; api_key?: string }) => void
  onUpdate: (id: string, p: { name?: string; base_url?: string; api_url?: string | null; api_key?: string | null }) => void
  onDelete: (id: string) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('mock')
  const [baseUrl, setBaseUrl] = useState('mock://')
  const [apiUrl, setApiUrl] = useState('')
  const [apiKey, setApiKey] = useState('')

  function reset() {
    setEditingId(null)
    setName('mock')
    setBaseUrl('mock://')
    setApiUrl('')
    setApiKey('')
  }

  return (
    <section className="panel">
      <h2>Providers</h2>
      <div className="grid2">
        <div className="card">
          <div className="card-title">{editingId ? '编辑 Provider' : '新增 Provider'}</div>
          <div className="form">
            <label>
              名称
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如 openai / deepseek / mock" />
            </label>
            <label>
              base_url
              <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="例如 https://api.openai.com" />
            </label>
            <label>
              api_url（可选）
              <input value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} placeholder="例如 /v1/chat/completions" />
            </label>
            <label>
              api_key（可选）
              <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="不会在导出中保留" />
            </label>
            {!editingId ? (
              <button
                disabled={busy || !name.trim() || !baseUrl.trim()}
                onClick={() => onCreate({ name: name.trim(), base_url: baseUrl.trim(), api_url: apiUrl.trim() || undefined, api_key: apiKey.trim() || undefined })}
              >
                创建
              </button>
            ) : (
              <div className="actions">
                <button
                  disabled={busy || !name.trim() || !baseUrl.trim()}
                  onClick={() =>
                    onUpdate(editingId, {
                      name: name.trim(),
                      base_url: baseUrl.trim(),
                      api_url: apiUrl.trim() ? apiUrl.trim() : null,
                      api_key: apiKey.trim() ? apiKey.trim() : null,
                    })
                  }
                >
                  保存
                </button>
                <button disabled={busy} onClick={reset}>
                  取消
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-title">已有 Providers</div>
          <div className="list">
            {providers.length === 0 ? <div className="muted">暂无</div> : null}
            {providers.map((p) => (
              <div key={p.id} className="row">
                <div className="row-main">
                  <div className="row-title">{p.name}</div>
                  <div className="row-sub mono">
                    {p.base_url}
                    {p.api_url ? `  ${p.api_url}` : ''}
                  </div>
                </div>
                <div className="row-actions">
                  <button
                    disabled={busy}
                    onClick={() => {
                      setEditingId(p.id)
                      setName(p.name || '')
                      setBaseUrl(p.base_url || '')
                      setApiUrl(p.api_url || '')
                      setApiKey('')
                    }}
                  >
                    编辑
                  </button>
                  <button className="danger" disabled={busy} onClick={() => onDelete(p.id)}>
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function ModelsView({
  busy,
  providers,
  models,
  onCreate,
  onUpdate,
  onDelete,
}: {
  busy: boolean
  providers: Provider[]
  models: Model[]
  onCreate: (m: { provider_id: string; model_name: string; params?: { temperature?: number | null; max_tokens?: number | null } | null }) => void
  onUpdate: (id: string, m: { provider_id?: string; model_name?: string; params?: { temperature?: number | null; max_tokens?: number | null } | null }) => void
  onDelete: (id: string) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [providerId, setProviderId] = useState<string>('')
  const [modelName, setModelName] = useState('mock-model')
  const [temperature, setTemperature] = useState('0.7')
  const [maxTokens, setMaxTokens] = useState('256')
  const [testMessage, setTestMessage] = useState('ping')
  const [lastTest, setLastTest] = useState<any>(null)

  useEffect(() => {
    if (!providerId && providers.length) setProviderId(providers[0].id)
  }, [providerId, providers])

  function reset() {
    setEditingId(null)
    setProviderId(providers[0]?.id || '')
    setModelName('mock-model')
    setTemperature('0.7')
    setMaxTokens('256')
  }

  return (
    <section className="panel">
      <h2>Models</h2>
      <div className="grid2">
        <div className="card">
          <div className="card-title">{editingId ? '编辑 Model' : '新增 Model'}</div>
          <div className="form">
            <label>
              Provider
              <select value={providerId} onChange={(e) => setProviderId(e.target.value)}>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              model_name
              <input value={modelName} onChange={(e) => setModelName(e.target.value)} placeholder="例如 gpt-4.1-mini" />
            </label>
            <label>
              temperature
              <input value={temperature} onChange={(e) => setTemperature(e.target.value)} />
            </label>
            <label>
              max_tokens
              <input value={maxTokens} onChange={(e) => setMaxTokens(e.target.value)} />
            </label>
            {!editingId ? (
              <button
                disabled={busy || !providerId || !modelName.trim()}
                onClick={() =>
                  onCreate({
                    provider_id: providerId,
                    model_name: modelName.trim(),
                    params: { temperature: Number(temperature), max_tokens: Number(maxTokens) },
                  })
                }
              >
                创建
              </button>
            ) : (
              <div className="actions">
                <button
                  disabled={busy || !providerId || !modelName.trim()}
                  onClick={() =>
                    onUpdate(editingId, {
                      provider_id: providerId,
                      model_name: modelName.trim(),
                      params: { temperature: Number(temperature), max_tokens: Number(maxTokens) },
                    })
                  }
                >
                  保存
                </button>
                <button disabled={busy} onClick={reset}>
                  取消
                </button>
              </div>
            )}
            <div className="divider" />
            <label>
              测试消息
              <input value={testMessage} onChange={(e) => setTestMessage(e.target.value)} />
            </label>
            {lastTest ? (
              <div>
                <div className="muted">最近一次测试结果</div>
                <Json value={lastTest} />
              </div>
            ) : null}
          </div>
        </div>
        <div className="card">
          <div className="card-title">已有 Models</div>
          <div className="list">
            {models.length === 0 ? <div className="muted">暂无</div> : null}
            {models.map((m) => (
              <div key={m.id} className="row">
                <div className="row-main">
                  <div className="row-title">{m.model_name}</div>
                  <div className="row-sub mono">
                    provider={(providers.find((p) => p.id === m.provider_id)?.name || m.provider_id)} temp={m.params?.temperature ?? 0.7} max={m.params?.max_tokens ?? 512}
                  </div>
                </div>
                <div className="row-actions">
                  <button
                    disabled={busy}
                    onClick={() => {
                      setEditingId(m.id)
                      setProviderId(m.provider_id)
                      setModelName(m.model_name || '')
                      setTemperature(String(m.params?.temperature ?? 0.7))
                      setMaxTokens(String(m.params?.max_tokens ?? 512))
                    }}
                  >
                    编辑
                  </button>
                  <button
                    disabled={busy}
                    onClick={async () => {
                      try {
                        const res = await Api.testModel(m.id, { message: testMessage.trim() || 'ping' })
                        setLastTest({ model_id: m.id, ...res })
                      } catch (e: any) {
                        setLastTest({ model_id: m.id, ok: false, error: String(e?.message || e) })
                      }
                    }}
                  >
                    测试
                  </button>
                  <button className="danger" disabled={busy} onClick={() => onDelete(m.id)}>
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function AgentsView({
  busy,
  models,
  agents,
  onCreate,
  onUpdate,
  onDelete,
}: {
  busy: boolean
  models: Model[]
  agents: Agent[]
  onCreate: (a: { name: string; model_id: string; system_prompt?: string }) => void
  onUpdate: (id: string, a: { name?: string; model_id?: string; system_prompt?: string | null }) => void
  onDelete: (id: string) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('Agent A')
  const [modelId, setModelId] = useState<string>('')
  const [systemPrompt, setSystemPrompt] = useState('你是一个参与多智能体对话的助手。请简洁、清晰地回应。')

  useEffect(() => {
    if (!modelId && models.length) setModelId(models[0].id)
  }, [modelId, models])

  function reset() {
    setEditingId(null)
    setName('Agent A')
    setModelId(models[0]?.id || '')
    setSystemPrompt('你是一个参与多智能体对话的助手。请简洁、清晰地回应。')
  }

  return (
    <section className="panel">
      <h2>Agents</h2>
      <div className="grid2">
        <div className="card">
          <div className="card-title">{editingId ? '编辑 Agent' : '新增 Agent'}</div>
          <div className="form">
            <label>
              名称
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label>
              Model
              <select value={modelId} onChange={(e) => setModelId(e.target.value)}>
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.model_name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              system_prompt
              <textarea value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} rows={6} />
            </label>
            {!editingId ? (
              <button disabled={busy || !name.trim() || !modelId} onClick={() => onCreate({ name: name.trim(), model_id: modelId, system_prompt: systemPrompt })}>
                创建
              </button>
            ) : (
              <div className="actions">
                <button
                  disabled={busy || !name.trim() || !modelId}
                  onClick={() => onUpdate(editingId, { name: name.trim(), model_id: modelId, system_prompt: systemPrompt })}
                >
                  保存
                </button>
                <button disabled={busy} onClick={reset}>
                  取消
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="card">
          <div className="card-title">已有 Agents</div>
          <div className="list">
            {agents.length === 0 ? <div className="muted">暂无</div> : null}
            {agents.map((a) => (
              <div key={a.id} className="row">
                <div className="row-main">
                  <div className="row-title">{a.name}</div>
                  <div className="row-sub mono">model={(models.find((m) => m.id === a.model_id)?.model_name || a.model_id)}</div>
                </div>
                <div className="row-actions">
                  <button
                    disabled={busy}
                    onClick={() => {
                      setEditingId(a.id)
                      setName(a.name || '')
                      setModelId(a.model_id || (models[0]?.id || ''))
                      setSystemPrompt(a.system_prompt || '')
                    }}
                  >
                    编辑
                  </button>
                  <button className="danger" disabled={busy} onClick={() => onDelete(a.id)}>
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function SessionsView({
  busy,
  agents,
  sessions,
  selectedSessionId,
  onSelect,
  onCreate,
  onDelete,
}: {
  busy: boolean
  agents: Agent[]
  sessions: Session[]
  selectedSessionId: string | null
  onSelect: (id: string) => void
  onCreate: (s: { title: string; agent_ids: string[] }) => void
  onDelete: (id: string) => void
}) {
  const [title, setTitle] = useState('实验会话')
  const [picked, setPicked] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (agents.length && Object.keys(picked).length === 0) {
      const next: Record<string, boolean> = {}
      for (const a of agents.slice(0, 2)) next[a.id] = true
      setPicked(next)
    }
  }, [agents, picked])

  const agentIds = agents.filter((a) => picked[a.id]).map((a) => a.id)

  return (
    <section className="panel">
      <h2>Sessions</h2>
      <div className="grid2">
        <div className="card">
          <div className="card-title">创建会话</div>
          <div className="form">
            <label>
              标题
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <div className="field">
              <div className="label">参与智能体</div>
              <div className="checks">
                {agents.map((a) => (
                  <label key={a.id} className="check">
                    <input
                      type="checkbox"
                      checked={!!picked[a.id]}
                      onChange={(e) => setPicked((p) => ({ ...p, [a.id]: e.target.checked }))}
                    />
                    <span>{a.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <button disabled={busy || !title.trim() || agentIds.length === 0} onClick={() => onCreate({ title: title.trim(), agent_ids: agentIds })}>
              创建并进入 Viewer
            </button>
          </div>
        </div>
        <div className="card">
          <div className="card-title">已有会话</div>
          <div className="list">
            {sessions.length === 0 ? <div className="muted">暂无</div> : null}
            {sessions.map((s) => (
              <div key={s.id} className={`row ${selectedSessionId === s.id ? 'selected' : ''}`}>
                <div className="row-main">
                  <div className="row-title">{s.title}</div>
                  <div className="row-sub mono">
                    agents={s.agent_ids.length} turn_index={s.turn_index}
                  </div>
                </div>
                <div className="row-actions">
                  <button disabled={busy} onClick={() => onSelect(s.id)}>
                    打开
                  </button>
                  <button className="danger" disabled={busy} onClick={() => onDelete(s.id)}>
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function ViewerView({
  busy,
  session,
  agents,
  steps,
  onStep,
  onInject,
  onRefresh,
  onExport,
  onImport,
}: {
  busy: boolean
  session: Session | null
  agents: Agent[]
  steps: Step[]
  onStep: (req: { mode: 'round_robin' | 'pick'; actor_agent_id?: string | null; nudge?: string | null }) => void
  onInject: (ev: { type: 'user_message' | 'system_event'; text: string }) => void
  onRefresh: () => void
  onExport: () => void
  onImport: (text: string) => void
}) {
  const sid = session?.id || 'none'
  const [mode, setMode] = useLocalStorageState<'round_robin' | 'pick'>(`viewer:${sid}:mode`, 'round_robin')
  const [actorAgentId, setActorAgentId] = useLocalStorageState<string>(`viewer:${sid}:actorAgentId`, '')
  const [nudge, setNudge] = useState<string>('')
  const [injectType, setInjectType] = useState<'user_message' | 'system_event'>('user_message')
  const [injectText, setInjectText] = useState<string>('')
  const [showRaw, setShowRaw] = useLocalStorageState<boolean>(`viewer:${sid}:showRaw`, false)
  const [importText, setImportText] = useState('')

  useEffect(() => {
    if (!session?.agent_ids?.length) return
    if (!actorAgentId || !session.agent_ids.includes(actorAgentId)) setActorAgentId(session.agent_ids[0])
  }, [actorAgentId, session])

  if (!session) {
    return (
      <section className="panel">
        <h2>Viewer</h2>
        <div className="muted">先在 Sessions 中创建或选择一个会话。</div>
      </section>
    )
  }

  const sessionAgents = agents.filter((a) => session.agent_ids.includes(a.id))
  const agentNameById = useMemo(() => new Map(sessionAgents.map((a) => [a.id, a.name])), [sessionAgents])

  return (
    <section className="panel">
      <div className="viewer-head">
        <h2>Viewer</h2>
        <div className="viewer-meta mono">
          session_id={session.id} steps={steps.length} turn_index={session.turn_index}
        </div>
      </div>
      <div className="grid2">
        <div className="card">
          <div className="card-title">单步控制</div>
          <div className="form">
            <label>
              模式
              <select value={mode} onChange={(e) => setMode(e.target.value as any)}>
                <option value="round_robin">round_robin</option>
                <option value="pick">pick</option>
              </select>
            </label>
            <label>
              发言智能体
              <select value={actorAgentId} onChange={(e) => setActorAgentId(e.target.value)} disabled={mode !== 'pick'}>
                {sessionAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              nudge（可选）
              <textarea value={nudge} onChange={(e) => setNudge(e.target.value)} rows={4} placeholder="给下一步加一条额外指令" />
            </label>
            <div className="actions">
              <button disabled={busy} onClick={() => onStep({ mode, actor_agent_id: mode === 'pick' ? actorAgentId : null, nudge: nudge.trim() || null })}>
                下一步
              </button>
              <button disabled={busy} onClick={onRefresh}>
                刷新
              </button>
              <button disabled={busy} onClick={onExport}>
                导出到剪贴板
              </button>
            </div>
            <div className="divider" />
            <div className="field">
              <div className="label">注入消息</div>
              <div className="form">
                <label>
                  类型
                  <select value={injectType} onChange={(e) => setInjectType(e.target.value as any)}>
                    <option value="user_message">user_message</option>
                    <option value="system_event">system_event</option>
                  </select>
                </label>
                <label>
                  内容
                  <textarea value={injectText} onChange={(e) => setInjectText(e.target.value)} rows={4} placeholder="写一条用户消息或系统事件，作为上下文的一部分" />
                </label>
                <button
                  disabled={busy || !injectText.trim()}
                  onClick={() => {
                    onInject({ type: injectType, text: injectText.trim() })
                    setInjectText('')
                  }}
                >
                  注入
                </button>
              </div>
            </div>
            <label className="check">
              <input type="checkbox" checked={showRaw} onChange={(e) => setShowRaw(e.target.checked)} />
              <span>显示原始 JSON</span>
            </label>
            <div className="divider" />
            <label>
              导入（粘贴 bundle JSON）
              <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={6} placeholder='{"session":...}' />
            </label>
            <button disabled={busy || !importText.trim()} onClick={() => onImport(importText)}>
              导入并打开
            </button>
          </div>
        </div>
        <div className="card">
          <div className="card-title">时间线</div>
          <div className="timeline">
            {steps.length === 0 ? <div className="muted">暂无 step，点“下一步”生成。</div> : null}
            {steps.map((s) => (
              <div key={s.id} className={`bubble ${s.type === 'error' ? 'bubble-error' : ''}`}>
                <div className="bubble-head">
                  <div className="bubble-title">
                    #{s.index} {s.type}
                  </div>
                  <div className="bubble-sub mono">
                    {s.actor_agent_id ? agentNameById.get(s.actor_agent_id) || s.actor_agent_id : '-'}
                    {s.type === 'agent_message' && (s.meta as any)?.provider?.duration_ms != null ? ` ${(s.meta as any).provider.duration_ms}ms` : ''}
                    {s.type === 'agent_message' && (s.meta as any)?.provider?.status_code != null ? ` ${(s.meta as any).provider.status_code}` : ''}
                  </div>
                </div>
                <div className="bubble-body">{readStepText(s) || <span className="muted">(无文本内容)</span>}</div>
                {showRaw ? (
                  <div className="bubble-raw">
                    <Json value={s} />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
