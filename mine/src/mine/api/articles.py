from datetime import datetime
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from mine.db import get_db
from mine.models import TaggedArticle, RawArticle
import trafilatura

import re as _re

def _clean_content(text):
    """Aggressively clean raw crawled content to remove nav/metadata noise."""
    if not text or len(text) < 50:
        return text

    # Try trafilatura for HTML content first
    if '<' in text and '>' in text:
        try:
            cleaned = trafilatura.extract(text, include_comments=False, include_tables=False, favor_precision=True)
            if cleaned and len(cleaned) > 50:
                text = cleaned
        except Exception:
            pass

    # Strip HTML tags & entities
    text = _re.sub(r'<[^>]+>', '', text)
    text = text.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"')

    # Remove bold-wrapped nav items like **创业者服务**
    text = _re.sub(r"^\*\*[^*]{1,15}\*\*$", "", text, flags=_re.MULTILINE)
    # Strip Jina Reader metadata headers
    text = _re.sub(r'^Title:.*$', '', text, flags=_re.MULTILINE)
    text = _re.sub(r'^URL Source:.*$', '', text, flags=_re.MULTILINE)
    text = _re.sub(r'^Published Time:.*$', '', text, flags=_re.MULTILINE)
    text = _re.sub(r'^Markdown Content:\s*', '', text, flags=_re.MULTILINE)

    # Remove markdown images
    text = _re.sub(r'!\[[^\]]*\]\([^)]*\)', '', text)
    # Convert markdown links to plain text
    text = _re.sub(r'\[([^\]]*)\]\([^)]*\)', r'\1', text)

    # Remove bullet-list nav items (lines starting with * or -)
    text = _re.sub(r'^\s*[\*\-]\s+.{0,200}$', '', text, flags=_re.MULTILINE)

    # Remove common metadata/nav lines
    patterns_to_remove = [
        r'^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(:\d{2})?\s*(来源[：:].*)?$',  # date + source
        r'^\d{4}\.\d{2}\.\d{2}\s+\d{2}:\d{2}$',  # date alt
        r'^\d{2}\s*月$',  # month only
        r'^\d{2,4}$',  # just year/number
        r'^\d+\s*(分钟|小时|天)前$',  # relative time
        r'^\d+分钟前$',
        r'^\u00b7来自.*$',  # ·来自北京
        r'^\u00b7\d+阅读$',  # ·1823阅读
        r'^全文\d+字$',
        r'^\d{2}:\d{2}\s*/\s*\d{2}:\d{2}$',  # 00:00 / 02:58 audio progress
        r'^分享至$',
        r'^打开微信.*$',
        r'^我要入驻$',
        r'^城市合作$',
        r'^查看更多.*$',
        r'^(创业者服务|投资者服务|创投家CLUB|资讯.*PRO.*|媒体品牌|企业服务|政府服务)$',
        r'^\s*(账号设置|我的关注|我的收藏|申请的报道|退出登录)$',
        r'^\s*(登录|注册|搜索|首页|快讯|资讯|推荐|财经|最新|城市|自助报道|公众号.*)$',
        r'^\s*(AI测评网|寻求报道|36氪Pro|创投氪堂|企业入驻|核心服务|创投发布|投资人认证)$',
    ]
    for pat in patterns_to_remove:
        text = _re.sub(pat, '', text, flags=_re.MULTILINE)

    # Process line by line
    lines = text.split('\n')
    cleaned_lines = []
    in_content = False
    for line in lines:
        s = line.strip()
        if not s:
            if in_content:
                cleaned_lines.append('')
            continue
        # Lines with too many links = nav bar
        if len(_re.findall(r'\[.*?\]', line)) > 3:
            continue
        # Many short words separated by spaces = nav
        words = s.split()
        if len(words) > 5 and all(len(w) <= 8 for w in words):
            continue
        # Break on "related/recommended" sections
        if any(k in s for k in ['关于36氪', '本站由', '网络谣言', '违法和不良', '相关推荐',
                                '24小时热榜', '热门推荐', '合作伙伴', '版权声明',
                                '未经授权', '严禁转载', '本文系', '关注我们']):
            break
        # Next article separator
        if s.startswith('下一篇') or s.startswith('### 下一篇') or s.startswith('## 下一篇'):
            break
        # Real content detection
        if len(s) > 15:
            in_content = True
        if in_content or s.startswith('#'):
            cleaned_lines.append(s)

    text = '\n'.join(cleaned_lines)

    # Remove duplicate consecutive lines (often title repeated)
    lines2 = text.split('\n')
    dedup = []
    prev = None
    for l in lines2:
        lt = l.lstrip('# ').strip()
        if lt and lt == prev:
            continue
        dedup.append(l)
        if lt:
            prev = lt
    text = '\n'.join(dedup)

    # Collapse blank lines
    text = _re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()


def _extract_image(content: str) -> str | None:
    """Extract the first meaningful image URL from article content."""
    if not content:
        return None
    # Find all markdown image URLs
    imgs = _re.findall(r'!\[.*?\]\((https?://[^)]+)\)', content)
    # Also find HTML img src
    # HTML img extraction removed - markdown images sufficient
    # Filter out logos, icons, avatars, tiny images, tracking pixels
    skip_patterns = ['logo', 'icon', 'avatar', 'badge', 'emoji', 'favicon',
                     'static/aly', 'pixel', '1x1', 'spacer', 'blank',
                     'weixin/huxiu_app', 'weixin/ng.', 'weixin/group/',
                     'weixin/sanyishidai', 'weixin/miaotou', 'weixin/hri']
    for img in imgs:
        low = img.lower()
        # Must be an image file
        if not any(ext in low for ext in ['.jpg', '.jpeg', '.png', '.webp', '.gif']):
            continue
        # Skip known non-content images
        if any(p in low for p in skip_patterns):
            continue
        # Skip very small images (common tracking pixel patterns)
        if 'w=1' in low and 'w=10' not in low:
            continue
        return img
    return None


def _maybe_fetch_fulltext(raw, db_session=None) -> str | None:
    """If content is too short, fetch fulltext (fast: trafilatura only, 5s timeout).
    Writes back to DB on success so next access is instant.
    """
    import requests as _requests
    cleaned = _clean_content(raw.content)
    if cleaned and len(cleaned) > 200:
        return cleaned
    # Content too short - try fast fetch (trafilatura only, 5s timeout)
    if not raw.url or not raw.url.startswith('http'):
        return cleaned
    try:
        resp = _requests.get(raw.url, timeout=5, headers={
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
        })
        resp.raise_for_status()
        text = trafilatura.extract(resp.text, include_comments=False, include_tables=False, favor_precision=True)
        if text and len(text) > 200:
            # Cache back to DB so next access is instant
            try:
                from sqlalchemy import create_engine, update
                from mine.config import settings as _s
                from mine.models import RawArticle as _RA
                eng = create_engine(_s.database_url_sync)
                with eng.begin() as conn:
                    conn.execute(update(_RA).where(_RA.id == raw.id).values(content=text))
                eng.dispose()
            except Exception:
                pass
            return text
    except Exception:
        pass
    return cleaned


router = APIRouter()


@router.get("/articles")
async def list_articles(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    category: Optional[str] = None,
    tags: Optional[str] = None,
    source_id: Optional[str] = None,
    region: Optional[str] = None,
    min_importance: Optional[float] = None,
    since: Optional[str] = None,
    until: Optional[str] = None,
    date_field: str = Query("collected_at", regex="^(collected_at|published_at)$"),
    db: AsyncSession = Depends(get_db),
):
    query = (
        select(TaggedArticle, RawArticle)
        .join(RawArticle, TaggedArticle.raw_article_id == RawArticle.id)
        .where(TaggedArticle.is_ai_related.is_(True))
        .order_by(RawArticle.published_at.desc().nulls_last(), TaggedArticle.importance_score.desc())
    )

    if category:
        query = query.where(TaggedArticle.category == category)
    if tags:
        tag_list = [t.strip() for t in tags.split(",")]
        query = query.where(TaggedArticle.tags.overlap(tag_list))
    if source_id:
        query = query.where(RawArticle.source_id == source_id)
    if min_importance is not None:
        query = query.where(TaggedArticle.importance_score >= min_importance)
    date_col = RawArticle.published_at if date_field == "published_at" else RawArticle.collected_at
    if since:
        try:
            since_dt = datetime.fromisoformat(since)
        except ValueError:
            since_dt = datetime.strptime(since, "%Y-%m-%d")
        query = query.where(date_col >= since_dt)
    if until:
        try:
            until_dt = datetime.fromisoformat(until)
        except ValueError:
            until_dt = datetime.strptime(until, "%Y-%m-%d")
        query = query.where(date_col < until_dt)

    offset = (page - 1) * limit
    query = query.offset(offset).limit(limit)

    result = await db.execute(query)
    rows = result.all()

    return {
        "page": page,
        "limit": limit,
        "items": [
            {
                "id": str(tagged.id),
                "title": tagged.title_zh or raw.title,
                "url": raw.url,
                "source_id": raw.source_id,
                "author": raw.author,
                "published_at": raw.published_at.isoformat() if raw.published_at else None,
                "category": tagged.category,
                "tags": tagged.tags,
                "importance_score": tagged.importance_score,
                "content_signal": tagged.content_signal,
                "image_url": _extract_image(raw.content),
            }
            for tagged, raw in rows
        ],
    }


@router.get("/articles/{article_id}")
async def get_article(article_id: UUID, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(TaggedArticle, RawArticle)
        .join(RawArticle, TaggedArticle.raw_article_id == RawArticle.id)
        .where(TaggedArticle.id == article_id)
    )
    row = result.first()
    if not row:
        raise HTTPException(status_code=404, detail="Article not found")

    tagged, raw = row
    return {
        "id": str(tagged.id),
        "title": tagged.title_zh or raw.title,
        "url": raw.url,
        "content": _maybe_fetch_fulltext(raw) or tagged.title_zh or raw.title or "",
        "source_id": raw.source_id,
        "author": raw.author,
        "published_at": raw.published_at.isoformat() if raw.published_at else None,
        "language": raw.language,
        "category": tagged.category,
        "tags": tagged.tags,
        "importance_score": tagged.importance_score,
        "content_signal": tagged.content_signal,
        "collected_at": raw.collected_at.isoformat() if raw.collected_at else None,
        "tagged_at": tagged.tagged_at.isoformat() if tagged.tagged_at else None,
    }


class BatchRequest(BaseModel):
    ids: list[UUID]


@router.post("/articles/batch")
async def batch_articles(req: BatchRequest, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(TaggedArticle, RawArticle)
        .join(RawArticle, TaggedArticle.raw_article_id == RawArticle.id)
        .where(TaggedArticle.id.in_(req.ids))
    )
    rows = result.all()
    return [
        {
            "id": str(tagged.id),
            "title": raw.title,
            "url": raw.url,
            "content": raw.content,
            "source_id": raw.source_id,
            "category": tagged.category,
            "tags": tagged.tags,
            "importance_score": tagged.importance_score,
            "content_signal": tagged.content_signal,
        }
        for tagged, raw in rows
    ]


@router.get("/hot")
async def hot_articles(
    limit: int = Query(20, ge=1, le=50),
    hours: int = Query(24, ge=1, le=168),
    db: AsyncSession = Depends(get_db),
):
    cutoff = func.now() - func.make_interval(0, 0, 0, 0, hours)
    result = await db.execute(
        select(TaggedArticle, RawArticle)
        .join(RawArticle, TaggedArticle.raw_article_id == RawArticle.id)
        .where(RawArticle.published_at >= cutoff)
        .where(TaggedArticle.is_ai_related.is_(True))
        .order_by(TaggedArticle.importance_score.desc())
        .limit(limit)
    )
    rows = result.all()
    return [
        {
            "id": str(tagged.id),
            "title": tagged.title_zh or raw.title,
            "url": raw.url,
            "source_id": raw.source_id,
            "category": tagged.category,
            "tags": tagged.tags,
            "importance_score": tagged.importance_score,
            "published_at": raw.published_at.isoformat() if raw.published_at else None,
            "image_url": _extract_image(raw.content),
        }
        for tagged, raw in rows
    ]


@router.get("/stats")
async def stats(db: AsyncSession = Depends(get_db)):
    from sqlalchemy import cast, Date
    total = await db.execute(
        select(func.count(TaggedArticle.id)).where(TaggedArticle.is_ai_related.is_(True))
    )
    # asyncpg session 默认 UTC，必须显式转 Shanghai 再取 date，否则会漏算 0-8 点采集的文章
    shanghai_today = cast(func.timezone("Asia/Shanghai", func.now()), Date)
    shanghai_date = cast(func.timezone("Asia/Shanghai", RawArticle.collected_at), Date)
    today_count = await db.execute(
        select(func.count(TaggedArticle.id))
        .join(RawArticle, TaggedArticle.raw_article_id == RawArticle.id)
        .where(
            shanghai_date == shanghai_today,
            TaggedArticle.is_ai_related.is_(True),
        )
    )
    category_dist = await db.execute(
        select(TaggedArticle.category, func.count(TaggedArticle.id))
        .where(TaggedArticle.is_ai_related.is_(True))
        .group_by(TaggedArticle.category)
        .order_by(func.count(TaggedArticle.id).desc())
    )
    return {
        "total": total.scalar() or 0,
        "today": today_count.scalar() or 0,
        "categories": {row[0]: row[1] for row in category_dist.all()},
    }


@router.get("/stats/daily")
async def daily_stats(
    days: int = Query(30, ge=1, le=90),
    db: AsyncSession = Depends(get_db),
):
    """Return article count per day for the last N days (by collected_at, Asia/Shanghai)."""
    from sqlalchemy import cast, Date
    # Shanghai 时区分桶，避免 UTC session 造成日期错位
    day_col = cast(func.timezone("Asia/Shanghai", RawArticle.collected_at), Date).label("day")
    result = await db.execute(
        select(
            day_col,
            func.count(RawArticle.id),
        )
        .join(TaggedArticle, TaggedArticle.raw_article_id == RawArticle.id)
        .where(RawArticle.collected_at >= func.now() - func.make_interval(0, 0, 0, days))
        .where(TaggedArticle.is_ai_related.is_(True))
        .group_by("day")
        .order_by("day")
    )
    rows = {str(row[0]): row[1] for row in result.all()}

    # Fill gaps
    from datetime import date, timedelta
    today = date.today()
    series = []
    for i in range(days - 1, -1, -1):
        d = today - timedelta(days=i)
        series.append({"date": str(d), "count": rows.get(str(d), 0)})
    return series
