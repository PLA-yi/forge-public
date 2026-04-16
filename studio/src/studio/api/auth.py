import secrets
import string
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from studio.db import get_db
from studio.models import User, InviteCode
from studio.services.auth import hash_password, verify_password, create_access_token, create_refresh_token, decode_token
from studio.api.deps import require_auth

router = APIRouter(prefix="/auth", tags=["auth"])


def _generate_code(length: int = 8) -> str:
    chars = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(chars) for _ in range(length))


class RegisterRequest(BaseModel):
    email: str
    password: str
    display_name: str
    invite_code: str


class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/register")
async def register(body: RegisterRequest, db: AsyncSession = Depends(get_db)):
    # Validate invite code
    result = await db.execute(
        select(InviteCode).where(InviteCode.code == body.invite_code.strip().upper())
    )
    invite = result.scalar_one_or_none()
    if not invite:
        raise HTTPException(status_code=400, detail="邀请码无效")
    if invite.used_by is not None:
        raise HTTPException(status_code=400, detail="邀请码已被使用")
    if invite.expires_at and invite.expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="邀请码已过期")

    # Check email
    existing = await db.execute(select(User).where(User.email == body.email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="邮箱已注册")

    # Create user
    user = User(
        email=body.email,
        password_hash=hash_password(body.password),
        display_name=body.display_name,
    )
    db.add(user)
    await db.flush()

    # Mark invite code as used
    invite.used_by = user.id
    invite.used_at = datetime.now(timezone.utc)

    # Generate 3 invite codes for the new user
    for _ in range(3):
        code = InviteCode(
            code=_generate_code(),
            created_by=user.id,
            expires_at=datetime.now(timezone.utc) + timedelta(days=90),
        )
        db.add(code)

    await db.commit()
    await db.refresh(user)

    return {
        "user_id": str(user.id),
        "access_token": create_access_token(str(user.id)),
        "refresh_token": create_refresh_token(str(user.id)),
    }


@router.post("/login")
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="邮箱或密码错误")

    return {
        "user_id": str(user.id),
        "access_token": create_access_token(str(user.id)),
        "refresh_token": create_refresh_token(str(user.id)),
    }


@router.post("/refresh")
async def refresh(refresh_token: str):
    payload = decode_token(refresh_token)
    if not payload or payload.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    user_id = payload["sub"]
    return {
        "access_token": create_access_token(user_id),
        "refresh_token": create_refresh_token(user_id),
    }


@router.get("/my-invites")
async def get_my_invites(
    user_id=Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Return current user's invite codes."""
    result = await db.execute(
        select(InviteCode)
        .where(InviteCode.created_by == user_id)
        .order_by(InviteCode.created_at.desc())
    )
    codes = result.scalars().all()
    return [
        {
            "code": c.code,
            "used": c.used_by is not None,
            "expires_at": c.expires_at.isoformat() if c.expires_at else None,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        }
        for c in codes
    ]


@router.post("/generate-invites")
async def generate_system_invites(
    count: int = 5,
    db: AsyncSession = Depends(get_db),
):
    """Generate system invite codes (admin use)."""
    codes = []
    for _ in range(count):
        code = InviteCode(
            code=_generate_code(),
            created_by=None,
            expires_at=datetime.now(timezone.utc) + timedelta(days=180),
        )
        db.add(code)
        codes.append(code.code)
    await db.commit()
    return {"codes": codes}
