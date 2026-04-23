# FORGE Mine

数据采集后端：RSS / RSSHub / 自定义爬虫 → Postgres，配合 Celery beat + worker 做定时调度与 LLM 打标。

## 架构

| 服务 | 容器 | 说明 |
|---|---|---|
| `mine-api` | uvicorn FastAPI | 管理 API（端口 8000） |
| `mine-scheduler` | celery beat | **定时调度器，挂了就全停摆** |
| `mine-worker` | celery worker (默认队列) | 执行采集任务 |
| `mine-tagger` | celery worker (`tagging` 队列) | LLM 打标 |
| `postgres` | postgres:16-alpine | 主库（端口 5432） |
| `redis` | redis:7-alpine | broker + 结果后端（端口 6379，**无 volume**） |
| `rsshub` | diygod/rsshub | RSSHub 实例（端口 1200） |
| `nginx` | nginx:alpine | 反向代理（端口 80） |

`mine-api / scheduler / worker / tagger` 共 4 个服务都从同一个 `Dockerfile` 构建，源码通过 `./src:/app/src` bind mount，**修改 Python 源文件不需要 rebuild，但改依赖必须 rebuild 全部 4 个**。

## 部署 SOP（抓手）

### 改了 `requirements.txt`

> 这是历史踩过坑的红线。2026-04-11 因为 trafilatura 加进 requirements 但只 rebuild 了 api/worker，scheduler 和 tagger 还在用旧镜像，导致 scheduler 启动时 `ModuleNotFoundError` 退出，定时调度静默挂掉 37 小时无人发现。

依赖变更后必须执行：

```bash
cd /opt/forge/mine
docker compose build mine-api mine-scheduler mine-worker mine-tagger
docker compose up -d --no-deps --force-recreate \
    mine-api mine-scheduler mine-worker mine-tagger
```

**关键点**：
- 4 个自建服务**全部** rebuild，不要漏。
- `--no-deps` 避免级联重建 redis（redis 没挂 volume，重建会丢内存队列）。
- 不要在运行容器里 `pip install` 做 hot-fix，重启就丢，必须固化进镜像。
- `requirements.txt` 所有依赖都要 pin 版本（目前 `trafilatura` 没 pin，待修）。

### 改了 Python 源码

源码是 bind mount，**不需要 rebuild**：
- `mine-api`：uvicorn `--reload` 自动热加载。
- `mine-scheduler / worker / tagger`：celery 不会自动 reload，需要 `docker compose restart <service>`。

### 改了 `Dockerfile` 或系统依赖

同"改 requirements"——4 个服务全 rebuild + recreate。

## 故障排查

```bash
# 1. 容器整体状态（重点看是否有 Exited）
docker ps -a --format "table {{.Names}}\t{{.Status}}" | grep mine

# 2. 看挂掉容器的退出原因
docker logs --tail 100 mine-mine-scheduler-1
docker inspect mine-mine-scheduler-1 \
    --format "ExitCode={{.State.ExitCode}} FinishedAt={{.State.FinishedAt}}"

# 3. 验证镜像里某个依赖是否真的固化（不是容器内 hot-fix）
docker run --rm --entrypoint python mine-mine-scheduler -c "import trafilatura"

# 4. scheduler 是否真在调度
docker logs --tail 50 mine-mine-scheduler-1 | grep -i "Scheduler:\|sending due task"
```

## 常用操作

```bash
# 单独重启某个服务（不影响 redis/postgres）
docker compose up -d --no-deps --force-recreate <service>

# 查看 celery 队列实时日志
docker logs -f mine-mine-worker-1
docker logs -f mine-mine-tagger-1

# 进数据库
docker exec -it mine-postgres-1 psql -U postgres -d mine
```
