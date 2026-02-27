# Multi-Agent Chat Lab

本项目是一个本地运行的多智能体对话“实验台”：你可以为多个智能体配置提示词与模型连接信息（base_url / api_url / api_key），并通过“下一步”手动单步推进对话，观测每一步的输入输出与错误。

## 目录
- `backend/`：FastAPI + 本地 JSON 存储
- `frontend/`：Vite + React UI

## 启动
### 1) 后端
在仓库根目录执行：

```bash
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.app.main:app --reload --port 8000
```

后端健康检查：

```bash
curl http://localhost:8000/health
```

### 2) 前端

```bash
cd frontend
npm install
npm run dev
```

默认会连接 `http://localhost:8000`。如需修改：

```bash
VITE_API_BASE=http://localhost:8000 npm run dev
```

## 快速体验（离线 mock）
1. Providers 创建一个 `base_url=mock://` 的 provider（前端默认已填）
2. Models 创建一个 model（例如 `mock-model`）绑定该 provider
   - 可点击“测试”验证该 model 是否可用（mock 会直接返回模拟响应）
3. Agents 创建两个 agent，分别绑定该 model，并设置不同 system_prompt
4. Sessions 创建会话，选择这两个 agent
5. Viewer 可先“注入消息”（user_message / system_event），再点“下一步”推进对话
6. Viewer 可勾选“显示原始 JSON”查看每一步的原始请求/响应与耗时信息

## 导出/导入
- Viewer 中“导出到剪贴板”会复制当前 session bundle JSON
- 导出内容会对 Provider 的 `api_key` / 授权 header 做脱敏
- 可将 bundle JSON 粘贴到 Viewer 的导入区，导入后会生成一个新的 session

## 配置持久化
- 后端数据会持久化到 `backend/data/db.json`，重启后端不会丢失 Providers/Models/Agents/Sessions
- 前端会在浏览器本地存储里记住你上次打开的 Tab、选中的 Session，以及 Viewer 的部分开关

如需完全重置：
- 删除 `backend/data/db.json`
- 在浏览器清理本站点的本地存储（localStorage / site data）
