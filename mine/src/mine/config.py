from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    # Database
    database_url: str = "postgresql+asyncpg://mine:mine@postgres:5432/mine"
    database_url_sync: str = "postgresql+psycopg2://mine:mine@postgres:5432/mine"

    # Redis
    redis_url: str = "redis://redis:6379/0"

    # LLM
    openai_api_key: str = ""
    # comma-separated pool. Takes precedence over openai_api_key when non-empty.
    # example: OPENAI_API_KEYS="sk-1,sk-2,sk-3"
    openai_api_keys: str = ""
    openai_base_url: str = "https://aihubmix.com/v1"
    openai_model: str = "gemini-3.1-pro-preview-search"
    openai_model_light: str = "gemini-3.1-flash-lite-preview"

    # GitHub
    github_token: str = ""

    # Jina Reader API (for full-text extraction from JS-rendered sites)
    jina_api_key: str = ""

    # Proxy pool
    # Mode 1 - static list: "socks5://u:p@host:port,http://host:port"
    # Mode 2 - tunnel: "http://tunnel_user:tunnel_pass@tunnel.kuaidaili.com:15818"
    # Mode 3 - API extract: set proxy_api_url, pool auto-refreshes
    proxy_urls: str = ""
    proxy_api_url: str = ""          # e.g. "https://dps.kdlapi.com/api/getdps/?orderid=xxx&num=10&format=json"
    proxy_api_refresh_seconds: int = 60  # re-fetch IPs every N seconds
    proxy_api_protocol: str = "http"     # protocol prefix for extracted IPs

    # Rate limiting (default: 5 requests per 10 seconds per domain)
    rate_limit_requests: int = 5
    rate_limit_window: int = 10

    # App
    # Ops / health
    studio_api_url: str = "http://studio-api:8001"
    alert_webhook_url: str = ""
    alert_min_interval: int = 1800

    app_name: str = "FORGE Mine"
    debug: bool = False

    # 对外 API Key（X-API-Key 头鉴权）。空值表示允许匿名（仅开发期）
    mine_api_key: str = ""

    # CORS 白名单（必须覆盖 http + https）
    cors_origins: str = "http://localhost:3000,http://localhost:3020,http://localhost:8080,http://forgestudio.cn,http://www.forgestudio.cn,http://mine.forgestudio.cn,https://forgestudio.cn,https://www.forgestudio.cn,https://mine.forgestudio.cn,http://47.77.183.24,http://47.77.183.24:8080,http://47.77.183.24:8000"

    # Celery
    celery_broker_url: str = "redis://redis:6379/1"
    celery_result_backend: str = "redis://redis:6379/2"

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8", "extra": "ignore"}


settings = Settings()
