from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Database
    database_url: str = "postgresql+asyncpg://studio:studio@postgres:5432/studio"
    database_url_sync: str = "postgresql+psycopg2://studio:studio@postgres:5432/studio"

    # Redis
    redis_url: str = "redis://redis:6379/4"

    # Celery
    celery_broker_url: str = "redis://redis:6379/5"
    celery_result_backend: str = "redis://redis:6379/6"

    # Mine API
    mine_api_url: str = "http://mine-api:8000/mine/v1"
    # 调用 Mine 时用的 X-API-Key（应和 mine 侧 MINE_API_KEY 一致）
    mine_api_key: str = ""

    # LLM
    openai_api_key: str = ""
    openai_base_url: str = "https://aihubmix.com/v1"
    llm_model: str = "gemini-3.1-pro-preview-search"
    llm_model_light: str = "gemini-3.1-flash-lite-preview"
    openai_model: str = "gemini-3.1-flash-lite-preview"  # 通用 LLM chat 默认（relation/cluster summary 等）
    embedding_model: str = "text-embedding-3-small"
    llm_concurrency: int = 6
    briefing_api_key: str = ""
    briefing_model: str = "gemini-3.1-flash-lite-preview"

    # Qdrant
    qdrant_host: str = "qdrant"
    qdrant_port: int = 6333

    # JWT — 生产必须从 env 注入 JWT_SECRET；默认的占位符启动时会被 assert 拦截
    jwt_secret: str = "forge-studio-secret-change-in-production"
    jwt_algorithm: str = "HS256"
    jwt_access_expire_minutes: int = 60
    jwt_refresh_expire_days: int = 30

    # SMTP (163)
    smtp_host: str = "smtp.163.com"
    smtp_port: int = 465
    smtp_user: str = "forge_yijiawei@163.com"
    smtp_password: str = ""

    # App
    app_name: str = "FORGE Studio"
    debug: bool = False

    # CORS 白名单（逗号分隔，env: CORS_ORIGINS=https://forgestudio.cn,...）
    # 必须覆盖生产域名的 http + https 两种协议（未上 SSL 时 http 是主访问方式）
    cors_origins: str = "http://localhost:3000,http://localhost:3020,http://localhost:3010,http://forgestudio.cn,http://www.forgestudio.cn,https://forgestudio.cn,https://www.forgestudio.cn,http://47.77.183.24,http://47.77.183.24:3010"

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()

# === 启动安全校验：生产不允许默认 secret ===
import os as _os
if not settings.debug and settings.jwt_secret == "forge-studio-secret-change-in-production":
    if _os.environ.get("ALLOW_DEFAULT_JWT_SECRET") != "1":
        raise RuntimeError(
            "[FORGE] JWT_SECRET 仍是默认占位符！生产环境必须设置 JWT_SECRET 环境变量。"
            "如需临时跳过，export ALLOW_DEFAULT_JWT_SECRET=1 （仅开发用）"
        )
