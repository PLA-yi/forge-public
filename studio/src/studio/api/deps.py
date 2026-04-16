from uuid import UUID

from fastapi import Header, HTTPException

from studio.services.auth import decode_token

MOCK_USER_ID = UUID("00000000-0000-0000-0000-000000000001")


async def get_current_user_id(authorization: str = Header(default="")) -> UUID:
    """Parse JWT Bearer token and return user_id. Falls back to MOCK for unauthenticated."""
    if not authorization or not authorization.startswith("Bearer "):
        return MOCK_USER_ID
    token = authorization.split(" ", 1)[1]
    payload = decode_token(token)
    if not payload or payload.get("type") != "access":
        return MOCK_USER_ID
    try:
        return UUID(payload["sub"])
    except (KeyError, ValueError):
        return MOCK_USER_ID


async def require_auth(authorization: str = Header(default="")) -> UUID:
    """Strict auth: raises 401 if not authenticated."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="请先登录")
    token = authorization.split(" ", 1)[1]
    payload = decode_token(token)
    if not payload or payload.get("type") != "access":
        raise HTTPException(status_code=401, detail="登录已过期，请重新登录")
    try:
        return UUID(payload["sub"])
    except (KeyError, ValueError):
        raise HTTPException(status_code=401, detail="无效的认证信息")
