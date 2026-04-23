# FORGE Mine — 开发顺序

version: 1.0
基于 Mine_PRD v3.0

---

## Phase 0 — 项目骨架与基础设施

**目标**: 搭建可运行的空项目，所有服务能启动

| # | 任务 | 产出 |
|---|------|------|
| 0.1 | 初始化项目目录结构 | `mine/` 项目根目录、Python 包结构 |
| 0.2 | Docker Compose 编排 | postgres、redis、mine-api、mine-scheduler、mine-worker、nginx 六个服务定义 |
| 0.3 | FastAPI 应用骨架 | 空的 FastAPI app，健康检查 `GET /health` 可响应 |
| 0.4 | Celery 应用骨架 | Celery app 初始化，Beat + Worker 可启动 |
| 0.5 | 数据库初始化 | Alembic 迁移管理，创建 `data_sources`、`raw_articles`、`tagged_articles` 三表 |
| 0.6 | 配置管理 | pydantic-settings 统一管理环境变量（DB、Redis、LLM key 等） |
| 0.7 | 日志体系 | structlog 统一日志格式 |

**验收**: `docker compose up` 全部服务绿色启动，API 返回 health OK，数据库表已建立。

---

## Phase 1 — 核心链路跑通（RSS → 入库 → 标签化 → API 输出）

**目标**: 用最简单的 RSS 采集器跑通「采集 → 去重 → 存储 → 标签化 → API 查询」完整闭环

| # | 任务 | 产出 |
|---|------|------|
| 1.1 | 数据源 CRUD API | `GET /mine/v1/sources`，支持种子数据导入 |
| 1.2 | RSS 采集器 | `rss_crawler`：feedparser 解析，提取 title/content/url/published_at |
| 1.3 | 去重机制 | URL 精确去重 + simhash 指纹近似去重（汉明距离 < 3） |
| 1.4 | 采集调度 | Celery Beat 按 `poll_interval_seconds` 触发 RSS 采集任务 |
| 1.5 | 标签化 Pipeline | 调用 GPT-4o-mini，解析返回 JSON（category / tags / content_signal） |
| 1.6 | importance_score 计算 | `0.40 * source_weight + 0.35 * content_signal + 0.25 * timeliness` |
| 1.7 | 文章列表 API | `GET /mine/v1/articles` 含分页、筛选（category/tags/region/min_importance/since） |
| 1.8 | 文章详情 API | `GET /mine/v1/articles/{id}`、`POST /mine/v1/articles/batch` |
| 1.9 | 热门缓存 | `GET /mine/v1/hot`，Redis 缓存 Top N，定时刷新 |
| 1.10 | 统计 API | `GET /mine/v1/stats` 返回 total/today/category 分布 |

**验收**: 导入 5 个 RSS 源（如 TechCrunch、The Verge），系统自动采集 → 标签化 → API 可查到带标签的文章列表。

---

## Phase 2 — 免费 API 采集器扩展

**目标**: 补齐所有无需付费认证的采集器，覆盖约 100 个数据源

| # | 任务 | 覆盖源数 | 说明 |
|---|------|---------|------|
| 2.1 | `hn_api_crawler` | 1 | Hacker News Firebase API，Top/New/Best |
| 2.2 | `github_api_crawler` | ~15 | GitHub REST API + PAT，采集 Release/Trending/README |
| 2.3 | `hf_api_crawler` | 1-3 | HuggingFace Daily Papers + Trending Models |
| 2.4 | `podcast_rss_crawler` | ~12 | 复用 RSS 解析，额外提取音频元信息 |
| 2.5 | `email_imap_crawler` | ~25 | IMAP 拉取 Newsletter 邮件，HTML → 正文提取 |
| 2.6 | 采集器基类重构 | — | 提取公共接口 `BaseCrawler`，统一错误处理、重试、限速 |
| 2.7 | 种子数据源批量导入 | — | 编写脚本导入 PRD 中全量 RSS/HN/GitHub/HF/Podcast/Email 源配置 |

**验收**: 6 种采集器全部可调度运行，100+ 源持续产出标签化文章。

---

## Phase 3 — 认证型 API 采集器

**目标**: 接入需要 OAuth/付费 API 的平台

| # | 任务 | 覆盖源数 | 依赖 |
|---|------|---------|------|
| 3.1 | `reddit_api_crawler` | ~6 | praw + OAuth2，采集 r/LocalLLaMA 等 |
| 3.2 | `discord_api_crawler` | ~10 | discord.py Bot，采集 Midjourney/Stability 频道 |
| 3.3 | `x_api_crawler` | ~44 | tweepy + Basic Plan ($100/月)，采集 KOL 推文 |
| 3.4 | 认证密钥管理 | — | 统一加密存储各平台 token/key |

**验收**: Twitter KOL、Reddit、Discord 内容持续入库，API 可按源查询。

---

## Phase 4 — 中国区采集器

**目标**: 覆盖 108 个中国区数据源中的主要部分

| # | 任务 | 覆盖源数 | 说明 |
|---|------|---------|------|
| 4.1 | `wechat_crawler` | ~50 | 对接商业 API 或自建方案，采集公众号文章 |
| 4.2 | `web_scrape_crawler` | ~40 | Playwright 通用爬虫 + 代理池，覆盖无 API 的站点 |
| 4.3 | 即刻 API 适配 | ~7 | 即刻社区采集 |
| 4.4 | 中文内容适配 | — | 中文 simhash 分词优化（jieba），中文标签匹配 |
| 4.5 | 反爬策略 | — | User-Agent 轮换、请求限速、代理 IP 池管理 |

**验收**: 微信公众号、即刻、知乎等中文源内容持续入库。

---

## Phase 5 — 生产加固

**目标**: 满足日均 5000 篇稳定运行

| # | 任务 | 说明 |
|---|------|------|
| 5.1 | 采集监控 | 每源成功率/延迟/入库量看板，异常告警 |
| 5.2 | 死信队列 | 标签化失败文章进入死信队列，支持重试 |
| 5.3 | 限速与背压 | Celery Worker 并发数调优，LLM 调用 rate limit 控制 |
| 5.4 | 数据生命周期 | 90 天以上低分文章自动归档/清理 |
| 5.5 | API 安全 | API Key 认证，请求限流 |
| 5.6 | 备份 | PostgreSQL 定时 pg_dump，关键配置版本化 |
| 5.7 | CI/CD | GitHub Actions 构建镜像，自动部署到服务器 |

**验收**: 连续 7 天稳定运行，日处理 5000+ 篇，无需人工干预。

---

## 里程碑总览

```
Phase 0  项目骨架        ████░░░░░░░░░░░░░░░░  基础设施就绪
Phase 1  核心链路        ████████░░░░░░░░░░░░  端到端闭环跑通
Phase 2  免费采集器      ████████████░░░░░░░░  100+ 源上线
Phase 3  认证型采集器    ██████████████░░░░░░  160+ 源上线
Phase 4  中国区采集器    █████████████████░░░  270+ 源上线
Phase 5  生产加固        ████████████████████  稳定运行
```

---

## 开发原则

1. **逐步验证** — 每个 Phase 有明确验收标准，通过后再进入下一阶段
2. **先跑通再优化** — Phase 1 用最简实现打通链路，Phase 5 再做性能调优
3. **采集器可插拔** — 所有采集器继承 `BaseCrawler`，新增采集器不影响已有逻辑
4. **标签化解耦** — 采集和标签化是独立的 Celery Task，互不阻塞
5. **开发环境 Mock** — LLM 调用在开发阶段可用 mock 返回，避免烧钱
