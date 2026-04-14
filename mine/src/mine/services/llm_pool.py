"""LLM API key pool with auto-skip on 401/429.

Usage:
    from mine.services.llm_pool import get_llm_client, mark_key_bad

    # Get a client backed by the current healthy key
    client = get_llm_client()
    try:
        resp = client.chat.completions.create(...)
    except AuthenticationError:
        mark_key_bad(client._api_key_tag)
        # retry with next key
        client = get_llm_client()

Backward compatible: if OPENAI_API_KEYS is empty, falls back to single
OPENAI_API_KEY — behavior identical to the legacy code path.
"""
import logging
import time
from typing import List

from openai import OpenAI
import redis

from mine.config import settings

logger = logging.getLogger(__name__)

_redis = redis.Redis.from_url(settings.redis_url, decode_responses=True)

BAD_KEY_PREFIX = "mine:llm:bad_key:"
BAD_KEY_TTL = 3600  # mark bad for 1 hour


def _all_keys() -> List[str]:
    """Return full pool list (from OPENAI_API_KEYS if set, else single key)."""
    pool = settings.openai_api_keys.strip()
    if pool:
        return [k.strip() for k in pool.split(",") if k.strip()]
    if settings.openai_api_key:
        return [settings.openai_api_key]
    return []


def _key_tag(key: str) -> str:
    """Short display tag for a key (last 6 chars) — safe to log."""
    return f"...{key[-6:]}" if len(key) >= 6 else "<empty>"


def _is_bad(key: str) -> bool:
    return _redis.get(BAD_KEY_PREFIX + _key_tag(key)) is not None


def mark_key_bad(key: str, reason: str = "") -> None:
    """Mark a key bad so the pool skips it for BAD_KEY_TTL seconds."""
    tag = _key_tag(key)
    _redis.set(BAD_KEY_PREFIX + tag, reason or "unknown", ex=BAD_KEY_TTL)
    logger.warning(f"[llm_pool] marked key {tag} bad: {reason}")


def get_healthy_key() -> str:
    """Return the first healthy key from the pool. Raises if all are bad."""
    keys = _all_keys()
    if not keys:
        raise RuntimeError("no openai api key configured")
    for key in keys:
        if not _is_bad(key):
            return key
    # All keys are bad — emit alert (import here to avoid cycle)
    try:
        from mine.tasks.ops import _send_alert
        _send_alert(
            "🔴 所有 LLM key 都挂了",
            f"pool size={len(keys)}, all bad. 需要手动加 key 或等过期",
            dedupe_key="llm-all-bad",
        )
    except Exception:
        pass
    raise RuntimeError(f"all {len(keys)} llm keys are marked bad")


def get_llm_client() -> OpenAI:
    """Return an OpenAI client bound to a healthy key. Tag stored on client."""
    key = get_healthy_key()
    client = OpenAI(api_key=key, base_url=settings.openai_base_url)
    client._api_key_tag = key  # stash for caller to mark_key_bad
    return client


def call_with_failover(fn, max_attempts: int = 3):
    """Call fn(client) with automatic key failover on auth/quota errors."""
    from openai import AuthenticationError, RateLimitError, APIStatusError
    last_err = None
    for attempt in range(max_attempts):
        client = get_llm_client()
        try:
            return fn(client)
        except AuthenticationError as e:
            mark_key_bad(client._api_key_tag, f"401 {str(e)[:100]}")
            last_err = e
        except RateLimitError as e:
            # rate limit: mark temporarily bad
            mark_key_bad(client._api_key_tag, f"429 {str(e)[:100]}")
            last_err = e
        except APIStatusError as e:
            # 5xx / other status — don\'t mark key bad, just retry briefly
            last_err = e
            time.sleep(1)
    raise last_err if last_err else RuntimeError("call_with_failover exhausted")
