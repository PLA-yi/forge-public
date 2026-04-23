import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from studio.config import settings
from studio.api.auth import router as auth_router
from studio.api.users import router as users_router
from studio.api.feed import router as feed_router
from studio.api.notebooks import router as notebooks_router
from studio.api.generate import router as generate_router
from studio.api.generated import router as generated_router
from studio.api.search import router as search_router
from studio.api.admin import router as admin_router
from studio.api.graph import router as graph_router, get_graph as _compute_graph

logger = logging.getLogger(__name__)


async def _prewarm_graph_loop():
    """后台预热：每 15 分钟刷新今日 graph 缓存。
    多 worker 用 Redis 锁 + jitter 避免同时抢占。
    锁 TTL (900s) 设 ≥ sleep 间隔，防竞态 drift。
    """
    import random
    import redis.asyncio as aioredis
    r = aioredis.from_url(settings.redis_url, decode_responses=True)
    # P1-2: 启动延迟带 jitter，避免 4 worker 同秒抢锁
    await asyncio.sleep(8 + random.uniform(0, 4))
    while True:
        try:
            today = date.today().isoformat()
            # 锁 TTL = 900s（≥ sleep 周期），避免锁过期 + sleep 未到造成双跑
            ok = await r.set("studio:graph:prewarm_lock", "1", ex=900, nx=True)
            if ok:
                logger.info("[prewarm] refreshing today's graph cache...")
                await _compute_graph(
                    since=today, until=None, limit=500,
                    top_k=3, threshold=0.65,
                    label_edges=True, max_labeled=60,
                )
                logger.info("[prewarm] done")
        except Exception as e:
            logger.warning(f"[prewarm] skipped: {e}")
        # 15 分钟 ± 60s jitter
        await asyncio.sleep(15 * 60 + random.uniform(-60, 60))


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(_prewarm_graph_loop())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except (asyncio.CancelledError, Exception):
            pass


app = FastAPI(title=settings.app_name, lifespan=lifespan)

_allowed_origins = [o.strip() for o in (settings.cors_origins or "").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins or ["http://localhost:3020"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key", "X-Requested-With"],
)

app.include_router(auth_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")
app.include_router(feed_router, prefix="/api/v1")
app.include_router(notebooks_router, prefix="/api/v1")
app.include_router(generate_router, prefix="/api/v1")
app.include_router(generated_router, prefix="/api/v1")
app.include_router(search_router, prefix="/api/v1")
app.include_router(admin_router, prefix="/api/v1")
app.include_router(graph_router, prefix="/api/v1")


@app.get("/health")
async def health():
    return {"status": "ok", "service": "forge-studio"}
