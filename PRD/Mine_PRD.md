# FORGE Mine — 数据引擎实现规格书

version: 3.0
scope: 纯标签化处理
scale: 5,000 篇/天, 300+ 数据源

---

## 1. 系统定义

FORGE Mine 是独立的数据采集与标签化处理后端服务。职责：从 300+ 数据源持续采集内容，对每篇文章做轻量标签化（分类、打标签、评分），存入数据库，通过 REST API 供 FORGE Studio 消费。

Mine 不做摘要生成、不做实体抽取、不做向量化。所有深度处理由 Studio 在用户触发时按需执行。

---

## 2. 部署架构

```
Docker Compose
├── mine-api        FastAPI         数据API + 源管理
├── mine-scheduler  Celery Beat     定时调度采集任务
├── mine-worker     Celery Worker×2 采集 + 标签化
├── postgres        PostgreSQL 16   结构化存储
├── redis           Redis 7         任务队列 + 热门缓存
└── nginx           反向代理
```

服务器: 4C8G × 1 台

---

## 3. 数据源注册表

### 3.1 数据源配置模型

```
data_sources {
  id: varchar(50) PK              -- G-LLM-001
  name: varchar(255)
  region: enum[global, china]
  tier: enum[t1, t2, t3, t4]     -- t1=1.0, t2=0.7, t3=0.4, t4=0.2
  crawler_type: varchar(50)       -- rss/github_api/x_api/wechat/web_scrape/hn_api/hf_api/reddit_api/podcast_rss/email_imap/discord_api
  crawler_config: jsonb           -- 采集器特定配置
  poll_interval_seconds: int
  enabled: bool DEFAULT true
  created_at: timestamptz
}
```

### 3.2 全量数据源

#### Global — 168 源

| 分类 | 数量 | Tier | 代表数据源 | 采集器 |
|------|------|------|-----------|--------|
| Core LLM | 6 | t1 | OpenAI, Anthropic, DeepMind, Meta, xAI, Mistral | rss, web_scrape, github_api |
| Dev Infra | 5 | t1 | HuggingFace, LangChain, LlamaIndex, Cursor, MCP | rss, github_api |
| Tech Media | 5 | t1-t2 | TechCrunch, Bloomberg, The Verge, VentureBeat, Crunchbase | rss |
| Academic | 3 | t1 | AK Daily Papers, Papers with Code, DeepLearning.AI | hf_api, web_scrape, rss |
| Community | 4 | t1-t3 | Hacker News, r/LocalLLaMA, r/MachineLearning, GitHub Trending | hn_api, reddit_api, github_api |
| VC/Newsletter | 12 | t1-t2 | a16z, YC, Rundown AI, Ben's Bites, Stratechery... | rss, email_imap |
| X/Twitter KOL | 44 | t1-t3 | @karpathy, @sama, @ylecun, @levelsio, @_akhaliq... | x_api |
| Multimodal | 13 | t2 | Midjourney, Stability, Runway, ElevenLabs, Suno... | rss, discord_api, web_scrape |
| Hardware | 10 | t2 | Nvidia, Groq, AMD, Together AI, Scale AI... | rss, web_scrape |
| Research Lab | 7 | t2 | Stanford HAI, BAIR, MIT CSAIL, EleutherAI... | rss, github_api |
| Robotics | 8 | t2 | Figure AI, Boston Dynamics, Tesla Optimus... | web_scrape |
| Big Tech Cloud | 10 | t2 | AWS, GCP, Azure, Apple ML, Salesforce... | rss |
| Extended Media/VC/NL | 30+ | t2-t3 | WSJ, WIRED, Forbes, Coatue, NFX... | rss, web_scrape |
| Data Tracker | 10 | t3 | Product Hunt, Toolify, Similarweb, Google Trends... | api, web_scrape |
| Newsletter 2nd | 25 | t4 | Superhuman, AlphaSignal, Bot Eat Brain... | email_imap |

#### China — 108 源

| 分类 | 数量 | Tier | 代表数据源 | 采集器 |
|------|------|------|-----------|--------|
| 国产大模型 | 8 | t1 | DeepSeek, Kimi, 智谱, Qwen, 豆包, 阶跃, MiniMax, Vidu | github_api, web_scrape, wechat |
| AI垂直媒体 | 6 | t1 | 机器之心, 量子位, 新智元, 智东西, 硅星人, AIGC开放社区 | rss, wechat |
| 商业科技媒体 | 5 | t1 | 晚点, 36氪, 极客公园, 钛媒体, 虎嗅 | rss, wechat |
| 国产基建 | 5 | t1 | 硅基流动, 魔搭, OpenCompass, Dify, Coze扣子 | github_api, web_scrape, wechat |
| 大厂云 | 4 | t2 | 腾讯混元, 百度千帆, 商汤, 讯飞 | web_scrape, wechat |
| 多模态 | 6 | t2 | 可灵, 即梦, LiblibAI, 吐司, 魔音工坊, HeyGen | web_scrape, wechat |
| 资本/智库 | 8 | t2 | 智源BAAI, 甲子光年, 红杉, 源码, 腾讯研究院... | wechat |
| 深度大V | 12 | t2 | 乱翻书, 卫夕, 宝玉, 42章经, 木遥... | wechat, 即刻 |
| 中文播客 | 6 | t2 | 硅谷101, OnBoard, 晚点聊... | podcast_rss |
| 高智商社区 | 7 | t2-t3 | 即刻AIGC, 即刻大模型创业, 知乎AI... | web_scrape, api |
| 技术专栏 | 5 | t3 | 阿里技术, 美团技术, CSDN, 掘金... | wechat, web_scrape |
| 极客车间 | 10 | t3 | V2EX, NodeSeek, Gitee, GitHub CN, 吾爱破解... | api, web_scrape |
| 搞钱社群 | 4 | t3 | AI破局, 生财有术, Coze商店, Dify社区 | wechat, web_scrape |
| 下沉流量 | 6 | t4 | 小红书, 抖音, 闲鱼, 淘宝, 贴吧, B站 | web_scrape, api |

---

## 4. 采集器实现

### 4.1 采集器清单

| 采集器 | 覆盖源数 | 依赖 | 认证 | 月成本 |
|--------|---------|------|------|--------|
| rss_crawler | ~80 | feedparser | 无 | 免费 |
| github_api_crawler | ~15 | requests | PAT | 免费 |
| x_api_crawler | ~44 | tweepy | Basic Plan | $100 |
| wechat_crawler | ~50 | 商业API/自建 | 按方案 | $0-200 |
| web_scrape_crawler | ~40 | playwright | 代理池 | $20-50 |
| hn_api_crawler | 1 | requests | 无 | 免费 |
| hf_api_crawler | 1-3 | requests | 无 | 免费 |
| reddit_api_crawler | ~6 | praw | OAuth2 | 免费 |
| podcast_rss_crawler | ~12 | feedparser | 无 | 免费 |
| email_imap_crawler | ~25 | imaplib | 邮箱 | 免费 |
| discord_api_crawler | ~10 | discord.py | Bot Token | 免费 |

### 4.2 通用采集流程

```
1. Celery Beat 按 poll_interval_seconds 定时触发对应采集器 Task
2. 采集器按 crawler_config 拉取新内容
3. 每条内容计算 fingerprint = simhash(title + content前500字)
4. 查 raw_articles 表: url去重 + fingerprint近似去重 (汉明距离<3)
5. 去重通过 → INSERT INTO raw_articles
6. 立即异步触发 tag_article Task
```

---

## 5. 标签化处理

### 5.1 单次 LLM 调用

```
触发: raw_article 入库后自动异步执行
模型: GPT-4o-mini
调用次数: 1 次/篇
```

### 5.2 Prompt

```
System:
"你是FORGE数据引擎的标签分析模块。对AI领域文章做快速分类和标签提取。仅输出JSON。"

User:
"来源: {source_name}
标题: {title}
正文: {content_first_800_chars}

输出:
{
  "category": "model_release|paper|product_launch|funding|policy|open_source|tutorial|opinion|industry_report|api_update|tool_review|market_data",
  "tags": ["从标签库匹配3-8个"],
  "content_signal": 0.0-1.0
}

标签库: [LLM, NLP, CV, 多模态, 语音AI, AI Agent, RAG, 具身智能, AI安全, AI芯片, AI Infra, 开源模型, AI编程, AI绘画, AI视频, 数字人, 企业AI, AI医疗, AI教育, AI金融, AI电商, 融资, 政策法规, 独立开发, Prompt工程, AI变现, AI工作流]

content_signal 评分:
1.0 = 重大事件 (新模型发布, >$100M融资, 重大政策)
0.7 = 高影响 (开源项目, API降价, 重要论文)
0.5 = 中等 (产品更新, 工具评测, 教程)
0.3 = 一般 (普通新闻, 观点)
0.1 = 低价值 (重复报道, 搬运, 软广)"
```

### 5.3 importance_score 计算

LLM 输出 content_signal 后，代码计算最终得分：

```python
def calc_importance(source_tier, content_signal, published_at):
    source_weight = {"t1": 1.0, "t2": 0.7, "t3": 0.4, "t4": 0.2}[source_tier]
    hours = (now() - published_at).total_seconds() / 3600
    timeliness = 1 / (1 + hours / 24)
    return 0.40 * source_weight + 0.35 * content_signal + 0.25 * timeliness
```

### 5.4 成本

```
输入: ~1,200 tokens
输出: ~150 tokens
单篇: $0.00027
日成本 (5000篇): $1.35
月成本: ~$41
```

---

## 6. 数据库 Schema

```sql
CREATE TABLE data_sources (
  id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  region VARCHAR(10) NOT NULL,
  tier VARCHAR(10) NOT NULL,
  crawler_type VARCHAR(50) NOT NULL,
  crawler_config JSONB DEFAULT '{}',
  poll_interval_seconds INT NOT NULL,
  enabled BOOL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE raw_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id VARCHAR(50) NOT NULL REFERENCES data_sources(id),
  url TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  content TEXT,
  author VARCHAR(255),
  published_at TIMESTAMPTZ,
  language VARCHAR(10),
  media_type VARCHAR(50),
  raw_metadata JSONB DEFAULT '{}',
  collected_at TIMESTAMPTZ DEFAULT NOW(),
  fingerprint VARCHAR(64)
);
CREATE INDEX idx_raw_source ON raw_articles(source_id);
CREATE INDEX idx_raw_published ON raw_articles(published_at DESC);

CREATE TABLE tagged_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  raw_article_id UUID UNIQUE NOT NULL REFERENCES raw_articles(id),
  category VARCHAR(50) NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  content_signal FLOAT NOT NULL,
  importance_score FLOAT NOT NULL,
  tagged_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_tag_category ON tagged_articles(category);
CREATE INDEX idx_tag_importance ON tagged_articles(importance_score DESC);
CREATE INDEX idx_tag_tags ON tagged_articles USING GIN(tags);
```

---

## 7. Mine REST API

```
GET  /mine/v1/articles           ?page&limit&category&tags&source_id&region&min_importance&since
GET  /mine/v1/articles/{id}      → TaggedArticle + raw content
POST /mine/v1/articles/batch     { ids: uuid[] } → TaggedArticle[] + content
GET  /mine/v1/hot                ?limit&hours → 热门缓存
GET  /mine/v1/sources            → DataSource[]
GET  /mine/v1/stats              → { total, today, category分布 }
```

---

## 8. 技术栈

| 组件 | 选型 |
|------|------|
| API | FastAPI (Python 3.12) |
| 任务队列 | Celery 5 + Redis Broker |
| 采集 | feedparser, requests, playwright, tweepy, praw, discord.py |
| LLM | GPT-4o-mini |
| 数据库 | PostgreSQL 16 |
| 缓存 | Redis 7 |
| 部署 | Docker Compose |

---

## 9. 月成本

| 项目 | 月成本 |
|------|--------|
| LLM 标签化 | $41 |
| X API | $100 |
| 微信采集 | $0-200 |
| 服务器 4C8G | $40-80 |
| 代理池 | $20-50 |
| **Mine 月总成本** | **$201-471** |
