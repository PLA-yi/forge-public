import pathlib
# === TWSCRAPE_XCLID_BYPASS ===
# twscrape 0.17.0 load_keys() raises IndexError on current Twitter HTML.
# We bypass x-client-transaction-id (Twitter currently doesn't enforce it).
def _apply_twscrape_xclid_bypass():
    try:
        from twscrape.queue_client import Ctx
        async def patched_req(self, method, url, params=None):
            return await self.clt.request(method, url, params=params)
        Ctx.req = patched_req
        import logging
        logging.getLogger(__name__).info("twscrape xclid bypass applied")
    except Exception as _e:
        import logging
        logging.getLogger(__name__).warning(f"twscrape xclid bypass failed: {_e}")
_apply_twscrape_xclid_bypass()
# === END TWSCRAPE_XCLID_BYPASS ===

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from mine.config import settings
from mine.api.health import router as health_router
from mine.api.sources import router as sources_router
from mine.api.articles import router as articles_router
from mine.api.monitor import router as monitor_router
from mine.api.lifecycle import router as lifecycle_router
from mine.api.cookies import router as cookies_router
from mine.api.apify_keys import router as apify_keys_router
from mine.api.twscrape_accounts import router as twscrape_router

STATIC_DIR = pathlib.Path(__file__).parent / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield


app = FastAPI(title=settings.app_name, lifespan=lifespan)

_allowed_origins = [o.strip() for o in (settings.cors_origins or "").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins or ["http://localhost:3020"],
    allow_methods=["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-API-Key"],
)


# === X-API-Key 鉴权中间件（仅当 MINE_API_KEY 配置时生效）===
@app.middleware("http")
async def api_key_guard(request: Request, call_next):
    path = request.url.path
    expected = settings.mine_api_key
    # 未配置 key → 允许（向后兼容）; OPTIONS / 非 /mine/v1 / health 放行
    if (
        not expected
        or request.method == "OPTIONS"
        or not path.startswith("/mine/v1/")
        or path.startswith("/mine/v1/health")
    ):
        return await call_next(request)
    got = request.headers.get("X-API-Key") or request.query_params.get("api_key")
    if got != expected:
        return JSONResponse({"detail": "Invalid or missing X-API-Key"}, status_code=401)
    return await call_next(request)

app.include_router(health_router)
app.include_router(sources_router, prefix="/mine/v1")
app.include_router(articles_router, prefix="/mine/v1")
app.include_router(monitor_router, prefix="/mine/v1")
app.include_router(lifecycle_router, prefix="/mine/v1")
app.include_router(cookies_router, prefix="/mine/v1")
app.include_router(apify_keys_router, prefix="/mine/v1")
app.include_router(twscrape_router, prefix="/mine/v1")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
async def index():
    return FileResponse(STATIC_DIR / "index.html")
