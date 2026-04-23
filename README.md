# FORGE

> AI 信息聚合与创作平台 — Mine 采集 + Studio 前端 + 向量检索

FORGE 由两个独立的服务组成：

- **Mine** — 信息采集引擎（X/Twitter、RSS、GitHub、Apify 等多源），落库后打标、去重、排序
- **Studio** — 创作工作台，基于已采集数据做 feed 浏览、笔记本、向量检索、AI 辅助生成

## 技术栈

| 层 | 组件 |
|---|---|
| 语言 | Python 3.11 (FastAPI) · TypeScript (Next.js 14) |
| 存储 | PostgreSQL 16 · Redis 7 · Qdrant (向量) |
| 采集 | RSSHub · Apify · 自研 crawlers |
| 异步 | Celery (Mine worker / scheduler / tagger / ops-worker) |
| 部署 | Docker Compose · Nginx |

## 目录结构

```
forge/
├── mine/               # 采集侧
│   ├── src/mine/       # FastAPI + Celery tasks + crawlers
│   ├── alembic/        # DB migrations
│   ├── nginx/          # 内部 nginx 配置
│   └── docker-compose.yml
├── studio/             # 创作侧
│   ├── src/studio/     # FastAPI (feed / search / notebooks / generate)
│   ├── web/            # Next.js 前端
│   ├── nginx/          # 主站 nginx 配置
│   └── docker-compose.yml
├── PRD/                # 需求文档
├── UI Design/          # 视觉参考
└── deploy.sh           # 一键部署脚本
```

## 本地快速开始

### 1. 准备 .env

两个服务各自需要 `.env`，参考根目录下的 `mine/.env.example` 和 `studio/.env.example`（未提供时手动创建）。

关键环境变量：

| 变量 | 用途 | 必填 |
|---|---|---|
| `OPENAI_API_KEY` | OpenAI / aihubmix 兼容 API Key | ✅ |
| `OPENAI_BASE_URL` | 默认 `https://aihubmix.com/v1` | — |
| `MINE_ACCESS_KEY` | Mine 内部鉴权密钥（RSSHub + internal API） | ✅ |
| `MINE_API_KEY` | Mine 对外 API Key | ✅ |
| `TWITTER_AUTH_TOKEN` | Twitter cookie（逗号分隔的池） | — |
| `NEXT_PUBLIC_API_URL` | Studio 前端调用的 API 基址 | ✅ |
| `NEXT_PUBLIC_MINE_API_URL` | Studio 前端调用 Mine API 的基址 | — |

### 2. 启动 Mine

```bash
cd mine
docker compose up -d
# 访问 http://localhost:8080/admin （管理后台）
# API: http://localhost:8000
```

### 3. 启动 Studio

```bash
cd studio
docker compose up -d
# 访问 http://localhost:3010  或  http://localhost:80
```

## 端口速查

| 端口 | 服务 |
|---|---|
| 80 / 3010 | studio-nginx（主站） |
| 8080 | mine-nginx（Mine 管理后台） |
| 8000 | mine-api (FastAPI) |
| 8001 | studio-api (FastAPI) |
| 5432 | mine postgres |
| 5433 | studio postgres |
| 6379 / 6380 | redis (mine / studio) |
| 6333 | qdrant 向量库 |
| 1200 | RSSHub |

## 许可证

MIT — 见 [LICENSE](./LICENSE)
