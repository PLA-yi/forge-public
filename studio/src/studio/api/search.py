"""Hybrid search: SearXNG (open web) + Mine archive full-text (read-only).

Strict boundary: this module only SELECTs from mine-postgres. No writes, no
cross-service calls to mine-api, no modifications to mine data.
"""
import asyncio
import hashlib
import logging
import os
import re
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException
from openai import AsyncOpenAI
from pydantic import BaseModel
from sqlalchemy import bindparam, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from studio.api.deps import get_current_user_id
from studio.config import settings
from studio.services.mine_client import mine_client

logger = logging.getLogger(__name__)

router = APIRouter(tags=["search"], prefix="/search")

SEARXNG_URL = os.getenv("SEARXNG_URL", "http://searxng:8080")
MINE_READONLY_DB_URL = os.getenv(
    "MINE_READONLY_DB_URL",
    "postgresql+asyncpg://mine:mine@mine-postgres:5432/mine",
)

# Read-only engine to mine-postgres — separate pool, separate lifecycle.
mine_engine = create_async_engine(MINE_READONLY_DB_URL, pool_size=3, max_overflow=5)
mine_session = async_sessionmaker(mine_engine, class_=AsyncSession, expire_on_commit=False)


class ExpandRequest(BaseModel):
    article_ids: list[str] = []
    query: str | None = None
    categories: list[str] = ["general", "news"]  # SearXNG categories
    max_web: int = 10
    max_archive: int = 5


class ExpandResult(BaseModel):
    source: str  # "web" | "archive"
    id: str
    title: str
    url: str
    content: str
    source_id: str | None = None
    published_at: str | None = None
    engine: str | None = None  # SearXNG engine name for web results


class ExpandResponse(BaseModel):
    query: str
    total: int
    results: list[ExpandResult]


# --------------------------------------------------------------------------- #
# Query distillation
# --------------------------------------------------------------------------- #
async def _distill_query_from_articles(article_ids: list[str]) -> str:
    """Use light LLM to synthesize a search query from selected article titles."""
    if not article_ids:
        return ""
    titles: list[str] = []
    try:
        for aid in article_ids[:5]:
            art = await mine_client.get_article(aid)
            if art and art.get("title"):
                titles.append(art["title"])
    except Exception as e:
        logger.warning("fetch articles for query distill failed: %s", e)

    if not titles:
        return ""

    if not settings.openai_api_key:
        return " ".join(titles[:3])[:200]

    prompt = (
        "以下是用户在画布上选中的文章标题，请提取 1 个最能代表核心主题的中文搜索查询（10 字以内），"
        "只输出查询词本身，不要解释：\n\n" + "\n".join(f"- {t}" for t in titles)
    )
    try:
        client = AsyncOpenAI(api_key=settings.openai_api_key, base_url=settings.openai_base_url)
        resp = await client.chat.completions.create(
            model=settings.llm_model_light,
            messages=[{"role": "user", "content": prompt}],
            max_tokens=50,
            temperature=0.2,
            timeout=10,
        )
        q = (resp.choices[0].message.content or "").strip().strip('"').strip("'")
        q = re.sub(r"^(查询[:：]?|搜索[:：]?)", "", q).strip()
        return q[:200] or " ".join(titles[:2])[:200]
    except Exception as e:
        logger.warning("LLM distill failed, fallback to titles: %s", e)
        return " ".join(titles[:2])[:200]


# --------------------------------------------------------------------------- #
# SearXNG
# --------------------------------------------------------------------------- #
async def _search_web(query: str, categories: list[str], limit: int) -> list[dict[str, Any]]:
    params = {
        "q": query,
        "format": "json",
        "categories": ",".join(categories) if categories else "general",
        "safesearch": 0,
        "language": "auto",
    }
    try:
        async with httpx.AsyncClient(timeout=12) as hc:
            r = await hc.get(f"{SEARXNG_URL}/search", params=params)
            r.raise_for_status()
            data = r.json()
    except Exception as e:
        logger.error("searxng query failed: %s", e)
        return []

    out: list[dict[str, Any]] = []
    for item in (data.get("results") or [])[:limit]:
        url = item.get("url") or ""
        title = item.get("title") or ""
        content = item.get("content") or ""
        if not url or not title:
            continue
        out.append(
            {
                "source": "web",
                "id": "web-" + hashlib.md5(url.encode()).hexdigest()[:16],
                "title": title,
                "url": url,
                "content": content,
                "source_id": None,
                "published_at": item.get("publishedDate"),
                "engine": item.get("engine") or (item.get("engines") or [None])[0],
            }
        )
    return out


# --------------------------------------------------------------------------- #
# Mine archive full-text (read-only SELECT)
# --------------------------------------------------------------------------- #
async def _search_archive(query: str, limit: int, exclude_ids: list[str]) -> list[dict[str, Any]]:
    if not query:
        return []
    q_clean = query.strip()
    if not q_clean:
        return []

    # Simple ILIKE match on title + content. Works for both CJK and ASCII.
    # Ranks by: title match > tagged title_zh match > content match.
    excl = exclude_ids if exclude_ids else ["00000000-0000-0000-0000-000000000000"]
    sql = text(
        """
        SELECT r.id::text AS id,
               COALESCE(t.title_zh, r.title) AS title,
               r.url,
               r.content,
               r.source_id,
               r.published_at::text AS published_at
        FROM raw_articles r
        LEFT JOIN tagged_articles t ON t.raw_article_id = r.id
        WHERE (r.title ILIKE :pat OR r.content ILIKE :pat OR t.title_zh ILIKE :pat)
          AND r.id::text NOT IN :excl
        ORDER BY
          CASE WHEN r.title ILIKE :pat THEN 0 WHEN t.title_zh ILIKE :pat THEN 1 ELSE 2 END,
          r.published_at DESC NULLS LAST
        LIMIT :lim
        """
    ).bindparams(bindparam("excl", expanding=True))
    try:
        async with mine_session() as s:
            result = await s.execute(sql, {"pat": f"%{q_clean}%", "lim": limit, "excl": excl})
            rows = result.mappings().all()
    except Exception as e:
        logger.error("archive search failed: %s", e)
        return []

    out: list[dict[str, Any]] = []
    for row in rows:
        content = (row["content"] or "")[:2000]
        out.append(
            {
                "source": "archive",
                "id": str(row["id"]),
                "title": row["title"] or "",
                "url": row["url"] or "",
                "content": content,
                "source_id": row["source_id"],
                "published_at": row["published_at"],
                "engine": None,
            }
        )
    return out


# --------------------------------------------------------------------------- #
# Endpoint
# --------------------------------------------------------------------------- #
@router.post("/expand", response_model=ExpandResponse)
async def expand_search(
    req: ExpandRequest,
    _user_id: int = Depends(get_current_user_id),
) -> ExpandResponse:
    # 1. Resolve query: explicit > LLM distill > fail
    query = (req.query or "").strip()
    if not query and req.article_ids:
        query = await _distill_query_from_articles(req.article_ids)
    if not query:
        raise HTTPException(status_code=400, detail="query 或 article_ids 必须至少提供一个")

    # 2. Parallel: archive + web
    archive_task = _search_archive(query, req.max_archive, req.article_ids)
    web_task = _search_web(query, req.categories, req.max_web)
    archive_results, web_results = await asyncio.gather(archive_task, web_task)

    # 3. Dedup by url
    seen_urls: set[str] = set()
    merged: list[dict[str, Any]] = []
    # archive first — "existing" signals familiarity
    for r in archive_results:
        u = r["url"]
        if u and u not in seen_urls:
            seen_urls.add(u)
            merged.append(r)
    for r in web_results:
        u = r["url"]
        if u and u not in seen_urls:
            seen_urls.add(u)
            merged.append(r)

    return ExpandResponse(
        query=query,
        total=len(merged),
        results=[ExpandResult(**r) for r in merged],
    )
