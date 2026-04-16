"""Comprehensive Admin Dashboard API — commercial-grade analytics."""

import logging
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func, text, distinct, case
from sqlalchemy.ext.asyncio import AsyncSession

from studio.db import get_db
from studio.models import (
    User, UserBehavior, InviteCode, Bookmark,
    Notebook, NotebookItem, GeneratedContent, TrafficSnapshot,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin", tags=["admin"])


# ═══════════════════════════════════════════════════════════════
# 1. DASHBOARD OVERVIEW
# ═══════════════════════════════════════════════════════════════

@router.get("/overview")
async def overview(db: AsyncSession = Depends(get_db)):
    """Core KPIs at a glance."""
    today = date.today()
    yesterday = today - timedelta(days=1)
    week_ago = today - timedelta(days=7)
    month_ago = today - timedelta(days=30)

    # Users
    total_users = (await db.execute(select(func.count(User.id)))).scalar() or 0
    users_today = (await db.execute(select(func.count(User.id)).where(func.date(User.created_at) == today))).scalar() or 0
    users_yesterday = (await db.execute(select(func.count(User.id)).where(func.date(User.created_at) == yesterday))).scalar() or 0
    users_week = (await db.execute(select(func.count(User.id)).where(func.date(User.created_at) >= week_ago))).scalar() or 0
    users_month = (await db.execute(select(func.count(User.id)).where(func.date(User.created_at) >= month_ago))).scalar() or 0

    # Active users (DAU/WAU/MAU)
    dau = (await db.execute(select(func.count(distinct(UserBehavior.user_id))).where(func.date(UserBehavior.created_at) == today))).scalar() or 0
    wau = (await db.execute(select(func.count(distinct(UserBehavior.user_id))).where(func.date(UserBehavior.created_at) >= week_ago))).scalar() or 0
    mau = (await db.execute(select(func.count(distinct(UserBehavior.user_id))).where(func.date(UserBehavior.created_at) >= month_ago))).scalar() or 0

    # Actions
    total_actions = (await db.execute(select(func.count(UserBehavior.id)))).scalar() or 0
    actions_today = (await db.execute(select(func.count(UserBehavior.id)).where(func.date(UserBehavior.created_at) == today))).scalar() or 0

    # Invites
    total_invites = (await db.execute(select(func.count(InviteCode.id)))).scalar() or 0
    used_invites = (await db.execute(select(func.count(InviteCode.id)).where(InviteCode.used_by.isnot(None)))).scalar() or 0

    # Content engagement
    total_bookmarks = (await db.execute(select(func.count(Bookmark.id)))).scalar() or 0
    total_notebooks = (await db.execute(select(func.count(Notebook.id)))).scalar() or 0
    total_generated = (await db.execute(select(func.count(GeneratedContent.id)))).scalar() or 0

    return {
        "users": {
            "total": total_users,
            "today": users_today,
            "yesterday": users_yesterday,
            "this_week": users_week,
            "this_month": users_month,
            "growth_rate": round((users_week / max(users_month - users_week, 1) - 1) * 100, 1) if users_month > users_week else 0,
        },
        "active": {"dau": dau, "wau": wau, "mau": mau,
                    "dau_rate": round(dau / max(total_users, 1) * 100, 1),
                    "wau_rate": round(wau / max(total_users, 1) * 100, 1)},
        "actions": {"total": total_actions, "today": actions_today},
        "invites": {"total": total_invites, "used": used_invites, "available": total_invites - used_invites,
                    "conversion": round(used_invites / max(total_invites, 1) * 100, 1)},
        "engagement": {"bookmarks": total_bookmarks, "notebooks": total_notebooks, "generated": total_generated},
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }


# ═══════════════════════════════════════════════════════════════
# 2. USER ANALYTICS
# ═══════════════════════════════════════════════════════════════

@router.get("/users")
async def list_users(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    sort: str = Query("created_at", pattern="^(created_at|action_count|last_active)$"),
    db: AsyncSession = Depends(get_db),
):
    """Detailed user list with activity stats."""
    result = await db.execute(
        select(User).order_by(User.created_at.desc()).offset((page - 1) * limit).limit(limit)
    )
    users = result.scalars().all()
    total = (await db.execute(select(func.count(User.id)))).scalar() or 0

    items = []
    for u in users:
        action_count = (await db.execute(select(func.count(UserBehavior.id)).where(UserBehavior.user_id == u.id))).scalar() or 0
        last_active = (await db.execute(select(func.max(UserBehavior.created_at)).where(UserBehavior.user_id == u.id))).scalar()
        bookmark_count = (await db.execute(select(func.count(Bookmark.id)).where(Bookmark.user_id == u.id))).scalar() or 0
        notebook_count = (await db.execute(select(func.count(Notebook.id)).where(Notebook.user_id == u.id))).scalar() or 0
        generated_count = (await db.execute(select(func.count(GeneratedContent.id)).where(GeneratedContent.user_id == u.id))).scalar() or 0

        # Days since registration
        days_since = (datetime.now(timezone.utc) - u.created_at.replace(tzinfo=timezone.utc)).days if u.created_at else 0

        items.append({
            "id": str(u.id), "email": u.email, "display_name": u.display_name,
            "role": u.role, "interest_tags": u.interest_tags or [],
            "created_at": u.created_at.isoformat() if u.created_at else None,
            "days_since_register": days_since,
            "action_count": action_count,
            "bookmark_count": bookmark_count,
            "notebook_count": notebook_count,
            "generated_count": generated_count,
            "last_active": last_active.isoformat() if last_active else None,
            "is_active_today": last_active and last_active.date() == date.today() if last_active else False,
        })

    return {"total": total, "page": page, "items": items}


@router.get("/users/trends")
async def user_trends(days: int = Query(30, ge=1, le=90), db: AsyncSession = Depends(get_db)):
    """Daily registration + cumulative user count."""
    since = date.today() - timedelta(days=days)
    result = await db.execute(
        select(func.date(User.created_at).label("day"), func.count(User.id).label("count"))
        .where(func.date(User.created_at) >= since)
        .group_by(func.date(User.created_at)).order_by(func.date(User.created_at))
    )
    daily = [{"date": str(r.day), "count": r.count} for r in result.all()]

    # Cumulative
    total_before = (await db.execute(select(func.count(User.id)).where(func.date(User.created_at) < since))).scalar() or 0
    cumulative = []
    running = total_before
    for d in daily:
        running += d["count"]
        cumulative.append({"date": d["date"], "new": d["count"], "total": running})

    return {"days": cumulative}


ROLE_LABELS = {
    "ai_engineer": "AI 工程师",
    "developer": "开发者",
    "product_manager": "产品经理",
    "founder": "创始人",
    "investor": "投资人",
    "content_creator": "内容创作者",
    "executive": "企业高管",
    "student": "学生/研究者",
    "other": "其他",
}


@router.get("/users/roles")
async def user_roles(db: AsyncSession = Depends(get_db)):
    """User distribution by role."""
    result = await db.execute(
        select(User.role, func.count(User.id).label("count")).group_by(User.role).order_by(func.count(User.id).desc())
    )
    return {"roles": [{"role": ROLE_LABELS.get(r.role, r.role) if r.role else "未设置", "count": r.count} for r in result.all()]}


@router.get("/users/tags")
async def user_tags(db: AsyncSession = Depends(get_db)):
    """Most popular interest tags across all users."""
    result = await db.execute(select(User.interest_tags).where(User.interest_tags.isnot(None)))
    tag_counts: dict[str, int] = {}
    for row in result.all():
        for tag in (row[0] or []):
            tag_counts[tag] = tag_counts.get(tag, 0) + 1
    sorted_tags = sorted(tag_counts.items(), key=lambda x: x[1], reverse=True)
    return {"tags": [{"tag": t, "count": c} for t, c in sorted_tags]}


@router.get("/users/retention")
async def user_retention(db: AsyncSession = Depends(get_db)):
    """Day-level retention: D1/D2/D3/D7/D14/D30 for each registration day."""
    users_result = await db.execute(select(User.id, User.created_at))
    users_data = users_result.all()

    behaviors_result = await db.execute(
        select(UserBehavior.user_id, func.date(UserBehavior.created_at).label("day")).distinct()
    )
    behavior_days: dict[str, set] = {}
    for r in behaviors_result.all():
        uid = str(r.user_id)
        behavior_days.setdefault(uid, set()).add(r.day)

    today = date.today()
    RETENTION_DAYS = [1, 2, 3, 7, 14, 30]

    # --- 1. Daily cohorts (last 14 days) ---
    cohorts = []
    for days_ago in range(14, -1, -1):
        reg_date = today - timedelta(days=days_ago)
        cohort_users = [u for u in users_data if u.created_at and u.created_at.date() == reg_date]
        if not cohort_users:
            continue

        cohort = {
            "date": reg_date.isoformat(),
            "size": len(cohort_users),
            "retention": {},
        }
        for d in RETENTION_DAYS:
            check_date = reg_date + timedelta(days=d)
            if check_date > today:
                cohort["retention"][f"D{d}"] = None
            else:
                active = sum(
                    1 for u in cohort_users
                    if check_date in behavior_days.get(str(u.id), set())
                )
                cohort["retention"][f"D{d}"] = {
                    "active": active,
                    "rate": round(active / len(cohort_users) * 100, 1),
                }
        cohorts.append(cohort)

    # --- 2. Overall retention rates ---
    overall = {}
    for d in RETENTION_DAYS:
        eligible = [u for u in users_data if u.created_at and (today - u.created_at.date()).days >= d]
        if not eligible:
            overall[f"D{d}"] = {"eligible": 0, "retained": 0, "rate": 0}
            continue
        retained = sum(
            1 for u in eligible
            if (u.created_at.date() + timedelta(days=d)) in behavior_days.get(str(u.id), set())
        )
        overall[f"D{d}"] = {
            "eligible": len(eligible),
            "retained": retained,
            "rate": round(retained / len(eligible) * 100, 1),
        }

    return {"cohorts": cohorts, "overall": overall}


# ═══════════════════════════════════════════════════════════════
# 3. BEHAVIOR ANALYTICS
# ═══════════════════════════════════════════════════════════════

@router.get("/behaviors")
async def behavior_list(
    page: int = Query(1, ge=1),
    limit: int = Query(100, ge=1, le=500),
    user_id: str | None = None,
    action: str | None = None,
    db: AsyncSession = Depends(get_db),
):
    """Detailed behavior log with user info."""
    query = select(UserBehavior).order_by(UserBehavior.created_at.desc())
    if user_id:
        query = query.where(UserBehavior.user_id == user_id)
    if action:
        query = query.where(UserBehavior.action == action)
    query = query.offset((page - 1) * limit).limit(limit)

    result = await db.execute(query)
    behaviors = result.scalars().all()

    total_query = select(func.count(UserBehavior.id))
    if user_id:
        total_query = total_query.where(UserBehavior.user_id == user_id)
    if action:
        total_query = total_query.where(UserBehavior.action == action)
    total = (await db.execute(total_query)).scalar() or 0

    # Batch get user names
    user_ids = list(set(str(b.user_id) for b in behaviors))
    user_names: dict[str, str] = {}
    if user_ids:
        users_result = await db.execute(select(User).where(User.id.in_(user_ids)))
        for u in users_result.scalars().all():
            user_names[str(u.id)] = u.display_name

    # Batch fetch article titles
    from studio.services.mine_client import mine_client
    article_ids = list(set(str(b.article_id) for b in behaviors))
    article_titles: dict[str, str] = {}
    try:
        if article_ids:
            articles_data = await mine_client.batch_articles(article_ids[:50])
            for a in articles_data:
                article_titles[a.get("id", "")] = a.get("title", "")
    except Exception:
        pass

    items = [{
        "id": str(b.id),
        "user_id": str(b.user_id),
        "user_name": user_names.get(str(b.user_id), "未知"),
        "article_id": str(b.article_id),
        "article_title": article_titles.get(str(b.article_id), ""),
        "action": b.action,
        "duration_seconds": b.duration_seconds,
        "created_at": b.created_at.isoformat() if b.created_at else None,
    } for b in behaviors]

    return {"total": total, "page": page, "items": items}


@router.get("/behaviors/trends")
async def behavior_trends(days: int = Query(30, ge=1, le=90), db: AsyncSession = Depends(get_db)):
    """Daily action counts + unique users."""
    since = date.today() - timedelta(days=days)
    result = await db.execute(
        select(
            func.date(UserBehavior.created_at).label("day"),
            func.count(UserBehavior.id).label("actions"),
            func.count(distinct(UserBehavior.user_id)).label("users"),
        ).where(func.date(UserBehavior.created_at) >= since)
        .group_by(func.date(UserBehavior.created_at))
        .order_by(func.date(UserBehavior.created_at))
    )
    return {"days": [{"date": str(r.day), "actions": r.actions, "users": r.users} for r in result.all()]}


@router.get("/behaviors/hourly")
async def behavior_hourly(db: AsyncSession = Depends(get_db)):
    """Actions by hour of day (to find peak usage times)."""
    result = await db.execute(
        select(
            func.extract("hour", UserBehavior.created_at).label("hour"),
            func.count(UserBehavior.id).label("count"),
        ).group_by(func.extract("hour", UserBehavior.created_at))
        .order_by(func.extract("hour", UserBehavior.created_at))
    )
    hours = {int(r.hour): r.count for r in result.all()}
    return {"hours": [{"hour": h, "count": hours.get(h, 0)} for h in range(24)]}


@router.get("/behaviors/top-articles")
async def top_articles(days: int = Query(7, ge=1, le=30), db: AsyncSession = Depends(get_db)):
    """Most viewed articles with titles from Mine API."""
    from studio.services.mine_client import mine_client
    since = date.today() - timedelta(days=days)
    result = await db.execute(
        select(
            UserBehavior.article_id,
            func.count(UserBehavior.id).label("views"),
            func.count(distinct(UserBehavior.user_id)).label("unique_viewers"),
        ).where(func.date(UserBehavior.created_at) >= since)
        .where(UserBehavior.action == "view")
        .group_by(UserBehavior.article_id)
        .order_by(func.count(UserBehavior.id).desc())
        .limit(20)
    )
    rows = result.all()

    # Batch fetch titles from Mine
    articles = []
    for r in rows:
        title = ""
        try:
            article = await mine_client.get_article(str(r.article_id))
            title = article.get("title", "")
        except Exception:
            pass
        articles.append({
            "article_id": str(r.article_id),
            "title": title or f"(ID: {str(r.article_id)[:8]})",
            "views": r.views,
            "unique_viewers": r.unique_viewers,
        })
    return {"articles": articles}


# ═══════════════════════════════════════════════════════════════
# 4. CONTENT ANALYTICS (from Mine DB via API)
# ═══════════════════════════════════════════════════════════════

@router.get("/content/overview")
async def content_overview(db: AsyncSession = Depends(get_db)):
    """Article and source stats from Mine."""
    from studio.services.mine_client import mine_client
    try:
        stats = await mine_client.get_stats()
    except Exception:
        stats = {}
    return stats


@router.get("/content/sources")
async def content_sources(db: AsyncSession = Depends(get_db)):
    """Data source list with article counts."""
    from studio.services.mine_client import mine_client
    try:
        sources = await mine_client.get_sources()
    except Exception:
        sources = []
    return {"sources": sources}


# ═══════════════════════════════════════════════════════════════
# 4.5 AI GENERATED CONTENT
# ═══════════════════════════════════════════════════════════════

OUTPUT_TYPE_LABELS = {
    "mindmap": "思维导图",
    "knowledge_graph": "知识图谱",
    "blog": "博客文章",
    "category_summary": "分类总结",
    "summary": "文章摘要",
}


@router.get("/generated")
async def list_generated(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    """List all AI generated contents with user info."""
    result = await db.execute(
        select(GeneratedContent).order_by(GeneratedContent.created_at.desc())
        .offset((page - 1) * limit).limit(limit)
    )
    items_raw = result.scalars().all()
    total = (await db.execute(select(func.count(GeneratedContent.id)))).scalar() or 0

    # Get user names
    user_ids = list(set(str(g.user_id) for g in items_raw))
    user_names: dict[str, str] = {}
    if user_ids:
        users_result = await db.execute(select(User).where(User.id.in_(user_ids)))
        for u in users_result.scalars().all():
            user_names[str(u.id)] = u.display_name

    # Get article titles from Mine
    from studio.services.mine_client import mine_client
    article_titles: dict[str, str] = {}
    source_ids = list(set(str(g.source_id) for g in items_raw if g.source_type == "article"))
    try:
        if source_ids:
            articles_data = await mine_client.batch_articles(source_ids[:50])
            for a in articles_data:
                article_titles[a.get("id", "")] = a.get("title", "")
    except Exception:
        pass

    items = []
    for g in items_raw:
        # Extract preview from output_data
        od = g.output_data or {}
        preview = ""
        if g.output_type == "blog":
            preview = od.get("title", "")
        elif g.output_type == "mindmap":
            preview = od.get("title", "") or od.get("mindmap", {}).get("root", {}).get("text", "")
        elif g.output_type == "knowledge_graph":
            nodes = od.get("graph", {}).get("nodes", [])
            preview = f"{len(nodes)} 个节点"
        elif g.output_type == "category_summary":
            preview = (od.get("summary", "") or "")[:80]
        else:
            preview = str(od)[:80]

        items.append({
            "id": str(g.id),
            "output_type": g.output_type,
            "output_type_label": OUTPUT_TYPE_LABELS.get(g.output_type, g.output_type),
            "source_type": g.source_type,
            "source_id": str(g.source_id),
            "source_title": article_titles.get(str(g.source_id), ""),
            "user_id": str(g.user_id),
            "user_name": user_names.get(str(g.user_id), "未知"),
            "preview": preview,
            "output_data": od,
            "created_at": g.created_at.isoformat() if g.created_at else None,
        })

    # Stats by type
    type_result = await db.execute(
        select(GeneratedContent.output_type, func.count(GeneratedContent.id).label("count"))
        .group_by(GeneratedContent.output_type).order_by(func.count(GeneratedContent.id).desc())
    )
    by_type = [{"type": OUTPUT_TYPE_LABELS.get(r.output_type, r.output_type), "count": r.count} for r in type_result.all()]

    return {"total": total, "page": page, "items": items, "by_type": by_type}


# ═══════════════════════════════════════════════════════════════
# 5. TRAFFIC ANALYTICS (nginx logs)
# ═══════════════════════════════════════════════════════════════

NGINX_LOG = "/var/log/nginx_data/access.log"


def _parse_nginx_logs(hours: int = 24) -> list[dict]:
    import json as _json, os
    if not os.path.exists(NGINX_LOG):
        return []
    cutoff = datetime.now(timezone.utc) - timedelta(hours=hours)
    entries = []
    try:
        with open(NGINX_LOG, "r") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    entry = _json.loads(line)
                    t = entry.get("time", "")
                    if t:
                        dt = datetime.fromisoformat(t)
                        if dt.tzinfo is None:
                            dt = dt.replace(tzinfo=timezone.utc)
                        if dt >= cutoff:
                            entry["_dt"] = dt
                            entries.append(entry)
                except (_json.JSONDecodeError, ValueError):
                    continue
    except Exception:
        pass
    return entries


def _aggregate_hour(entries: list[dict]) -> dict:
    page_entries = [e for e in entries if not any(
        e.get("uri", "").startswith(p) for p in ["/health", "/_next/", "/favicon", "/icon."]
    )]
    all_ips = set(e.get("ip", "") for e in page_entries)
    pv = [e for e in page_entries if e.get("method") == "GET" and not e.get("uri", "").startswith("/api/")]
    api = [e for e in page_entries if e.get("uri", "").startswith("/api/")]
    ip_counts: dict[str, int] = {}
    for e in page_entries:
        ip = e.get("ip", "")
        if ip:
            ip_counts[ip] = ip_counts.get(ip, 0) + 1
    top_ips = [{"ip": ip, "count": c} for ip, c in sorted(ip_counts.items(), key=lambda x: x[1], reverse=True)[:15]]
    page_counts: dict[str, int] = {}
    for e in pv:
        uri = e.get("uri", "").split("?")[0]
        if uri:
            page_counts[uri] = page_counts.get(uri, 0) + 1
    top_pages = [{"path": p, "count": c} for p, c in sorted(page_counts.items(), key=lambda x: x[1], reverse=True)[:15]]
    status_counts: dict[str, int] = {}
    for e in page_entries:
        s = str(e.get("status", 0))
        status_counts[s] = status_counts.get(s, 0) + 1
    return {"requests": len(page_entries), "unique_ips": len(all_ips), "page_views": len(pv),
            "api_calls": len(api), "top_ips": top_ips, "top_pages": top_pages, "status_codes": status_counts}


async def _resolve_ips(ips: list[str]) -> dict[str, dict]:
    import httpx
    locations: dict[str, dict] = {}
    try:
        to_resolve = [ip for ip in ips if ip not in ("127.0.0.1", "172.20.0.1")]
        if to_resolve:
            async with httpx.AsyncClient(timeout=5) as client:
                resp = await client.post(
                    "http://ip-api.com/batch?fields=query,country,regionName,city,isp&lang=zh-CN",
                    json=[{"query": ip} for ip in to_resolve[:100]],
                )
                if resp.status_code == 200:
                    for item in resp.json():
                        locations[item.get("query", "")] = {
                            "country": item.get("country", ""), "region": item.get("regionName", ""),
                            "city": item.get("city", ""), "isp": item.get("isp", ""),
                        }
    except Exception:
        pass
    return locations


@router.post("/traffic/snapshot")
async def save_traffic_snapshot(db: AsyncSession = Depends(get_db)):
    entries = _parse_nginx_logs(hours=2)
    if not entries:
        return {"saved": 0}
    hourly: dict[str, list] = {}
    for e in entries:
        dt = e.get("_dt")
        if dt:
            hk = dt.strftime("%Y-%m-%d %H:00")
            hourly.setdefault(hk, []).append(e)
    saved = 0
    for hour_key, hour_entries in hourly.items():
        agg = _aggregate_hour(hour_entries)
        from sqlalchemy.dialects.postgresql import insert as pg_insert
        stmt = pg_insert(TrafficSnapshot).values(
            hour=hour_key, requests=agg["requests"], unique_ips=agg["unique_ips"],
            page_views=agg["page_views"], api_calls=agg["api_calls"],
            top_ips=agg["top_ips"], top_pages=agg["top_pages"], status_codes=agg["status_codes"],
        ).on_conflict_do_update(
            index_elements=["hour"],
            set_={"requests": agg["requests"], "unique_ips": agg["unique_ips"], "page_views": agg["page_views"],
                   "api_calls": agg["api_calls"], "top_ips": agg["top_ips"], "top_pages": agg["top_pages"],
                   "status_codes": agg["status_codes"]},
        )
        await db.execute(stmt)
        saved += 1
    await db.commit()
    return {"saved": saved}


@router.get("/traffic")
async def traffic_stats(hours: int = Query(24, ge=1, le=720), db: AsyncSession = Depends(get_db)):
    try:
        await save_traffic_snapshot(db)
    except Exception:
        pass
    since_hour = (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%d %H:00")
    result = await db.execute(
        select(TrafficSnapshot).where(TrafficSnapshot.hour >= since_hour).order_by(TrafficSnapshot.hour)
    )
    snapshots = result.scalars().all()
    if not snapshots:
        return {"period_hours": hours, "total_requests": 0, "unique_ips": 0, "page_views": 0,
                "api_calls": 0, "by_hour": [], "top_pages": [], "top_ips": [], "status_codes": {}}
    total_req = sum(s.requests for s in snapshots)
    total_pv = sum(s.page_views for s in snapshots)
    total_api = sum(s.api_calls for s in snapshots)
    ip_totals: dict[str, int] = {}
    for s in snapshots:
        for ip_entry in (s.top_ips or []):
            ip_totals[ip_entry["ip"]] = ip_totals.get(ip_entry["ip"], 0) + ip_entry["count"]
    top_ips_merged = sorted(ip_totals.items(), key=lambda x: x[1], reverse=True)[:15]
    ip_locations = await _resolve_ips([ip for ip, _ in top_ips_merged])
    page_totals: dict[str, int] = {}
    for s in snapshots:
        for pg in (s.top_pages or []):
            page_totals[pg["path"]] = page_totals.get(pg["path"], 0) + pg["count"]
    top_pages_merged = sorted(page_totals.items(), key=lambda x: x[1], reverse=True)[:15]
    status_totals: dict[str, int] = {}
    for s in snapshots:
        for code, cnt in (s.status_codes or {}).items():
            status_totals[code] = status_totals.get(code, 0) + cnt
    by_hour = [{"time": s.hour, "requests": s.requests, "visitors": s.unique_ips} for s in snapshots]
    return {
        "period_hours": hours, "total_requests": total_req, "unique_ips": len(ip_totals),
        "page_views": total_pv, "api_calls": total_api, "by_hour": by_hour,
        "top_pages": [{"path": p, "count": c} for p, c in top_pages_merged],
        "top_ips": [{"ip": ip, "count": c, **(ip_locations.get(ip, {}))} for ip, c in top_ips_merged],
        "status_codes": status_totals,
    }


# ═══════════════════════════════════════════════════════════════
# 6. INVITE CODE MANAGEMENT
# ═══════════════════════════════════════════════════════════════

@router.get("/invites")
async def list_invites(page: int = Query(1, ge=1), limit: int = Query(50, ge=1, le=200), db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(InviteCode).order_by(InviteCode.created_at.desc()).offset((page - 1) * limit).limit(limit))
    codes = result.scalars().all()
    total = (await db.execute(select(func.count(InviteCode.id)))).scalar() or 0
    items = []
    for c in codes:
        creator_name = None
        if c.created_by:
            creator = await db.get(User, c.created_by)
            creator_name = creator.display_name if creator else None
        user_name = None
        if c.used_by:
            used_user = await db.get(User, c.used_by)
            user_name = used_user.display_name if used_user else None
        items.append({
            "code": c.code, "created_by": str(c.created_by) if c.created_by else None,
            "creator_name": creator_name or "系统",
            "used_by": str(c.used_by) if c.used_by else None, "user_name": user_name,
            "used_at": c.used_at.isoformat() if c.used_at else None,
            "expires_at": c.expires_at.isoformat() if c.expires_at else None,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        })
    return {"total": total, "page": page, "items": items}


# ═══════════════════════════════════════════════════════════════
# 7. SYSTEM HEALTH
# ═══════════════════════════════════════════════════════════════

@router.get("/system")
async def system_health(db: AsyncSession = Depends(get_db)):
    """Server resource usage and service status."""
    import os, shutil

    # DB sizes
    studio_size = (await db.execute(text("SELECT pg_database_size(current_database())"))).scalar() or 0

    # Table row counts
    tables = {}
    for table_name in ["users", "user_behaviors", "invite_codes", "bookmarks", "notebooks",
                        "notebook_items", "generated_contents", "daily_briefs", "traffic_snapshots"]:
        try:
            cnt = (await db.execute(text(f"SELECT COUNT(*) FROM {table_name}"))).scalar() or 0
            tables[table_name] = cnt
        except Exception:
            tables[table_name] = -1

    # Disk usage
    disk = shutil.disk_usage("/")

    return {
        "database": {
            "size_mb": round(studio_size / 1024 / 1024, 1),
            "tables": tables,
        },
        "disk": {
            "total_gb": round(disk.total / 1024**3, 1),
            "used_gb": round(disk.used / 1024**3, 1),
            "free_gb": round(disk.free / 1024**3, 1),
            "usage_pct": round(disk.used / disk.total * 100, 1),
        },
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }
