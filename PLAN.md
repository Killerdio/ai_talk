# 计划：多智能体聊天观测器

## 目标
构建一款“多智能体聊天实验台”：你可以创建多个智能体，为每个智能体配置提示词与模型连接信息（如 base_url、api_url、api_key），并以“手动单步”的方式推进对话，同时在界面中观测每一步的消息、工具调用与运行状态。

## 核心范围（MVP）
1. **智能体管理**
   - 新建/编辑/删除智能体
   - 字段：名称、系统提示词、可选用户画像/备注、模型配置引用（或直接绑定）
2. **模型与提供方管理（OpenAI 兼容优先）**
   - 提供方字段：name、base_url、api_url（可选）、api_key、默认 headers
   - 模型字段：providerId、modelName、温度/最大 token 等参数
   - 目标：支持“OpenAI 兼容接口”与“自定义路径”
3. **会话与回放**
   - 创建会话，选择参与智能体
   - 可视化消息流（按时间/按回合）
   - 支持导出/导入会话 JSON（便于复现实验）
4. **手动单步执行**
   - “下一步”按钮：只推进一次行动（例如让某个智能体发言一次，或执行一次工具调用）
   - 可选：步进策略（轮询/指定发言人/基于规则）
5. **观测与调试**
   - 每一步记录：输入上下文、输出消息、耗时、token 使用（若可得）、错误栈
   - 失败可重试、可从某一步“分叉”继续

## 非目标（先不做）
- 自动化大规模并发仿真、复杂权限系统、多租户、云端部署一键化
- 复杂工具生态（先留扩展点）

## 技术路线（推荐）
采用“本地 Web 应用”形态：
- **前端**：React（或 Next.js / Vite 任一），实现配置页 + 会话观测页
- **后端**：Python作为本地控制器
- **通信**：HTTP（REST）用于配置与会话读写；可选 SSE/WebSocket 用于流式输出与实时日志

选择理由：本地运行、迭代快、便于接入不同 LLM Provider；UI 更适合观测。

## 架构草图
### 1) 领域对象
- **Provider**：{ id, name, baseUrl, apiUrl?, apiKey?, defaultHeaders? }
- **Model**：{ id, providerId, modelName, params }
- **Agent**：{ id, name, systemPrompt, modelId, variables? }
- **Session**：{ id, title, agentIds[], createdAt }
- **Step / Event**（关键）：{ id, sessionId, index, actorAgentId?, type, input, output, meta, error? }
  - type 例：agent_message | tool_call | tool_result | system_event | error

### 2) 执行引擎（Orchestrator）
- 负责：构造上下文、选择下一位发言者、调用模型、持久化 Step、返回结果
- **单步接口**：`POST /sessions/:id/step`
  - 入参：strategy（轮询/指定 agent）、可选 user nudge（对下一步的额外指令）
  - 出参：新增的 Step 列表（通常 1 条，若含工具链则可能多条）

### 3) Provider 适配层（可插拔）
- 定义统一接口：`generateChatCompletion(messages, modelConfig, stream?)`
- 先实现 OpenAI-compatible adapter：
  - base_url + api_url 组合：允许用户只填 base_url（默认 /v1/chat/completions），或自定义 api_url 完整路径
  - headers：Authorization / 自定义 header

### 4) 存储
MVP 先用本地文件（JSON/SQLite 二选一）：
- JSON：简单直接，便于导入导出
- SQLite：更稳，查询/过滤体验更好

推荐：MVP 用 JSON，稳定后切 SQLite（或直接 SQLite）。

## UI 页面规划
1. **Providers & Models**
   - 列表 + 编辑表单（测试连接按钮）
2. **Agents**
   - 智能体列表、编辑提示词、选择模型
3. **Sessions**
   - 创建会话（选择参与智能体）
4. **Session Viewer（核心）**
   - 左侧：参与者与步进控制（下一步、指定发言者、回合设置）
   - 中间：消息时间线（按 Step 展示）
   - 右侧：Step 详情（原始请求/响应 JSON、耗时、错误、token）

## 关键交互与状态机
- 会话状态：idle -> stepping -> idle（或 error）
- 单步操作要求幂等/可重试：
  - step 请求带 `expectedLastStepIndex`，避免并发点击导致乱序
- 分叉：从某 step 复制会话，生成新 sessionId，继续单步

## 安全与配置
- api_key 不写入日志；导出会话时默认剔除密钥（或用占位符）
- 本地存储可加一个“敏感信息单独存储”的策略（例如 OS keychain，后续再做）

## 里程碑拆分
### M1：骨架可跑
- 本地后端：Provider/Model/Agent/Session CRUD
- Session Viewer：展示 steps，支持手动下一步

### M2：可观测性增强
- 流式输出（SSE/WebSocket）、详细日志面板
- 导入/导出、分叉、重试

### M3：扩展能力
- 工具调用（函数调用）框架
- 多 Provider 适配（Anthropic/Google/本地 Ollama 等，走兼容层）

## 验收标准（MVP）
- 能配置 ≥2 个智能体，绑定不同模型/不同 base_url
- 能创建会话并通过“下一步”推动对话，steps 持久化并可回放
- 任一步失败可看到错误并重试
- 导出会话 JSON 后可在另一台机器导入并回放（不含 api_key）

