"""twscrape account pool management API.

Wraps twscrape's built-in SQLite pool so the FORGE web UI can add / list /
delete / trigger-login accounts without touching the server shell.

Storage: /app/data/twscrape_accounts.db (persistent via compose bind mount)
"""
import asyncio
import logging
from typing import List

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel
from twscrape import API

logger = logging.getLogger(__name__)

router = APIRouter()

DB_PATH = "/app/data/twscrape_accounts.db"


def _api() -> API:
    return API(DB_PATH)


def normalize_cookies(raw: str) -> str | None:
    """Extract auth_token + ct0 from ANY blob the user pastes.

    Handles:
    - JSON array from EditThisCookie / Cookie-Editor extensions
    - JSON dict {"auth_token": "...", "ct0": "..."}
    - Cookie header string "auth_token=xxx; ct0=yyy"
    - Arbitrary text with auth_token= and ct0= anywhere (tab-separated,
      multiline, quoted, whatever the user copied from devtools)

    Returns normalized header string "auth_token=X; ct0=Y" or None if the
    required fields are missing.
    """
    import json as _json
    if not raw:
        return None
    raw = raw.strip()

    # Try JSON first (array or dict)
    try:
        data = _json.loads(raw)
        if isinstance(data, list):
            # EditThisCookie / Cookie-Editor format
            pairs = {}
            for item in data:
                if isinstance(item, dict) and "name" in item and "value" in item:
                    pairs[item["name"]] = item["value"]
            if "auth_token" in pairs and "ct0" in pairs:
                return f"auth_token={pairs['auth_token']}; ct0={pairs['ct0']}"
        elif isinstance(data, dict):
            if "auth_token" in data and "ct0" in data:
                return f"auth_token={data['auth_token']}; ct0={data['ct0']}"
    except Exception:
        pass

    # Regex fallback — grab auth_token and ct0 from anywhere in the text
    import re as _re
    auth_m = _re.search(r'auth_token["\s:=\t]+([a-f0-9]{20,})', raw, _re.IGNORECASE)
    ct0_m = _re.search(r'ct0["\s:=\t]+([a-f0-9]{10,})', raw, _re.IGNORECASE)
    if auth_m and ct0_m:
        return f"auth_token={auth_m.group(1)}; ct0={ct0_m.group(1)}"
    return None


class AccountIn(BaseModel):
    username: str
    password: str | None = None
    email: str | None = None
    email_password: str | None = None
    cookies: str | None = None  # pre-saved cookies (format: "auth_token=xxx; ct0=yyy")


class AccountBatchIn(BaseModel):
    accounts: List[AccountIn]


@router.get("/twscrape/accounts")
async def list_accounts():
    """List all twscrape accounts with live status."""
    api = _api()
    info = await api.pool.accounts_info()
    return {
        "total": len(info),
        "logged_in": sum(1 for a in info if a.get("logged_in")),
        "active": sum(1 for a in info if a.get("active")),
        "accounts": [
            {
                "username": a.get("username"),
                "logged_in": a.get("logged_in", False),
                "active": a.get("active", False),
                "last_used": str(a.get("last_used")) if a.get("last_used") else None,
                "total_req": a.get("total_req", 0),
                "error_msg": a.get("error_msg"),
            }
            for a in info
        ],
    }


@router.post("/twscrape/accounts")
async def add_account(body: AccountIn):
    """Add a single account.

    Two modes:
    1. Password login: username + password + email + email_password (triggers login flow)
       WARNING: likely fails on datacenter IPs (Cloudflare block)
    2. Cookies mode: username + cookies containing ct0+auth_token
       Account is immediately marked active, no login needed.
    """
    api = _api()
    # Normalize cookies blob — accept anything user pastes
    normalized_cookies = normalize_cookies(body.cookies) if body.cookies else None
    if body.cookies and not normalized_cookies:
        raise HTTPException(
            400,
            "无法从粘贴内容提取 auth_token 和 ct0. 确认浏览器 cookies 里包含这两个字段, 格式不限"
        )
    # In cookies-only mode, twscrape still requires non-empty placeholders
    if normalized_cookies and "ct0" in normalized_cookies:
        password = body.password or "cookies-only-placeholder"
        email = body.email or f"{body.username}@placeholder.local"
        email_password = body.email_password or "cookies-only-placeholder"
    else:
        if not (body.password and body.email and body.email_password):
            raise HTTPException(400, "Without cookies, password/email/email_password are all required")
        password = body.password
        email = body.email
        email_password = body.email_password
    username = body.username.strip()
    # 预检：账号是否已存在
    existed_before = False
    try:
        info_before = await api.pool.accounts_info()
        existed_before = any(a.get("username") == username for a in info_before)
    except Exception:
        pass

    try:
        # 如果已存在且传了新 cookies，先删再加（更新 cookies）
        if existed_before and normalized_cookies:
            try:
                await api.pool.delete_accounts(username)
            except Exception:
                pass

        await api.pool.add_account(
            username,
            password,
            email.strip(),
            email_password,
            cookies=normalized_cookies or body.cookies,
        )

        # 复查：真实结果
        info_after = await api.pool.accounts_info()
        this_one = next((a for a in info_after if a.get("username") == username), None)

        if not this_one:
            # 不在 pool 里：twscrape 可能拒绝（无效 cookies / 参数错）
            return {
                "status": "failed",
                "username": username,
                "message": "账号未成功入池（可能 cookies 无效或其他问题）",
            }

        if existed_before and not normalized_cookies:
            # 之前已有，且没传新 cookies → twscrape 跳过添加
            return {
                "status": "skipped",
                "username": username,
                "message": "账号已存在 · 未修改 · 要更新请重新粘贴 cookies",
                "active": this_one.get("active", False),
                "logged_in": this_one.get("logged_in", False),
            }

        return {
            "status": "updated" if existed_before else "added",
            "username": username,
            "active": this_one.get("active", False),
            "logged_in": this_one.get("logged_in", False),
            "mode": "cookies" if body.cookies else "login",
        }
    except Exception as e:
        raise HTTPException(400, f"add_account failed: {type(e).__name__}: {e}")


@router.post("/twscrape/accounts/batch")
async def add_accounts_batch(body: AccountBatchIn):
    """Bulk add. Returns per-account result."""
    api = _api()
    results = []
    for acc in body.accounts:
        try:
            await api.pool.add_account(
                acc.username.strip(), acc.password,
                acc.email.strip(), acc.email_password,
                cookies=acc.cookies,
            )
            results.append({"username": acc.username, "status": "added"})
        except Exception as e:
            results.append({"username": acc.username, "status": "error", "error": str(e)[:150]})
    return {"results": results, "added": sum(1 for r in results if r["status"] == "added")}


@router.delete("/twscrape/accounts/{username}")
async def delete_account(username: str):
    """Delete a specific account from the pool."""
    api = _api()
    await api.pool.delete_accounts(username)
    return {"status": "deleted", "username": username}


@router.post("/twscrape/login-all")
async def login_all(bg: BackgroundTasks):
    """Trigger login for all accounts in background. Long-running."""
    async def _do():
        try:
            api = _api()
            await api.pool.login_all()
            logger.info("twscrape login_all complete")
        except Exception as e:
            logger.error(f"login_all failed: {e}")

    def _run_sync():
        asyncio.run(_do())

    bg.add_task(_run_sync)
    return {"status": "login_started", "note": "check /twscrape/accounts for progress"}


@router.post("/twscrape/accounts/{username}/relogin")
async def relogin(username: str):
    """Re-login a single account (blocking, up to 60s)."""
    api = _api()
    try:
        acc = await api.pool.get(username)
        if not acc:
            raise HTTPException(404, f"account {username} not found")
        # twscrape's login method takes an Account object
        ok = await api.pool.login(acc)
        return {"username": username, "logged_in": ok}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"relogin failed: {type(e).__name__}: {e}")


@router.get("/twscrape/probe/{username}")
async def probe_tweets(username: str, limit: int = 5):
    """Test: fetch a few tweets for an X handle using the pool.

    Purpose: smoke test the full pipeline is alive (accounts logged in +
    twscrape can pull real data). Returns empty list if pool has no logged-in
    accounts.
    """
    api = _api()
    info = await api.pool.accounts_info()
    logged_in = [a for a in info if a.get("active") or a.get("logged_in")]
    if not logged_in:
        raise HTTPException(503, "no active accounts in pool (add cookies first)")
    try:
        from twscrape import gather
        user = await api.user_by_login(username)
        if not user:
            raise HTTPException(404, f"user {username} not found on X")
        tweets = await gather(api.user_tweets(user.id, limit=limit))
        return {
            "handle": username,
            "count": len(tweets),
            "tweets": [
                {
                    "id": str(t.id),
                    "date": t.date.isoformat() if t.date else None,
                    "text": (t.rawContent or "")[:200],
                }
                for t in tweets[:limit]
            ],
        }
    except Exception as e:
        raise HTTPException(500, f"probe failed: {type(e).__name__}: {e}")
