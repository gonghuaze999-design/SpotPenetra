# SpotPenetra — 项目说明（给 Claude 的衔接文档）

B300/H200 现货交易者的「货源血缘追踪 + 空单甄别」情报工具。单机私有，前端 React + 后端 FastAPI + SQLite，Docker 部署到腾讯云新加坡。

> 本文件随项目目录一起拷贝，是换电脑后新对话了解现状、继续开发的第一入口。更细的上下文见 `README.md`、`PRD.md`、`frontend/public/manual.html`（操作手册）。

## 当前进度（2026-12-31）

P0（时间轴/Penetra/Finder/风险/血缘）、P1（账户隔离+移动端）、**二期（买家管理+跟单+重点跟进+全局搜索）全部完成并部署上线**。下一步是 P2（Postgres+pgvector、通知告警、公开报价抓取）。

近期完成的关键改动：
- 买家营业执照 OCR 支持 **图片/PDF/香港CIS**；附件五类**每类可多份上传** + 预览/下载。
- 全局搜索：货源/买家/微信名/手机号/跟单 一键搜。
- 主页面 **每 60s 定时刷新**（跟单到期自动转「已过期」）。
- **移除了「数据范围」切换**（scope 固定 self，各账户只看自己）。
- UI 统一：按钮两档（标准 + `btn-sm`）；「更多」菜单层级修复。

## 技术栈与结构

- 后端 `backend/`：Python 3.9 · FastAPI · SQLAlchemy 2.0 · SQLite · Gemini(`gemini-2.5-flash`) + CLIP。路由在 `app/api/routes*.py`，模型 `app/models/models.py`，服务 `app/services/`（gemini_client / clip / matching / risk / auth）。
- 前端 `frontend/`：React 18 · TypeScript · Vite · D3。组件在 `src/components/`，样式 `src/index.css`，常量 `src/constants.ts`，API 封装 `src/api.ts`。
- 数据在 `backend/data/`（SQLite + media 原图/合同），**不进 git**，用 rsync 同步到服务器。

## 启动（本地开发）

```bash
# 后端
cd backend && .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
# 前端（另开终端，/api 代理到 8000）
cd frontend && npm run dev   # http://127.0.0.1:5173
```

`.env` 在项目根目录（`GEMINI_API_KEY`、`HTTPS_PROXY/HTTP_PROXY`），不进 git。本机访问 Google 需代理 `127.0.0.1:9567`。

## 换电脑环境准备（项目目录之外还需手动补齐的）

换电脑后进入本目录即可继续开发，但下面这些**不在项目目录里**、不会跟着拷贝，需手动准备：

1. **`.env`**：gitignore 不进 git。若用 git clone 拿代码，需手动复制 `.env`（含 `GEMINI_API_KEY`）。
2. **Python 虚拟环境**：`backend/.venv` 用绝对路径，换电脑后失效 → 删掉重建：`cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt --proxy http://127.0.0.1:9567`（注意 Python 须 3.9，钉 `cryptography==42.0.8`）。
3. **node_modules**：`cd frontend && npm install` 重建。
4. **SSH 密钥**：部署/同步用的 `~/.ssh/capybara.pem` 在用户主目录，需拷贝到新电脑 `~/.ssh/` 并 `chmod 600`。
5. **代理端口**：本机代理当前是 `127.0.0.1:9567`，新电脑若不同需改 `.env` 的 `HTTPS_PROXY/HTTP_PROXY` 和 CLAUDE 里所有 `9567` 引用。
6. **CLIP 模型**：首次上传配置单会自动下载（约 600MB，缓存 `~/.cache/huggingface`），代码已设 `local_files_only=True` 不阻塞请求。

## 部署（用户约定的固定流程）

本地改 → push GitHub → SSH 服务器 → `git pull` → `docker compose up -d --build`。

- 服务器：`ssh -i ~/.ssh/capybara.pem ubuntu@43.156.226.161`，访问 http://43.156.226.161:8080。
- git push 时好时坏：先试绕过代理 `git -c http.proxy= -c https.proxy= push`，失败再走代理 `git -c http.proxy=http://127.0.0.1:9567 -c https.proxy=http://127.0.0.1:9567 push`。
- 数据同步（不进 git）：本地→服务器用 rsync：`rsync -az --delete -e "ssh -i ~/.ssh/capybara.pem" backend/data/ ubuntu@43.156.226.161:~/SpotPenetra/backend/data/`（服务器 data 目录是 root 属主，先 `sudo chown -R ubuntu:ubuntu`，同步后 `docker compose restart backend`）。

## 关键约定（改代码前必读）

1. **本地 Python 3.9**：代码必须 3.9 兼容——用 `Optional`/`List`（`typing`），**禁用 PEP604 `X | None`**（Docker 是 3.10 但本地会报错）。
2. **数据隔离**：全表 `owner_id`，读写都要按 owner 过滤；**scope 固定 self**（已移除 admin 全平台视图）。
3. **UI 规范**（详见 `src/index.css` 和记忆 `ui-conventions`）：
   - 按钮只用两档：标准（默认）或 `btn-sm` 小按钮。**不要再写内联 `padding/fontSize` 散值**。
   - 标题行/行内次要操作用 `btn-sm`；底部主操作用标准按钮且全宽。
   - `.topbar` 必须保持 `z-index:40`（backdrop-filter 会建堆叠上下文，否则「更多」菜单被时间轴盖住、点击穿透）。
   - 颜色：暂停交易=橙 `#fb923c`（≠跟进中的琥珀黄 `#fbbf24`）；跟进中黄/已过期红。
4. **重点跟进**：货源「跟进中」由 status=active 的跟单派生（`routes_deal.active_deal_map`），不单独存储；到期只进「已过期」不自动完结。
5. **CLIP 模型加载**：`services/clip.py` 用 `local_files_only=True`，禁止现场下载（否则上传请求卡死）。
6. **React 文件上传**：`e.target.files` 必须在 setState 外先 `Array.from(...)` 捕获，否则 `e.target.value=''` 清空后取到空。
7. **密钥**：Gemini key 等只存 `.env`，绝不提交 GitHub（公开仓库）。

## 已知坑（踩过、别再踩）

- 前端 `apiFetch` 统一附加 `scope=self`；401 会触发 `sp-logout` 事件登出。
- 附件/文件端点路径：买家 OCR 是 `POST /api/buyers/license-ocr`（注意不是 `/api/license-ocr`）。
- `event_time < 2026-11-30` 是用户约定的「测试数据」标记，正式数据勿用此区间。

## 下一步方向

P2：Postgres+pgvector 替代 SQLite、通知告警、公开报价抓取。实施前先和用户确认优先级。
