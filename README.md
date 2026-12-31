# SpotPenetra — 算力现货货源甄别系统

面向 B300/H200 现货交易者的「货源血缘追踪 + 空单甄别」单机情报工具。核心逻辑：把每条货源信息挂到时间轴上，用「配置单图片指纹 + 型号 + 合同 + 交易」做相似度穿透，识别「同一批货被多层转卖、上游已卖下游还在报」的空单。

## 核心能力

- **时间轴（货源之河）**：货源按时间铺开，每天第一个货源大卡片、其余缩进小卡片；缩放 / 平移 / 筛选 / 点击高亮。
- **一键解析**：上传配置单图 / 粘贴聊天记录 → Gemini 自动识别型号、厂商、显存规格、网卡、散热、整机状态、价格、数量、交易类型、状态。
- **Penetra 穿透**：新货源自动对历史货源做六维相似度匹配（配置单图片 / 合同模版 / 配置内容 / 交易 / 货主 / 时空），识别同批转卖。
- **空单预警**：已交易后再现（高危）、同图复现、货主漂移、信息残缺。
- **全局搜索 + 图查**：顶栏一键搜 货源/买家/微信名/手机号/跟单；一张图反查历史货源。
- **血缘树 + 导出报告**：转手链可视化 + 可打印还原报告。
- **买家管理**：营业执照 OCR（图片/PDF/香港 CIS 自动识别）、附件多份上传、标签库、历史跟单统计。
- **跟单中心**：货源↔买家建立跟单，日志/续期/完结，时间轴「重点跟进」标记（跟进中/已过期）自动联动。
- **多账户数据隔离**：自助注册自动通过（含手机号），各账户数据相互独立、只改自己的。
- **CLIP 语义嵌入**：同图不同角度也能匹配。

## 技术栈

- **后端**：Python 3.9 · FastAPI · SQLAlchemy · SQLite · Google Gemini（`gemini-2.5-flash`）
- **前端**：React 18 · TypeScript · Vite · D3
- **AI**：Gemini 多模态解析 + CLIP 图像语义嵌入（torch + transformers）

## 环境要求

- Python 3.9、Node 18+
- **本机需挂 VPN 代理**，代理端口 `127.0.0.1:9567`（访问 Google / Gemini 用）
- 首次上传配置单图会下载 CLIP 模型（约 600MB，缓存在 `~/.cache/huggingface`）

## 启动

### 后端

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt    # 国内可加 --proxy http://127.0.0.1:9567
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 前端

```bash
cd frontend
npm install
npm run dev    # http://127.0.0.1:5173
```

### 环境变量

复制 `.env.example` 为 `.env`，填入 `GEMINI_API_KEY`。

## 默认账号

- 管理员：`admin` / `mcfly1201`
- 新用户自助注册（用户名 + 密码 + 手机号），注册即通过、直接登录（无需审批）。

## 操作手册

运行后点右上角「📖 手册」，或直接访问 `http://127.0.0.1:5173/manual.html`（含真实页面截图的分步操作手册）。

## 目录结构

```
backend/   FastAPI 后端（app/api、app/models、app/services、data/）
frontend/  React 前端（src/components、public/manual/ 操作手册与截图）
PRD.html   产品设计方案（A4 排版，PRD.pdf 同名）
```

## 测试数据

`backend/seed_test_data.py` 可生成 27 条测试货源（event_time 均在 2026-11-30 之前），覆盖同批转卖 / 空单 / 品牌规格差异 / H200 整机状态等场景。

> ⚠️ 正式投产前，清除 `event_time < 2026-11-30` 的测试数据。

## 安全

- 数据全本地；`.env` 与 `backend/data/` 已被 `.gitignore` 排除，不会上传 GitHub。
- 本仓库为公开仓库，请勿提交任何密钥或敏感交易信息。
