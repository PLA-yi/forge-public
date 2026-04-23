"""TwscrapeCrawler - fetch X (Twitter) tweets via twscrape pool.

Uses /app/data/twscrape_accounts.db (managed by the Twscrape Accounts UI).
Bypasses x-client-transaction-id (twscrape 0.17.0 has a parser bug there).
"""
import asyncio
import logging

from twscrape import API

from mine.crawlers.base import BaseCrawler, CrawledItem

logger = logging.getLogger(__name__)

DB_PATH = "/app/data/twscrape_accounts.db"

# Apply xclid bypass exactly once per process
_BYPASS_APPLIED = False


def _ensure_xclid_bypass():
    global _BYPASS_APPLIED
    if _BYPASS_APPLIED:
        return
    try:
        from twscrape.queue_client import Ctx

        async def patched_req(self, method, url, params=None):
            return await self.clt.request(method, url, params=params)

        Ctx.req = patched_req
        _BYPASS_APPLIED = True
        logger.info("twscrape xclid bypass applied in crawler")
    except Exception as e:
        logger.warning(f"xclid bypass failed: {e}")


class TwscrapeCrawler(BaseCrawler):
    def crawl(self) -> list[CrawledItem]:
        _ensure_xclid_bypass()
        handle = (self.config.get("handle") or "").strip().lstrip("@")
        max_tweets = int(self.config.get("max_tweets", 30))
        if not handle:
            logger.warning(f"twscrape source {self.source_id} has no handle in config")
            return []
        try:
            return asyncio.run(self._fetch_async(handle, max_tweets))
        except Exception as e:
            logger.error(f"twscrape crawl failed for @{handle}: {e}")
            return []

    async def _fetch_async(self, handle: str, max_tweets: int) -> list[CrawledItem]:
        api = API(DB_PATH)

        # Liveness gate — fail fast if pool is empty
        info = await api.pool.accounts_info()
        active = [a for a in info if a.get("active")]
        if not active:
            logger.warning(
                f"twscrape source {self.source_id}: no active accounts in pool"
            )
            return []

        # Resolve user
        try:
            user = await api.user_by_login(handle)
        except Exception as e:
            logger.error(f"user_by_login({handle}) failed: {type(e).__name__}: {e}")
            return []
        if not user:
            logger.warning(f"twscrape: user @{handle} not found")
            return []

        # Fetch tweets
        items: list[CrawledItem] = []
        try:
            async for tweet in api.user_tweets(user.id, limit=max_tweets):
                content = tweet.rawContent or ""
                # Use first line / first 200 chars as title (no newline)
                title = content.replace("\n", " ").strip()[:200] or f"Tweet by @{handle}"
                tid = str(tweet.id)
                url = f"https://x.com/{handle}/status/{tid}"
                items.append(
                    CrawledItem(
                        url=url,
                        title=title,
                        content=content,
                        author=handle,
                        published_at=tweet.date.isoformat() if tweet.date else None,
                        language=getattr(tweet, "lang", None),
                        media_type="tweet",
                        raw_metadata={
                            "tweet_id": tid,
                            "user_id": str(user.id),
                            "screen_name": handle,
                        },
                    )
                )
        except Exception as e:
            logger.error(f"user_tweets({handle}) failed: {type(e).__name__}: {e}")

        logger.info(f"twscrape @{handle}: fetched {len(items)} tweets")
        return items
