"""Admin dashboard API — user stats, registration/login tracking, visit analytics."""

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func, text, case, literal_column
from sqlalchemy.ext.asyncio import AsyncSession

from studio.db import get_db
from studio.models import User, UserBehavior, InviteCode, Bookmark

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
