"""Admin dashboard API — user stats, registration/login tracking, visit analytics."""

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func, text, case, literal_column
from sqlalchemy.ext.asyncio import AsyncSession

from studio.db import get_db
from studio.models import User, UserBehavior, InviteCode, Bookmark, TrafficSnapshot

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/overview")
async def overview(db: AsyncSession = Depends(get_db)):
    """Dashboard overview: key metrics at a glance."""
    now = datetime.now(timezone.utc)
    today = date.today()
    week_ago = today - timedelta(days=7)
    month_ago = today - timedelta(days=30)

    # Total users
    total_users = (await db.execute(select(func.count(User.id)))).scalar() or 0

    # Users registered today / this week / this month
    users_today = (await db.execute(
        select(func.count(User.id)).where(func.date(User.created_at) == today)
    )).scalar() or 0
    users_week = (await db.execute(
        select(func.count(User.id)).where(func.date(User.created_at) >= week_ago)
    )).scalar() or 0
    users_month = (await db.execute(
        select(func.count(User.id)).where(func.date(User.created_at) >= month_ago)
    )).scalar() or 0

    # Active users (had behavior) today / week / month
    active_today = (await db.execute(
        select(func.count(func.distinct(UserBehavior.user_id)))
        .where(func.date(UserBehavior.created_at) == today)
    )).scalar() or 0
    active_week = (await db.execute(
        select(func.count(func.distinct(UserBehavior.user_id)))
        .where(func.date(UserBehavior.created_at) >= week_ago)
    )).scalar() or 0
    active_month = (await db.execute(
        select(func.count(func.distinct(UserBehavior.user_id)))
        .where(func.date(UserBehavior.created_at) >= month_ago)
    )).scalar() or 0

    # Total actions today
    actions_today = (await db.execute(
        select(func.count(UserBehavior.id))
        .where(func.date(UserBehavior.created_at) == today)
    )).scalar() or 0

    # Invite codes stats
    total_invites = (await db.execute(select(func.count(InviteCode.id)))).scalar() or 0
    used_invites = (await db.execute(
        select(func.count(InviteCode.id)).where(InviteCode.used_by.isnot(None))
    )).scalar() or 0

    # Bookmarks total
    total_bookmarks = (await db.execute(select(func.count(Bookmark.id)))).scalar() or 0

    return {
        "users": {
            "total": total_users,
            "today": users_today,
            "this_week": users_week,
            "this_month": users_month,
        },
        "active_users": {
            "today": active_today,
            "this_week": active_week,
            "this_month": active_month,
        },
        "actions_today": actions_today,
        "invites": {
            "total": total_invites,
            "used": used_invites,
            "available": total_invites - used_invites,
        },
        "bookmarks_total": total_bookmarks,
        "generated_at": now.isoformat(),
    }


@router.get("/users")
async def list_users(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    """List all registered users with stats."""
    # Get users
    result = await db.execute(
        select(User)
        .order_by(User.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    )
    users = result.scalars().all()

    total = (await db.execute(select(func.count(User.id)))).scalar() or 0

    items = []
    for u in users:
        # Action count for this user
        action_count = (await db.execute(
            select(func.count(UserBehavior.id))
            .where(UserBehavior.user_id == u.id)
        )).scalar() or 0

        # Last active
        last_active = (await db.execute(
            select(func.max(UserBehavior.created_at))
            .where(UserBehavior.user_id == u.id)
        )).scalar()

        # Invite codes generated / used
        invite_count = (await db.execute(
            select(func.count(InviteCode.id))
            .where(InviteCode.created_by == u.id)
        )).scalar() or 0

        items.append({
            "id": str(u.id),
            "email": u.email,
            "display_name": u.display_name,
            "role": u.role,
            "interest_tags": u.interest_tags or [],
            "created_at": u.created_at.isoformat() if u.created_at else None,
            "action_count": action_count,
            "last_active": last_active.isoformat() if last_active else None,
            "invite_codes_generated": invite_count,
        })

    return {"total": total, "page": page, "items": items}


@router.get("/trends/registrations")
async def registration_trends(
    days: int = Query(30, ge=1, le=90),
    db: AsyncSession = Depends(get_db),
):
    """Daily registration counts."""
    since = date.today() - timedelta(days=days)
    result = await db.execute(
        select(
            func.date(User.created_at).label("day"),
            func.count(User.id).label("count"),
        )
        .where(func.date(User.created_at) >= since)
        .group_by(func.date(User.created_at))
        .order_by(func.date(User.created_at))
    )
    rows = result.all()
    return {"days": [{"date": str(r.day), "count": r.count} for r in rows]}


@router.get("/trends/active-users")
async def active_user_trends(
    days: int = Query(30, ge=1, le=90),
    db: AsyncSession = Depends(get_db),
):
    """Daily active user counts (unique users with actions)."""
    since = date.today() - timedelta(days=days)
    result = await db.execute(
        select(
            func.date(UserBehavior.created_at).label("day"),
            func.count(func.distinct(UserBehavior.user_id)).label("count"),
        )
        .where(func.date(UserBehavior.created_at) >= since)
        .group_by(func.date(UserBehavior.created_at))
        .order_by(func.date(UserBehavior.created_at))
    )
    rows = result.all()
    return {"days": [{"date": str(r.day), "count": r.count} for r in rows]}


@router.get("/trends/actions")
async def action_trends(
    days: int = Query(30, ge=1, le=90),
    db: AsyncSession = Depends(get_db),
):
    """Daily action counts by type."""
    since = date.today() - timedelta(days=days)
    result = await db.execute(
        select(
            func.date(UserBehavior.created_at).label("day"),
            UserBehavior.action,
            func.count(UserBehavior.id).label("count"),
        )
        .where(func.date(UserBehavior.created_at) >= since)
        .group_by(func.date(UserBehavior.created_at), UserBehavior.action)
        .order_by(func.date(UserBehavior.created_at))
    )
    rows = result.all()

    # Group by day
    by_day: dict[str, dict] = {}
    for r in rows:
        day_str = str(r.day)
        if day_str not in by_day:
            by_day[day_str] = {"date": day_str, "total": 0}
        by_day[day_str][r.action] = r.count
        by_day[day_str]["total"] += r.count

    return {"days": list(by_day.values())}


@router.get("/invites")
async def list_invites(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    """List all invite codes with usage status."""
    result = await db.execute(
        select(InviteCode)
        .order_by(InviteCode.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    )
    codes = result.scalars().all()
    total = (await db.execute(select(func.count(InviteCode.id)))).scalar() or 0

    items = []
    for c in codes:
        # Get creator name
        creator_name = None
        if c.created_by:
            creator = await db.get(User, c.created_by)
            creator_name = creator.display_name if creator else None

        # Get user name
        user_name = None
        if c.used_by:
            used_user = await db.get(User, c.used_by)
            user_name = used_user.display_name if used_user else None

        items.append({
            "code": c.code,
            "created_by": str(c.created_by) if c.created_by else None,
            "creator_name": creator_name or "系统",
            "used_by": str(c.used_by) if c.used_by else None,
            "user_name": user_name,
            "used_at": c.used_at.isoformat() if c.used_at else None,
            "expires_at": c.expires_at.isoformat() if c.expires_at else None,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        })

    return {"total": total, "page": page, "items": items}


NGINX_LOG = "/var/log/nginx_data/access.log"


def _parse_nginx_logs(hours: int = 24) -> list[dict]:
    """Parse JSON-format nginx access log, return entries within last N hours."""
    import json as _json
    import os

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
    """Aggregate log entries into hourly stats."""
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

    return {
        "requests": len(page_entries),
        "unique_ips": len(all_ips),
        "page_views": len(pv),
        "api_calls": len(api),
        "top_ips": top_ips,
        "top_pages": top_pages,
        "status_codes": status_counts,
    }


async def _resolve_ips(ips: list[str]) -> dict[str, dict]:
    """Batch resolve IP locations via ip-api.com."""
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
                            "country": item.get("country", ""),
                            "region": item.get("regionName", ""),
                            "city": item.get("city", ""),
                            "isp": item.get("isp", ""),
                        }
    except Exception:
        pass
    return locations


@router.post("/traffic/snapshot")
async def save_traffic_snapshot(db: AsyncSession = Depends(get_db)):
    """Persist current nginx log data into DB, then it won't be lost on restart."""
    entries = _parse_nginx_logs(hours=2)
    if not entries:
        return {"saved": 0}

    # Group by hour
    hourly: dict[str, list] = {}
    for e in entries:
        dt = e.get("_dt")
        if dt:
            hk = dt.strftime("%Y-%m-%d %H:00")
            hourly.setdefault(hk, []).append(e)

    saved = 0
    for hour_key, hour_entries in hourly.items():
        agg = _aggregate_hour(hour_entries)
        # Upsert
        from sqlalchemy.dialects.postgresql import insert as pg_insert
        stmt = pg_insert(TrafficSnapshot).values(
            hour=hour_key,
            requests=agg["requests"],
            unique_ips=agg["unique_ips"],
            page_views=agg["page_views"],
            api_calls=agg["api_calls"],
            top_ips=agg["top_ips"],
            top_pages=agg["top_pages"],
            status_codes=agg["status_codes"],
        ).on_conflict_do_update(
            index_elements=["hour"],
            set_={
                "requests": agg["requests"],
                "unique_ips": agg["unique_ips"],
                "page_views": agg["page_views"],
                "api_calls": agg["api_calls"],
                "top_ips": agg["top_ips"],
                "top_pages": agg["top_pages"],
                "status_codes": agg["status_codes"],
            },
        )
        await db.execute(stmt)
        saved += 1
    await db.commit()
    return {"saved": saved}


@router.get("/traffic")
async def traffic_stats(
    hours: int = Query(24, ge=1, le=720),
    db: AsyncSession = Depends(get_db),
):
    """Combine DB snapshots (historical) + live nginx log (current hour)."""
    # 1. Auto-snapshot current log before querying
    try:
        await save_traffic_snapshot(db)
    except Exception:
        pass

    # 2. Query DB for all snapshots in range
    since_hour = (datetime.now(timezone.utc) - timedelta(hours=hours)).strftime("%Y-%m-%d %H:00")
    result = await db.execute(
        select(TrafficSnapshot)
        .where(TrafficSnapshot.hour >= since_hour)
        .order_by(TrafficSnapshot.hour)
    )
    snapshots = result.scalars().all()

    if not snapshots:
        return {
            "period_hours": hours,
            "total_requests": 0, "unique_ips": 0, "page_views": 0, "api_calls": 0,
            "by_hour": [], "top_pages": [], "top_ips": [], "status_codes": {},
        }

    # 3. Aggregate across all hours
    total_req = sum(s.requests for s in snapshots)
    total_pv = sum(s.page_views for s in snapshots)
    total_api = sum(s.api_calls for s in snapshots)

    # Merge IPs across hours
    ip_totals: dict[str, int] = {}
    for s in snapshots:
        for ip_entry in (s.top_ips or []):
            ip_totals[ip_entry["ip"]] = ip_totals.get(ip_entry["ip"], 0) + ip_entry["count"]
    top_ips_merged = sorted(ip_totals.items(), key=lambda x: x[1], reverse=True)[:15]

    # Resolve locations for top IPs
    ip_locations = await _resolve_ips([ip for ip, _ in top_ips_merged])

    # Merge pages across hours
    page_totals: dict[str, int] = {}
    for s in snapshots:
        for pg in (s.top_pages or []):
            page_totals[pg["path"]] = page_totals.get(pg["path"], 0) + pg["count"]
    top_pages_merged = sorted(page_totals.items(), key=lambda x: x[1], reverse=True)[:15]

    # Merge status codes
    status_totals: dict[str, int] = {}
    for s in snapshots:
        for code, cnt in (s.status_codes or {}).items():
            status_totals[code] = status_totals.get(code, 0) + cnt

    # Unique IPs estimate (sum of hourly uniques, not deduplicated — good enough)
    total_unique = len(ip_totals)

    by_hour = [
        {"time": s.hour, "requests": s.requests, "visitors": s.unique_ips}
        for s in snapshots
    ]

    return {
        "period_hours": hours,
        "total_requests": total_req,
        "unique_ips": total_unique,
        "page_views": total_pv,
        "api_calls": total_api,
        "by_hour": by_hour,
        "top_pages": [{"path": p, "count": c} for p, c in top_pages_merged],
        "top_ips": [
            {"ip": ip, "count": c, **(ip_locations.get(ip, {}))}
            for ip, c in top_ips_merged
        ],
        "status_codes": status_totals,
    }
