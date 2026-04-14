from celery import Celery

from mine.config import settings

celery = Celery(
    "mine",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
)

celery.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_routes={
        "mine.tasks.tag_article": {"queue": "tagging"},
        "mine.tasks.tag_batch": {"queue": "tagging"},
        "mine.tasks.scheduler_heartbeat": {"queue": "ops"},
        "mine.tasks.health_probe": {"queue": "ops"},
        "mine.tasks.trigger_daily_briefing": {"queue": "ops"},
        "mine.tasks.rescue_untagged": {"queue": "ops"},
    },
    beat_schedule={
        "dispatch-crawl-all": {
            "task": "mine.tasks.crawl_dispatch",
            "schedule": 300.0,
        },
        "twitter-health-check": {
            "task": "mine.tasks.twitter_health_check",
            "schedule": 1800.0,
        },
        "scheduler-heartbeat": {
            "task": "mine.tasks.scheduler_heartbeat",
            "schedule": 60.0,
        },
        "health-probe": {
            "task": "mine.tasks.health_probe",
            "schedule": 300.0,
        },
        "rescue-untagged-daily": {
            "task": "mine.tasks.rescue_untagged",
            "schedule": __import__("celery.schedules", fromlist=["crontab"]).crontab(hour=2, minute=0),
        },
        "trigger-daily-briefing": {
            "task": "mine.tasks.trigger_daily_briefing",
            "schedule": __import__("celery.schedules", fromlist=["crontab"]).crontab(hour=16, minute=30),
        },
    },
)

celery.autodiscover_tasks(["mine.tasks"])
