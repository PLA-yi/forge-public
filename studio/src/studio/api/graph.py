"""Information relation graph API.

GET /graph?since=YYYY-MM-DD&limit=500&top_k=3&threshold=0.75&label_edges=false

Pipeline:
  1. 从 Mine 拿今日文章（复用 mine_client）
  2. OpenAI embedding 批量打向量（Redis 缓存 24h, key 含 EMBED_MODEL 避免脏数据）
  3. pairwise cosine (numpy 矩阵加速) → 每节点 top-K 且 sim ≥ threshold 的边
  4. union-find 聚类（连通分量 = cluster_id）
  5. 可选：对 top pair 调 LLM 打关系标签 + 对 top 簇生成 AI 摘要
  6. 三层缓存：embedding / relation / cluster_summary / graph 整图

P0 修复：
  - LLM 调用全部带 timeout
  - Embedding 失败不 500，降级空向量占位
  - cache_key 含 model version（换模型自动失效）

P1 修复：
  - cosine → numpy 矩阵（毫秒级）
  - Semaphore 上 config
  - RELATION_KINDS frozenset
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import time
from typing import Any

import numpy as np
import redis.asyncio as aioredis
from fastapi import APIRouter, HTTPException, Query
from openai import AsyncOpenAI

from studio.config import settings
from studio.services.mine_client import mine_client

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/graph", tags=["graph"])

_redis = aioredis.from_url(settings.redis_url, decode_responses=True)
_llm = AsyncOpenAI(
    api_key=settings.openai_api_key,
    base_url=settings.openai_base_url,
    timeout=30.0,  # P0-2: 客户端级默认超时 30s
)

EMBED_MODEL = settings.embedding_model or "text-embedding-3-small"
CHAT_MODEL = getattr(settings, "openai_model", None) or "gpt-4o-mini"

EMBED_CACHE_TTL = 60 * 60 * 24  # 24h
RELATION_CACHE_TTL = 60 * 60 * 24
GRAPH_CACHE_TTL = 60 * 30  # 30 分钟整图缓存

# P0-1: model 换了 cache 要失效 → 版本哈希加进所有 key
MODEL_VERSION = hashlib.sha1(f"{EMBED_MODEL}|{CHAT_MODEL}".encode()).hexdigest()[:8]

RELATION_KINDS = frozenset({"延续报道", "补充细节", "反驳观点", "不同角度", "同一事件"})

# P2-1: 并发上限统一
LLM_CONCURRENCY = getattr(settings, "llm_concurrency", 6)
LLM_EMBED_TIMEOUT = 30.0
LLM_CHAT_TIMEOUT = 25.0
MINE_FETCH_TIMEOUT = 12.0


# ---------- helpers ----------

def _text_for_embed(a: dict) -> str:
    parts = [a.get("title") or ""]
    if a.get("title_zh"):
        parts.append(a["title_zh"])
    if a.get("tags"):
        parts.append(" ".join(a["tags"][:6]))
    if a.get("category"):
        parts.append(str(a["category"]))
    return " | ".join(p for p in parts if p)[:800]


def _embed_cache_key(text: str) -> str:
    h = hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]
    return f"studio:embed:{MODEL_VERSION}:{h}"


async def _get_embeddings(articles: list[dict]) -> tuple[list[list[float]], int]:
    """返回 (embeddings, miss_count)。失败的文章用空向量占位，不 raise。"""
    texts = [_text_for_embed(a) for a in articles]
    keys = [_embed_cache_key(t) for t in texts]
    cached_raw = await _redis.mget(*keys) if keys else []

    embeds: list[list[float] | None] = []
    miss_idx: list[int] = []
    miss_texts: list[str] = []
    for i, raw in enumerate(cached_raw):
        if raw:
            try:
                embeds.append(json.loads(raw))
                continue
            except Exception:
                pass
        embeds.append(None)
        miss_idx.append(i)
        miss_texts.append(texts[i])

    if miss_texts:
        t0 = time.time()
        try:
            resp = await asyncio.wait_for(
                _llm.embeddings.create(
                    model=EMBED_MODEL, input=miss_texts, encoding_format="float",
                ),
                timeout=LLM_EMBED_TIMEOUT,
            )
            logger.info(f"[graph] embed {len(miss_texts)} items in {time.time() - t0:.2f}s")
            pipe = _redis.pipeline()
            for j, data in enumerate(resp.data):
                idx = miss_idx[j]
                vec = list(data.embedding)
                embeds[idx] = vec
                pipe.set(keys[idx], json.dumps(vec), ex=EMBED_CACHE_TTL)
            try:
                await pipe.execute()
            except Exception:
                pass
        except asyncio.TimeoutError:
            logger.warning(f"[graph] embedding timed out ({LLM_EMBED_TIMEOUT}s), {len(miss_texts)} items fall back to empty vectors")
        except Exception as e:
            # P0-3: 不 raise，用空向量继续，图至少能渲染节点
            logger.warning(f"[graph] embedding failed ({e}); {len(miss_texts)} items use empty vectors")

    return [e if e is not None else [] for e in embeds], len(miss_texts)


def _select_top_edges_numpy(
    embeddings: list[list[float]], top_k: int, threshold: float,
) -> list[tuple[int, int, float]]:
    """P1-1: numpy 矩阵计算 cosine，500 节点 <50ms。"""
    n = len(embeddings)
    if n < 2:
        return []
    valid_dim = next((len(e) for e in embeddings if e), 0)
    if valid_dim == 0:
        return []
    mat = np.zeros((n, valid_dim), dtype=np.float32)
    valid_mask = np.zeros(n, dtype=bool)
    for i, e in enumerate(embeddings):
        if e and len(e) == valid_dim:
            mat[i] = e
            valid_mask[i] = True
    # L2 normalize
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    norms[norms == 0] = 1.0
    mat = mat / norms
    sim = mat @ mat.T  # cosine matrix
    np.fill_diagonal(sim, -1.0)
    # 对无效行/列置 -1
    invalid = ~valid_mask
    sim[invalid, :] = -1.0
    sim[:, invalid] = -1.0

    pair_best: dict[tuple[int, int], float] = {}
    for i in range(n):
        if not valid_mask[i]:
            continue
        row = sim[i]
        # top_k 索引
        if top_k >= n:
            idx = np.argsort(-row)
        else:
            idx = np.argpartition(-row, top_k)[:top_k]
        for j in idx:
            s = float(row[j])
            if s < threshold:
                continue
            a, b = (i, int(j)) if i < j else (int(j), i)
            if a == b:
                continue
            if s > pair_best.get((a, b), 0.0):
                pair_best[(a, b)] = s
    return [(a, b, s) for (a, b), s in pair_best.items()]


def _union_find_cluster(n: int, edges: list[tuple[int, int, float]]) -> list[int]:
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(x: int, y: int) -> None:
        rx, ry = find(x), find(y)
        if rx != ry:
            parent[rx] = ry

    for i, j, _ in edges:
        union(i, j)

    rep_to_id: dict[int, int] = {}
    out: list[int] = []
    for x in range(n):
        r = find(x)
        if r not in rep_to_id:
            rep_to_id[r] = len(rep_to_id)
        out.append(rep_to_id[r])
    return out


# ---------- LLM cluster summary ----------

async def _summarize_cluster(cluster_id: int, titles: list[str], sem: asyncio.Semaphore) -> str:
    if not titles:
        return ""
    key_src = "|".join(sorted(titles)[:15])
    key_hash = hashlib.sha256(key_src.encode("utf-8")).hexdigest()[:16]
    cache_key = f"studio:cluster_summary:{MODEL_VERSION}:{key_hash}"
    cached = await _redis.get(cache_key)
    if cached is not None:
        return cached

    sample = "\n".join(f"- {t[:80]}" for t in titles[:12])
    prompt = (
        "以下是 AI/科技领域资讯的一组标题，它们属于同一主题簇。\n"
        "请用一句话总结这组内容的共同主题（限 15 字以内，中文），不要加引号、不要标点结尾。\n"
        "只返回主题文字本身，不要任何前缀/解释。\n\n"
        f"{sample}\n"
    )

    async with sem:
        try:
            resp = await asyncio.wait_for(
                _llm.chat.completions.create(
                    model=CHAT_MODEL,
                    messages=[{"role": "user", "content": prompt}],
                    temperature=0.3,
                    max_tokens=40,
                ),
                timeout=LLM_CHAT_TIMEOUT,
            )
            summary = (resp.choices[0].message.content or "").strip().strip('"').strip("'")
            if len(summary) > 40:
                summary = summary[:40]
            await _redis.set(cache_key, summary, ex=RELATION_CACHE_TTL)
            return summary
        except (asyncio.TimeoutError, Exception) as e:
            logger.warning(f"[graph] cluster {cluster_id} summary failed: {e}")
            return ""


async def _summarize_clusters(
    articles: list[dict], clusters: list[int], min_size: int = 3, top_n: int = 20,
) -> dict[int, str]:
    groups: dict[int, list[str]] = {}
    for i, cid in enumerate(clusters):
        groups.setdefault(cid, []).append(articles[i].get("title") or "")
    eligible = [(cid, titles) for cid, titles in groups.items() if len(titles) >= min_size]
    eligible.sort(key=lambda t: len(t[1]), reverse=True)
    eligible = eligible[:top_n]
    if not eligible:
        return {}
    sem = asyncio.Semaphore(LLM_CONCURRENCY)
    tasks = [_summarize_cluster(cid, titles, sem) for cid, titles in eligible]
    results = await asyncio.gather(*tasks, return_exceptions=False)
    return {cid: s for (cid, _), s in zip(eligible, results) if s}


# ---------- LLM relation labeling ----------

async def _label_one_pair(a: dict, b: dict, sem: asyncio.Semaphore) -> dict:
    cache_key = f"studio:relation:{MODEL_VERSION}:{min(a['id'], b['id'])}:{max(a['id'], b['id'])}"
    cached = await _redis.get(cache_key)
    if cached:
        try:
            return json.loads(cached)
        except Exception:
            pass

    prompt = (
        f"判断以下两篇 AI/科技领域资讯的关系，从候选里选一个最贴切的，并给出 <=15 字的一句话说明。\n\n"
        f"候选类型: {', '.join(RELATION_KINDS)}\n"
        f"若都不适合，返回 'unknown'。\n\n"
        f"A: {a.get('title','')}\nA 标签: {','.join((a.get('tags') or [])[:4])}\n\n"
        f"B: {b.get('title','')}\nB 标签: {','.join((b.get('tags') or [])[:4])}\n\n"
        f"只返回 JSON：{{\"kind\":\"...\",\"note\":\"...\"}}\n"
    )

    async with sem:
        try:
            resp = await asyncio.wait_for(
                _llm.chat.completions.create(
                    model=CHAT_MODEL,
                    messages=[{"role": "user", "content": prompt}],
                    temperature=0.2,
                    max_tokens=80,
                    response_format={"type": "json_object"},
                ),
                timeout=LLM_CHAT_TIMEOUT,
            )
            raw = resp.choices[0].message.content or "{}"
            data = json.loads(raw)
            kind = data.get("kind") or "相关"
            note = data.get("note") or ""
            if kind not in RELATION_KINDS and kind != "unknown":
                kind = "相关"
            result = {"kind": kind, "note": note}
            await _redis.set(cache_key, json.dumps(result, ensure_ascii=False), ex=RELATION_CACHE_TTL)
            return result
        except (asyncio.TimeoutError, Exception) as e:
            logger.warning(f"[graph] relation label failed: {e}")
            return {"kind": "相关", "note": ""}


async def _label_edges(
    articles: list[dict], edges: list[tuple[int, int, float]], max_label: int,
) -> list[dict]:
    sorted_edges = sorted(edges, key=lambda t: t[2], reverse=True)
    top = sorted_edges[:max_label]
    tail = sorted_edges[max_label:]

    sem = asyncio.Semaphore(LLM_CONCURRENCY)
    label_tasks = [
        _label_one_pair(articles[i], articles[j], sem) for (i, j, _) in top
    ]
    labels = await asyncio.gather(*label_tasks, return_exceptions=False)

    out: list[dict] = []
    for (i, j, w), lab in zip(top, labels):
        out.append({
            "from": articles[i]["id"],
            "to": articles[j]["id"],
            "weight": round(w, 3),
            "kind": lab.get("kind") or "相关",
            "label": lab.get("note") or "",
        })
    for (i, j, w) in tail:
        out.append({
            "from": articles[i]["id"],
            "to": articles[j]["id"],
            "weight": round(w, 3),
            "kind": "相关",
            "label": "",
        })
    return out


# ---------- main endpoint ----------

@router.get("")
async def get_graph(
    since: str | None = Query(None),
    until: str | None = Query(None),
    limit: int = Query(500, ge=2, le=1000),
    top_k: int = Query(3, ge=1, le=10),
    threshold: float = Query(0.75, ge=0.0, le=1.0),
    label_edges: bool = Query(True),
    max_labeled: int = Query(60, ge=0, le=300),
) -> dict[str, Any]:
    # P0-1: cache_key 含 model 版本
    cache_key = f"studio:graph:{MODEL_VERSION}:{since}:{until}:{limit}:{top_k}:{threshold}:{label_edges}:{max_labeled}"
    cached = await _redis.get(cache_key)
    if cached:
        try:
            return json.loads(cached)
        except Exception:
            pass

    # 1. fetch articles
    params: dict[str, Any] = {"limit": min(limit, 500), "page": 1}
    if since:
        params["since"] = since
    if until:
        params["until"] = until
    try:
        data = await asyncio.wait_for(
            mine_client.get_articles(**params),
            timeout=MINE_FETCH_TIMEOUT,
        )
    except asyncio.TimeoutError:
        raise HTTPException(504, "mine fetch timed out")
    except Exception as e:
        raise HTTPException(502, f"mine fetch failed: {e}")
    articles = data.get("items", [])[:limit]
    if len(articles) < 2:
        return {"nodes": [], "edges": [], "cluster_summaries": {}, "stats": {"articles": len(articles)}}

    # 2. embeddings
    t0 = time.time()
    embeds, embed_miss = await _get_embeddings(articles)
    t_embed = time.time() - t0

    # 3. top-k edges（numpy）
    t1 = time.time()
    raw_edges = _select_top_edges_numpy(embeds, top_k, threshold)
    t_edges = time.time() - t1

    # 4. clusters
    clusters = _union_find_cluster(len(articles), raw_edges)

    # 5. LLM labeling + cluster summary（并发）
    t2 = time.time()
    if label_edges:
        edges_task = _label_edges(articles, raw_edges, max_labeled)
        summary_task = _summarize_clusters(articles, clusters, min_size=3, top_n=20)
        edges, cluster_summaries = await asyncio.gather(edges_task, summary_task)
    else:
        edges = await _label_edges(articles, raw_edges, 0)
        cluster_summaries = {}
    t_label = time.time() - t2

    nodes = [
        {
            "id": a["id"],
            "title": a.get("title") or "",
            "tags": a.get("tags") or [],
            "source_id": a.get("source_id"),
            "category": a.get("category"),
            "importance_score": a.get("importance_score", 0),
            "published_at": a.get("published_at"),
            "cluster_id": clusters[i],
            "url": a.get("url"),
        }
        for i, a in enumerate(articles)
    ]

    result = {
        "nodes": nodes,
        "edges": edges,
        "cluster_summaries": {str(k): v for k, v in cluster_summaries.items()},
        "stats": {
            "articles": len(articles),
            "edges": len(edges),
            "clusters": len(set(clusters)),
            "embed_miss": embed_miss,
            "t_embed_s": round(t_embed, 2),
            "t_edges_s": round(t_edges, 3),
            "t_label_s": round(t_label, 2),
            "model": MODEL_VERSION,
        },
    }
    try:
        await _redis.set(cache_key, json.dumps(result, ensure_ascii=False), ex=GRAPH_CACHE_TTL)
    except Exception:
        pass
    return result


# P2-5: prewarm 健康检查
@router.get("/prewarm/status")
async def prewarm_status() -> dict:
    ttl = await _redis.ttl("studio:graph:prewarm_lock")
    return {
        "lock_ttl_seconds": ttl,
        "running": ttl > 0,
        "model_version": MODEL_VERSION,
    }
