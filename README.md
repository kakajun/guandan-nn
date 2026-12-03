# 掼蛋 AI 对战（guandan-nn）

参考 `poker-game-fastrun-plus` 的 Vue 3 + FastAPI 构造，规则改用 DanKS 的掼蛋引擎。

- 后端：`src/api/` FastAPI 会话层 + `src/guandan/engine/` DanKS 规则引擎（进贡、还贡、接风、升级、过 A、逢人配）。
- 前端：`front/` Vue 3 + TypeScript + Vite + Pinia，四人牌桌、记牌器、推荐出牌与托管。
- AI：规则启发式 AI（`rule-smart` / `rule-basic`），不依赖训练权重。

## 运行

```powershell
# 后端
python run_server.py

# 前端（另开终端，Node 由 fnm 管理时需先把 D:\fnm\node-versions\v26.8.1\installation 加入 PATH）
cd front
npm install
npm run dev
```

浏览器打开 `http://localhost:5173`。前端 `/api` 代理到 `127.0.0.1:8011`（8000 端口常被其他服务占用）。

## 接口

| 接口 | 说明 |
|---|---|
| `GET /api/models` | 可用 AI 模型 |
| `POST /api/game/start` | 开新局，body 可选 `{"model_name":"rule-smart"}` |
| `GET /api/game/{id}/state` | 当前公开状态 |
| `POST /api/game/{id}/action` | `{"card_ids":["S3","H3"]}`；空数组为过牌 |
| `GET /api/game/{id}/suggest` | 推荐动作（不落子） |
| `POST /api/game/{id}/ai` | 替当前回合按规则 AI 出一步 |

## 验证

```powershell
python tests/smoke.py
cd front && npm run check && npm run build
```

规则引擎来自 DanKS-main，许可见 `src/guandan/LICENSE` 与 `src/guandan/NOTICE`。
