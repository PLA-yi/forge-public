"""Ops tasks: daily briefing trigger, health probe, scheduler heartbeat, alerting."""
import json
import logging
import time
from datetime import datetime, timezone

import httpx
import redis
from sqlalchemy import create_engine, text

from mine.celery_app import celery
from mine.config import settings

logger = logging.getLogger(__name__)

_redis = redis.Redis.from_url(settings.redis_url, decode_responses=True)


def _send_alert(title: str, body: str, dedupe_key: str | None = None) -> None:
    """Send to webhook (Feishu/DingTalk text format). No-op if webhook not set."""
    if not settings.alert_webhook_url:
        logger.warning(f"[ALERT no webhook] {title}: {body}")
        return
    if dedupe_key:
        k = f"mine:alert:dedupe:{dedupe_key}"
        if _redis.set(k, "1", nx=True, ex=settings.alert_min_interval) is None:
            logger.info(f"[ALERT suppressed by dedupe] {dedupe_key}")
            return
    payload = {
        "msg_type": "text",
        "content": {"text": f"[FORGE Mine] {title}\n{body}"},
    }
    try:
        httpx.post(settings.alert_webhook_url, json=payload, timeout=10)
    except Exception as e:
        logger.error(f"alert webhook failed: {e}")


@celery.task(name="mine.tasks.scheduler_heartbeat")
def scheduler_heartbeat() -> dict:
    """Write heartbeat so health_probe can verify beat is alive."""
    ts = int(time.time())
    _redis.set("mine:scheduler:heartbeat", ts, ex=600)
    return {"ts": ts}


@celery.task(name="mine.tasks.trigger_daily_briefing", bind=True, max_retries=5)
def trigger_daily_briefing(self) -> dict:
    """Hit studio daily-briefing endpoint to pre-generate yesterday cache."""
    url = f"{settings.studio_api_url}/api/v1/feed/daily-briefing"
    try:
        r = httpx.get(url, timeout=120)
        r.raise_for_status()
        data = r.json()
        sections = len(data.get("sections", []))
        total = data.get("total_articles", 0)
        logger.info(f"daily-briefing triggered: date={data.get('date')} sections={sections} total={total}")
        if sections == 0:
            _send_alert(
                "⚠️ 日报生成为空",
                f"date={data.get('date')} sections=0 — 检查 mine 采集是否正常",
                dedupe_key=f"briefing-empty-{data.get('date')}",
            )
        return {"date": data.get("date"), "sections": sections, "total": total}
    except Exception as e:
        logger.error(f"trigger_daily_briefing failed: {e}")
        if self.request.retries >= self.max_retries:
            _send_alert(
                "🔴 日报触发失败",
                f"URL={url} err={type(e).__name__}: {str(e)[:200]}",
                dedupe_key="briefing-trigger-fail",
            )
            return {"error": str(e)}
        raise self.retry(exc=e, countdown=60 * (self.request.retries + 1))


@celery.task(name="mine.tasks.health_probe")
def health_probe() -> dict:
    """Periodic health check: scheduler heartbeat, LLM, tagging backlog."""
    report: dict = {"ts": datetime.now(timezone.utc).isoformat(), "checks": {}}

    # 1. Scheduler heartbeat freshness
    hb = _redis.get("mine:scheduler:heartbeat")
    if hb is None:
        report["checks"]["scheduler"] = {"ok": False, "reason": "no heartbeat"}
        _send_alert(
            "🔴 Scheduler 无心跳",
            "mine:scheduler:heartbeat 键不存在，celery beat 可能未运行",
            dedupe_key="scheduler-nohb",
        )
    else:
        age = int(time.time()) - int(hb)
        ok = age < 180
        report["checks"]["scheduler"] = {"ok": ok, "age_s": age}
        if not ok:
            _send_alert(
                "🔴 Scheduler 心跳过期",
                f"心跳 {age}s 前 (阈值 180s)，celery beat 可能卡死",
                dedupe_key="scheduler-stale",
            )

    # 2. LLM liveness
    try:
        from openai import OpenAI
        client = OpenAI(api_key=settings.openai_api_key, base_url=settings.openai_base_url)
        resp = client.chat.completions.create(
            model=settings.openai_model_light,
            messages=[{"role": "user", "content": "ping"}],
            max_tokens=5,
            temperature=0,
        )
        report["checks"]["llm"] = {"ok": True, "model": settings.openai_model_light}
    except Exception as e:
        err_type = type(e).__name__
        err_msg = str(e)[:200]
        report["checks"]["llm"] = {"ok": False, "error": f"{err_type}: {err_msg}"}
        _send_alert(
            "🔴 LLM API 不可用",
            f"model={settings.openai_model_light} err={err_type}: {err_msg}",
            dedupe_key="llm-down",
        )

    # 3. Tagging backlog
    try:
        engine = create_engine(settings.database_url_sync)
        with engine.connect() as conn:
            row = conn.execute(text("""
                SELECT COUNT(*) FROM raw_articles r
                LEFT JOIN tagged_articles t ON t.raw_article_id = r.id
                WHERE t.raw_article_id IS NULL
                  AND r.collected_at > NOW() - INTERVAL '24 hours'
            """)).scalar()
        report["checks"]["backlog"] = {"untagged_24h": int(row or 0)}
        if row and row > 100:
            _send_alert(
                "⚠️ 打标积压",
                f"24h 内 {row} 篇文章未打标，tagger 可能有问题",
                dedupe_key="backlog-high",
            )
    except Exception as e:
        report["checks"]["backlog"] = {"error": str(e)[:100]}

    _redis.set("mine:health:last_report", json.dumps(report), ex=3600)
    return report

@celery.task(name="mine.tasks.rescue_untagged")
def rescue_untagged(max_age_days: int = 7, batch_limit: int = 500) -> dict:
    """Re-dispatch tag_article for raw articles missing a tagged row.

    Runs daily to catch articles that failed tagging (LLM down, JSON parse error,
    transient bug). Uses batch_limit to avoid swamping the tagging queue.
    """
    from mine.tasks.tag import tag_article
    engine = create_engine(settings.database_url_sync)
    dispatched = 0
    skipped = 0
    sample_ids = []
    with engine.connect() as conn:
        rows = conn.execute(text(f"""
            SELECT r.id::text
            FROM raw_articles r
            LEFT JOIN tagged_articles t ON t.raw_article_id = r.id
            WHERE t.raw_article_id IS NULL
              AND r.collected_at > NOW() - INTERVAL '{max_age_days} days'
            ORDER BY r.collected_at DESC
            LIMIT :lim
        """), {"lim": batch_limit}).fetchall()
    for (rid,) in rows:
        try:
            tag_article.apply_async(args=[rid], queue="tagging")
            dispatched += 1
            if len(sample_ids) < 3:
                sample_ids.append(rid)
        except Exception as e:
            skipped += 1
            logger.error(f"rescue dispatch failed for {rid}: {e}")
    result = {
        "dispatched": dispatched,
        "skipped": skipped,
        "max_age_days": max_age_days,
        "sample_ids": sample_ids,
    }
    logger.info(f"rescue_untagged: {result}")
    if dispatched > 50:
        _send_alert(
            "ℹ️ 死信 rescue 触发",
            f"重新派发 {dispatched} 篇未打标文章到 tagging 队列 (batch_limit={batch_limit})",
            dedupe_key=f"rescue-{dispatched}",
        )
    return result

