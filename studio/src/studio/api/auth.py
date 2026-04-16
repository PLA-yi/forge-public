import secrets
import string
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from studio.db import get_db
from studio.models import User, InviteCode
from studio.services.auth import hash_password, verify_password, create_access_token, create_refresh_token, decode_token
from studio.services.email import store_code, verify_code, send_verification_code
from studio.api.deps import require_auth

router = APIRouter(prefix="/auth", tags=["auth"])


def _generate_code(length: int = 8) -> str:
    chars = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(chars) for _ in range(length))


# ---- Request Models ----

class SendCodeRequest(BaseModel):
    email: str
    purpose: str = "register"  # "register" or "reset"


class RegisterRequest(BaseModel):
    email: str
    password: str
    display_name: str
    invite_code: str
    email_code: str


class LoginRequest(BaseModel):
    email: str
    password: str


class ResetPasswordRequest(BaseModel):
    email: str
    email_code: str
    new_password: str


class ChangePasswordRequest(BaseModel):
    old_password: str
    new_password: str


# ---- Endpoints ----

@router.post("/send-code")
async def send_code(body: SendCodeRequest, db: AsyncSession = Depends(get_db)):
    """Send email verification code for register or reset."""
    email = body.email.strip().lower()

    if body.purpose == "register":
        # Check if already registered
        existing = await db.execute(select(User).where(User.email == email))
        if existing.scalar_one_or_none():
            raise HTTPException(status_code=409, detail="该邮箱已注册")
    elif body.purpose == "reset":
        # Check if user exists
        existing = await db.execute(select(User).where(User.email == email))
        if not existing.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="该邮箱未注册")

    code = store_code(email, purpose=body.purpose)
    ok = send_verification_code(email, code, purpose=body.purpose)
    if not ok:
        raise HTTPException(status_code=500, detail="邮件发送失败，请稍后重试")
    return {"status": "ok", "message": "验证码已发送"}


@router.post("/register")
async def register(body: RegisterRequest, db: AsyncSession = Depends(get_db)):
    email = body.email.strip().lower()

    # Verify email code
    if not verify_code(email, body.email_code, purpose="register"):
        raise HTTPException(status_code=400, detail="邮箱验证码错误或已过期")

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
    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="邮箱已注册")

    # Create user
    user = User(
        email=email,
        password_hash=hash_password(body.password),
        display_name=body.display_name,
    )
    db.add(user)
    await db.flush()

    # Mark invite code as used
    invite.used_by = user.id
    invite.used_at = datetime.now(timezone.utc)

    await db.commit()
    await db.refresh(user)

    return {
        "user_id": str(user.id),
        "access_token": create_access_token(str(user.id)),
        "refresh_token": create_refresh_token(str(user.id)),
    }


@router.post("/login")
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == body.email.strip().lower()))
    user = result.scalar_one_or_none()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="邮箱或密码错误")

    return {
        "user_id": str(user.id),
        "access_token": create_access_token(str(user.id)),
        "refresh_token": create_refresh_token(str(user.id)),
    }


@router.post("/reset-password")
async def reset_password(body: ResetPasswordRequest, db: AsyncSession = Depends(get_db)):
    """Reset password with email verification code."""
    email = body.email.strip().lower()

    if not verify_code(email, body.email_code, purpose="reset"):
        raise HTTPException(status_code=400, detail="验证码错误或已过期")

    if len(body.new_password) < 6:
        raise HTTPException(status_code=400, detail="密码至少6位")

    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")

    user.password_hash = hash_password(body.new_password)
    await db.commit()
    return {"status": "ok", "message": "密码已重置"}


@router.post("/change-password")
async def change_password(
    body: ChangePasswordRequest,
    user_id: UUID = Depends(require_auth),
    db: AsyncSession = Depends(get_db),
):
    """Change password for logged-in user."""
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")

    if not verify_password(body.old_password, user.password_hash):
        raise HTTPException(status_code=400, detail="原密码错误")

    if len(body.new_password) < 6:
        raise HTTPException(status_code=400, detail="新密码至少6位")

    user.password_hash = hash_password(body.new_password)
    await db.commit()
    return {"status": "ok", "message": "密码已修改"}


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
