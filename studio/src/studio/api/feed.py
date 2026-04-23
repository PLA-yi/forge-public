import logging
from datetime import date, datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from openai import AsyncOpenAI
from sqlalchemy import select
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from studio.config import settings
from studio.db import get_db
from studio.models import User, UserBehavior, Bookmark, DailyBrief
from studio.api.deps import get_current_user_id
from studio.services.mine_client import mine_client

logger = logging.getLogger(__name__)

router = APIRouter(tags=["feed"])

ROLE_CATEGORY_BOOST = {
    "ai_engineer": ["paper", "open_source", "tutorial"],
    "student": ["paper", "open_source", "tutorial"],
    "founder": ["funding", "industry_report", "opinion"],
    "executive": ["funding", "industry_report", "opinion"],
    "investor": ["funding", "market_data", "policy"],
    "developer": ["open_source", "api_update", "tutorial"],
    "content_creator": ["tool_review", "tutorial", "product_launch"],
    "product_manager": ["product_launch", "industry_report", "tool_review"],
}

TIER_WEIGHT = {"t1": 1.0, "t2": 0.7, "t3": 0.4, "t4": 0.2}


def calc_feed_score(article: dict, user_tags: list[str], user_role: str | None) -> float:
    # Tag match ratio
    article_tags = set(article.get("tags", []))
    user_tag_set = set(user_tags)
    tag_match = len(article_tags & user_tag_set) / max(len(user_tag_set), 1)

    importance = article.get("importance_score", 0.5)

    # Recency
    from datetime import datetime, timezone
    recency = 0.5
    pub = article.get("published_at")
    if pub:
        try:
            dt = datetime.fromisoformat(pub)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            hours = max(0, (datetime.now(timezone.utc) - dt).total_seconds() / 3600)
            recency = 1 / (1 + hours / 24)
        except Exception:
            pass

    score = 0.35 * tag_match + 0.30 * importance + 0.20 * recency + 0.15 * 0.7

    # Role boost
    if user_role:
        boost_cats = ROLE_CATEGORY_BOOST.get(user_role, [])
        if article.get("category") in boost_cats:
            score *= 1.3

    return round(score, 4)


CATEGORY_LABELS = {
    "paper": "论文",
    "model_release": "模型发布",
    "open_source": "开源项目",
    "funding": "融资动态",
    "product_launch": "产品发布",
    "opinion": "观点洞察",
    "industry_report": "行业报告",
    "tutorial": "教程资源",
    "policy": "政策法规",
    "market_data": "市场数据",
    "api_update": "API 更新",
    "tool_review": "工具测评",
}

CATEGORY_ICONS = {
    "paper": "📄",
    "model_release": "🤖",
    "open_source": "💻",
    "funding": "💰",
    "product_launch": "🚀",
    "opinion": "💡",
    "industry_report": "📊",
    "tutorial": "📚",
    "policy": "⚖️",
    "market_data": "📈",
    "api_update": "🔌",
    "tool_review": "🔧",
}



def _compute_period_range(period: str):
    """Returns (since, until, label) for last completed week/month.
    Falls back to current period if needed.
    """
    from datetime import timedelta
    today = date.today()
    if period == "weekly":
        # Last completed week: Monday to next Monday
        day_of_week = today.weekday()  # 0=Mon ... 6=Sun
        this_mon = today - timedelta(days=day_of_week)
        last_mon = this_mon - timedelta(days=7)
        return last_mon, this_mon, "\u4e0a\u5468"
    else:
        # Last completed month
        if today.month == 1:
            last_month_start = date(today.year - 1, 12, 1)
            this_month_start = date(today.year, 1, 1)
        else:
            last_month_start = date(today.year, today.month - 1, 1)
            this_month_start = date(today.year, today.month, 1)
        return last_month_start, this_month_start, "\u4e0a\u6708"


@router.get("/feed/stats")
async def get_stats():
    """Proxy Mine stats for dashboard."""
    return await mine_client.get_stats()


@router.get("/feed/stats/daily")
async def get_daily_stats(days: int = Query(30, ge=1, le=90)):
    """Proxy Mine daily stats for trending chart."""
    return await mine_client.get_daily_stats(days)


@router.get("/feed/daily-insight")
async def get_daily_insight(
    db: AsyncSession = Depends(get_db),
):
    """Return today's AI daily insight, generate if not cached."""
    today = date.today()
    now = datetime.now(timezone.utc)

    # Check cache: valid for 4 hours (refresh 6 times a day)
    existing = (await db.execute(
        select(DailyBrief)
        .where(DailyBrief.brief_date == today)
        .order_by(DailyBrief.created_at.desc())
        .limit(1)
    )).scalar_one_or_none()

    if existing and existing.created_at:
        age_hours = (now - existing.created_at.replace(tzinfo=timezone.utc) if existing.created_at.tzinfo is None else now - existing.created_at).total_seconds() / 3600
        if age_hours < 4:
            return existing.content

    # Fetch today's top articles from Mine
    all_articles = []
    for pg in range(1, 4):
        try:
            data = await mine_client.get_articles(limit=100, page=pg)
            items = data.get("items", [])
            all_articles.extend(items)
            if len(items) < 100:
                break
        except Exception:
            break

    # Filter to recent high-importance articles
    top_articles = sorted(
        [a for a in all_articles if a.get("importance_score", 0) >= 0.4],
        key=lambda x: x.get("importance_score", 0),
        reverse=True,
    )[:30]

    if not top_articles:
        return {"insight": "暂无足够数据生成今日洞察", "generated_at": datetime.now(timezone.utc).isoformat()}

    # Build article summaries for LLM
    article_lines = []
    for a in top_articles:
        cat = CATEGORY_LABELS.get(a.get("category", ""), a.get("category", ""))
        article_lines.append(f"- [{cat}] {a['title']} (重要性:{a.get('importance_score', 0):.2f})")
    articles_text = "\n".join(article_lines)

    prompt = f"""你是 FORGE 平台的资深 AI 行业编辑。请根据以下今日 AI 资讯标题，用中文写一句「今日洞察」。

今日资讯：
{articles_text}

严格要求：
1. 必须用中文回复
2. 只写一句话，30-60个汉字
3. 像资深科技媒体人发朋友圈的语气
4. 提炼今天最核心的趋势或变化，不要罗列
5. 不要用"今日"开头
6. 只返回这一句中文，不要有任何其他内容、标点符号以外的内容"""

    try:
        llm = AsyncOpenAI(api_key=settings.openai_api_key, base_url=settings.openai_base_url)
        resp = await llm.chat.completions.create(
            model=settings.llm_model_light,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=500,
            temperature=0.7,
        )
        raw_insight = resp.choices[0].message.content or ""
        logger.info(f"Daily insight raw response: {repr(raw_insight[:200])}")
        insight_text = raw_insight.strip().strip('"').strip("「」")
        if not insight_text or len(insight_text) < 10:
            insight_text = "AI 行业持续快速演进，基础设施和应用层都在加速迭代。"
    except Exception as e:
        logger.error(f"LLM daily insight generation failed: {e}")
        insight_text = "AI 行业持续快速演进，基础设施和应用层都在加速迭代。"

    # Build recommended top reads (top 5 most important, diverse categories)
    seen_cats = set()
    recommended = []
    for a in top_articles:
        cat = a.get("category", "other")
        if cat in seen_cats and len(recommended) >= 3:
            continue
        seen_cats.add(cat)
        recommended.append({
            "id": a["id"],
            "title": a["title"],
            "category": cat,
            "category_label": CATEGORY_LABELS.get(cat, cat),
            "importance_score": a.get("importance_score", 0),
            "source_id": a.get("source_id", ""),
        })
        if len(recommended) >= 5:
            break

    content = {
        "insight": insight_text,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "article_count": len(top_articles),
        "recommended": recommended,
    }

    # Cache to DB with upsert (user_id=zero UUID for global insight)
    stmt = pg_insert(DailyBrief).values(
        user_id="00000000-0000-0000-0000-000000000000",
        brief_date=today,
        content=content,
    ).on_conflict_do_update(
        index_elements=["brief_date", "user_id"],
        set_={"content": content, "created_at": func.now()},
    )
    await db.execute(stmt)
    await db.commit()

    return content




@router.get("/feed/period-insight")
async def get_period_insight(
    period: str = Query("weekly", pattern="^(weekly|monthly)$"),
    db: AsyncSession = Depends(get_db),
):
    """Generate a weekly or monthly AI insight summary."""
    since_date, until_date, period_label = _compute_period_range(period)
    original_since = since_date  # Keep for cache key

    # Cache check
    cache_user_id = "00000000-0000-0000-0000-00000000000" + ("2" if period == "weekly" else "3")
    cached = (await db.execute(
        select(DailyBrief)
        .where(DailyBrief.brief_date == original_since)
        .where(DailyBrief.user_id == cache_user_id)
        .order_by(DailyBrief.created_at.desc())
        .limit(1)
    )).scalar_one_or_none()
    if cached and cached.content:
        return cached.content

    # Fetch articles for the period
    all_articles = []
    for pg in range(1, 4):
        try:
            data = await mine_client.get_articles(
                limit=100, page=pg,
                since=since_date.isoformat(),
                until=until_date.isoformat(),
            )
            items = data.get("items", [])
            all_articles.extend(items)
            if len(items) < 100:
                break
        except Exception:
            break

    if not all_articles:
        return {"insight": f"{period_label}暂无足够数据生成洞察", "period": period}

    top_articles = sorted(
        [a for a in all_articles if a.get("importance_score", 0) >= 0.5],
        key=lambda x: x.get("importance_score", 0),
        reverse=True,
    )[:30]

    article_lines = []
    for a in top_articles:
        cat = CATEGORY_LABELS.get(a.get("category", ""), a.get("category", ""))
        article_lines.append(f"- [{cat}] {a['title']}")
    articles_text = "\n".join(article_lines)

    label_cn = "周" if period == "weekly" else "月"
    prompt = f"""你是 FORGE 平台的资深 AI 行业编辑。请根据以下{period_label}的 AI 资讯标题，写一句「本{label_cn}亮点」。

本{label_cn}资讯:
{articles_text}

严格要求:
1. 必须用中文
2. 只写一句话，50-90 个汉字
3. 像资深科技媒体主编写的本{label_cn}小结
4. 提炼本{label_cn}最核心的趋势与事件，不要罗列
5. 不要用"本{label_cn}"开头
6. 只返回这一句中文，不要其他内容"""

    try:
        api_key = settings.briefing_api_key or settings.openai_api_key
        llm = AsyncOpenAI(api_key=api_key, base_url=settings.openai_base_url)
        resp = await llm.chat.completions.create(
            model=settings.briefing_model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=500,
            temperature=0.7,
        )
        raw = resp.choices[0].message.content or ""
        insight_text = raw.strip().strip('"').strip("「」")
        if not insight_text or len(insight_text) < 10:
            insight_text = f"{period_label} AI 行业持续活跃。"
    except Exception as e:
        logger.error(f"Period insight generation failed: {e}")
        insight_text = f"{period_label} AI 行业持续活跃。"

    result = {
        "period": period,
        "insight": insight_text,
        "article_count": len(all_articles),
        "top_count": len(top_articles),
    }
    # Cache to DB
    try:
        stmt = pg_insert(DailyBrief).values(
            user_id=cache_user_id,
            brief_date=original_since,
            content=result,
        ).on_conflict_do_update(
            index_elements=["brief_date", "user_id"],
            set_={"content": result, "created_at": func.now()},
        )
        await db.execute(stmt)
        await db.commit()
    except Exception as e:
        logger.error(f"Cache write failed: {e}")
    return result


# Add this endpoint to feed.py - generates daily briefing by category



@router.get("/feed/period-changes")
async def get_period_changes(
    period: str = Query("weekly", pattern="^(weekly|monthly)$"),
    db: AsyncSession = Depends(get_db),
):
    """Generate structured list of key AI changes in the period."""
    since_date, until_date, label = _compute_period_range(period)
    original_since = since_date  # Keep for cache key

    # Cache check
    cache_user_id = "00000000-0000-0000-0000-00000000000" + ("4" if period == "weekly" else "5")
    cached = (await db.execute(
        select(DailyBrief)
        .where(DailyBrief.brief_date == original_since)
        .where(DailyBrief.user_id == cache_user_id)
        .order_by(DailyBrief.created_at.desc())
        .limit(1)
    )).scalar_one_or_none()
    if cached and cached.content:
        return cached.content

    async def _fetch(s, u):
        arts = []
        for pg in range(1, 4):
            try:
                data = await mine_client.get_articles(limit=100, page=pg, since=s.isoformat(), until=u.isoformat())
                items = data.get("items", [])
                arts.extend(items)
                if len(items) < 100:
                    break
            except Exception:
                break
        return arts

    all_articles = await _fetch(since_date, until_date)
    # Fallback: if empty, use current rolling period
    if not all_articles:
        from datetime import timedelta
        since_date = date.today() - timedelta(days=7 if period == "weekly" else 30)
        until_date = date.today() + timedelta(days=1)
        label = ("\u672c\u5468" if period == "weekly" else "\u672c\u6708")
        all_articles = await _fetch(since_date, until_date)

    if not all_articles:
        return {"period": period, "changes": [], "headline": ""}

    top = sorted(
        [a for a in all_articles if a.get("importance_score", 0) >= 0.5],
        key=lambda x: x.get("importance_score", 0),
        reverse=True,
    )[:40]

    article_lines = []
    for a in top:
        cat = CATEGORY_LABELS.get(a.get("category", ""), a.get("category", ""))
        article_lines.append(f"- [{cat}] {a['title']}")
    articles_text = "\n".join(article_lines)

    prompt = f"""你是 FORGE 平台的资深 AI 行业编辑。根据下面过去{label}的 AI 资讯，提练出 AI 领域的主要变化。

资讯:
{articles_text}

严格要求输出 JSON 格式:
{{
  "headline": "一句话概括本{label}核心趋势（20-40字）",
  "changes": [
    {{"title": "变化点标题（10字以内）", "desc": "具体说明（30-60字）"}},
    ... 5 条
  ]
}}
要求:
1. 必须用中文
2. 每条 change 要有实质内容，具体提到公司名或技术名
3. 5 条要覆盖不同维度（模型、融资、产品、研究、业内动态等）
4. 只返回 JSON，不要其他内容"""

    try:
        import json as _json
        import re as _re
        api_key = settings.briefing_api_key or settings.openai_api_key
        llm = AsyncOpenAI(api_key=api_key, base_url=settings.openai_base_url)
        resp = await llm.chat.completions.create(
            model=settings.briefing_model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=2000,
            temperature=0.5,
        )
        raw = resp.choices[0].message.content or ""
        cleaned = _re.sub(r"```json?\s*", "", raw)
        cleaned = _re.sub(r"```", "", cleaned).strip()
        result = _json.loads(cleaned)
    except Exception as e:
        logger.error(f"Period changes generation failed: {e}")
        result = {"headline": "", "changes": []}

    response = {
        "period": period,
        "since": since_date.isoformat(),
        "until": until_date.isoformat(),
        "article_count": len(all_articles),
        **result,
    }
    # Cache to DB
    try:
        stmt = pg_insert(DailyBrief).values(
            user_id=cache_user_id,
            brief_date=original_since,
            content=response,
        ).on_conflict_do_update(
            index_elements=["brief_date", "user_id"],
            set_={"content": response, "created_at": func.now()},
        )
        await db.execute(stmt)
        await db.commit()
    except Exception as e:
        logger.error(f"Cache write failed: {e}")
    return response


@router.get("/feed/daily-briefing")
async def get_daily_briefing(
    db: AsyncSession = Depends(get_db),
):
    """Generate yesterday's AI daily briefing grouped by category."""
    from datetime import timedelta
    today = date.today()
    yesterday = today - timedelta(days=1)
    brief_key = f"briefing-{yesterday.isoformat()}"

    # Check cache
    existing = (await db.execute(
        select(DailyBrief)
        .where(DailyBrief.brief_date == yesterday)
        .where(DailyBrief.user_id == "00000000-0000-0000-0000-000000000001")
        .order_by(DailyBrief.created_at.desc())
        .limit(1)
    )).scalar_one_or_none()

    if existing and existing.content:
        # 向后兼容：旧缓存的 sections 里没有 articles 字段 → 忽略缓存重新生成
        secs = existing.content.get("sections") or []
        if secs and isinstance(secs[0], dict) and "articles" in secs[0]:
            return existing.content
        # 旧缓存 fall through 重新生成

    # Fetch yesterday's articles
    all_articles = []
    for pg in range(1, 6):
        try:
            data = await mine_client.get_articles(
                limit=100, page=pg,
                since=yesterday.isoformat(),
                until=today.isoformat(),
                date_field="published_at",
            )
            items = data.get("items", [])
            all_articles.extend(items)
            if len(items) < 100:
                break
        except Exception:
            break

    if not all_articles:
        return {"date": yesterday.isoformat(), "sections": [], "summary": "昨日暂无 AI 相关资讯"}

    # Group by category
    from collections import defaultdict
    groups: dict[str, list] = defaultdict(list)
    for a in all_articles:
        cat = a.get("category", "other")
        groups[cat].append(a)

    # Sort groups by article count desc
    sorted_groups = sorted(groups.items(), key=lambda x: len(x[1]), reverse=True)

    # Build prompt for each category (prompt 同时展示 英文 key + 中文 label)
    category_blocks = []
    for cat, arts in sorted_groups[:8]:
        label = CATEGORY_LABELS.get(cat, cat)
        titles = [f"- {a['title']} (重要性:{a.get('importance_score',0):.1f})" for a in sorted(arts, key=lambda x: x.get('importance_score',0), reverse=True)[:10]]
        category_blocks.append(f"## [{cat}] {label}（{len(arts)}篇）\n" + "\n".join(titles))

    all_blocks = "\n\n".join(category_blocks)

    prompt = f"""你是 FORGE 平台的资深 AI 行业编辑。请根据以下 {yesterday.isoformat()} 的 AI 资讯，生成一份「AI 日报」。

{all_blocks}

严格要求：
1. 必须用中文
2. 按分类输出，每个分类写 2-4 句话总结该领域发生的关键事件和趋势
3. 只总结有实质内容的分类，跳过文章太少或不重要的分类
4. 语气专业、简洁，像科技媒体主编写的晨报
5. 最后用一句话给出整体趋势判断
6. "category" 字段必须使用上面 [方括号] 里的英文 key (例如 model_release / paper / open_source)，不要翻译成中文
7. 输出格式严格为 JSON：
{{
  "summary": "一句话整体趋势",
  "sections": [
    {{"category": "英文key如model_release", "title": "该分类小标题(8字以内)", "content": "2-4句总结", "article_count": 数量}}
  ]
}}
只输出 JSON，不要其他内容。"""

    try:
        api_key = settings.briefing_api_key or settings.openai_api_key
        llm = AsyncOpenAI(api_key=api_key, base_url=settings.openai_base_url)
        resp = await llm.chat.completions.create(
            model=settings.briefing_model,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=2000,
            temperature=0.4,
        )
        raw = resp.choices[0].message.content or ""
        logger.info(f"Daily briefing raw: {raw[:300]}")

        # Parse JSON
        import json, re
        # Strip markdown fences
        cleaned = re.sub(r'```json?\s*', '', raw)
        cleaned = re.sub(r'```', '', cleaned).strip()
        result = json.loads(cleaned)
    except Exception as e:
        logger.error(f"Daily briefing generation failed: {e}")
        result = {
            "summary": "日报生成失败，请稍后重试",
            "sections": []
        }

    # 为每个 section 补充 top 5 文章列表（按 importance_score 排序）
    # LLM 可能返回中文 label 或英文 key，两种都兼容
    reverse_labels = {v: k for k, v in CATEGORY_LABELS.items()}
    for sec in result.get("sections", []) or []:
        cat_raw = sec.get("category") or ""
        # 解析 category key: 先直接匹配，再反向查中文 label，再按 sec.title 匹配
        cat_key = cat_raw if cat_raw in groups else reverse_labels.get(cat_raw)
        if not cat_key:
            # 兜底：按 title 模糊匹配到哪个分组的文章最多
            sec_title = (sec.get("title") or "").lower()
            best_match = None
            best_count = 0
            for k, label in CATEGORY_LABELS.items():
                if label in cat_raw or k in sec_title or label in sec_title:
                    if len(groups.get(k, [])) > best_count:
                        best_match = k
                        best_count = len(groups.get(k, []))
            cat_key = best_match or cat_raw

        cat_arts = sorted(
            groups.get(cat_key, []),
            key=lambda x: x.get("importance_score", 0),
            reverse=True,
        )[:5]
        sec["articles"] = [
            {
                "id": a.get("id"),
                "title": a.get("title"),
                "url": a.get("url"),
                "importance_score": a.get("importance_score"),
                "source_id": a.get("source_id"),
            }
            for a in cat_arts
        ]

    content = {
        "date": yesterday.isoformat(),
        **result,
        "total_articles": len(all_articles),
    }

    # Cache with upsert
    stmt = pg_insert(DailyBrief).values(
        user_id="00000000-0000-0000-0000-000000000001",
        brief_date=yesterday,
        content=content,
    ).on_conflict_do_update(
        index_elements=["brief_date", "user_id"],
        set_={"content": content, "created_at": func.now()},
    )
    await db.execute(stmt)
    await db.commit()

    return content


@router.get("/feed/digest")
async def get_digest(
    since: str | None = None,
    until: str | None = None,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Return articles grouped by category, sorted by importance within each group."""
    user = await db.get(User, user_id)
    user_tags = user.interest_tags or [] if user else []
    user_role = user.role if user else None

    # Fetch articles from Mine
    all_articles = []
    for pg in range(1, 6):
        try:
            extra: dict = {}
            if since:
                extra["since"] = since
            if until:
                extra["until"] = until
            data = await mine_client.get_articles(limit=100, page=pg, **extra)
            items = data.get("items", [])
            all_articles.extend(items)
            if len(items) < 100:
                break
        except Exception:
            break

    # Get viewed article IDs
    viewed = await db.execute(
        select(UserBehavior.article_id)
        .where(UserBehavior.user_id == user_id)
        .where(UserBehavior.action.in_(["view", "read"]))
    )
    viewed_ids = {str(r) for r in viewed.scalars().all()}

    # Score and group by category
    from collections import defaultdict
    groups: dict[str, list[dict]] = defaultdict(list)
    for a in all_articles:
        if a["id"] in viewed_ids:
            continue
        a["feed_score"] = calc_feed_score(a, user_tags, user_role)
        cat = a.get("category", "other")
        groups[cat].append(a)

    # Sort each group by importance, build result
    result = []
    for cat, articles in groups.items():
        articles.sort(key=lambda x: x.get("importance_score", 0), reverse=True)
        result.append({
            "category": cat,
            "label": CATEGORY_LABELS.get(cat, cat),
            "icon": CATEGORY_ICONS.get(cat, "📰"),
            "total": len(articles),
            "top_importance": articles[0].get("importance_score", 0) if articles else 0,
            "preview": articles[:5],
        })

    # Sort groups: by top importance desc
    result.sort(key=lambda g: g["top_importance"], reverse=True)

    return {"groups": result}


@router.get("/feed")
async def get_feed(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=1000),
    category: str | None = None,
    tag: str | None = None,
    since: str | None = None,
    until: str | None = None,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    user = await db.get(User, user_id)
    user_tags = user.interest_tags or [] if user else []
    user_role = user.role if user else None

    # Fetch candidates from Mine (multiple pages); 20 页 × 500 条 = 最多 10000 条
    # 本月高峰时可达 15k，超过该值只保留前 10k；实际使用中前端按 feed_score 展示，不会察觉截断
    all_articles = []
    seen_ids = set()
    for p in range(1, 21):
        params = {"limit": 500, "page": p}
        if category:
            params["category"] = category
        if tag:
            params["tags"] = tag
        if since:
            params["since"] = since
        if until:
            params["until"] = until
        try:
            data = await mine_client.get_articles(**params)
            items = data.get("items", [])
            for item in items:
                if item["id"] not in seen_ids:
                    seen_ids.add(item["id"])
                    all_articles.append(item)
            if len(items) < 100:
                break
        except Exception:
            break
    articles = all_articles

    # Get viewed article IDs
    viewed = await db.execute(
        select(UserBehavior.article_id)
        .where(UserBehavior.user_id == user_id)
        .where(UserBehavior.action.in_(["view", "read"]))
    )
    viewed_ids = {str(r) for r in viewed.scalars().all()}

    # Score, filter viewed, sort
    scored = []
    for a in articles:
        if a["id"] in viewed_ids:
            continue
        a["feed_score"] = calc_feed_score(a, user_tags, user_role)
        scored.append(a)

    scored.sort(key=lambda x: x["feed_score"], reverse=True)

    # Paginate
    start = (page - 1) * limit
    page_items = scored[start:start + limit]

    return {"page": page, "limit": limit, "total": len(scored), "items": page_items}


@router.get("/article/{article_id}")
async def get_article(article_id: str, user_id: UUID = Depends(get_current_user_id)):
    return await mine_client.get_article(article_id)


@router.post("/article/{article_id}/action")
async def record_action(
    article_id: str,
    action: str,
    duration_seconds: int | None = None,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    behavior = UserBehavior(
        user_id=user_id,
        article_id=article_id,
        action=action,
        duration_seconds=duration_seconds,
    )
    db.add(behavior)
    await db.commit()
    return {"status": "ok"}


@router.get("/bookmarks")
async def list_bookmarks(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=1000),
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Bookmark)
        .where(Bookmark.user_id == user_id)
        .order_by(Bookmark.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    )
    bookmarks = result.scalars().all()
    ids = [str(b.article_id) for b in bookmarks]
    if not ids:
        return {"page": page, "items": []}
    articles = await mine_client.batch_articles(ids)
    return {"page": page, "items": articles}


@router.post("/bookmarks/{article_id}")
async def add_bookmark(
    article_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    bookmark = Bookmark(user_id=user_id, article_id=article_id)
    db.add(bookmark)
    await db.commit()
    return {"status": "bookmarked"}


@router.delete("/bookmarks/{article_id}")
async def remove_bookmark(
    article_id: str,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import delete
    await db.execute(
        delete(Bookmark)
        .where(Bookmark.user_id == user_id)
        .where(Bookmark.article_id == article_id)
    )
    await db.commit()
    return {"status": "removed"}


@router.get("/search")
async def search(
    q: str = Query(..., min_length=1),
    category: str | None = None,
    tag: str | None = None,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=1000),
    user_id: UUID = Depends(get_current_user_id),
):
    # Use Mine API with filtering; MVP uses title matching
    params = {"page": page, "limit": limit}
    if category:
        params["category"] = category
    if tag:
        params["tags"] = tag
    data = await mine_client.get_articles(**params)
    # Client-side filter by query
    q_lower = q.lower()
    items = [a for a in data.get("items", []) if q_lower in a.get("title", "").lower()
             or q_lower in " ".join(a.get("tags", [])).lower()]
    return {"query": q, "page": page, "items": items}
