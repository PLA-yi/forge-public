"""Email service via 163 SMTP."""

import logging
import random
import string
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from datetime import datetime, timedelta, timezone

from studio.config import settings

logger = logging.getLogger(__name__)

# In-memory verification code store (code -> {email, expires_at, purpose})
_code_store: dict[str, dict] = {}


def _generate_code(length: int = 6) -> str:
    return "".join(random.choices(string.digits, k=length))


def _clean_expired():
    now = datetime.now(timezone.utc)
    expired = [k for k, v in _code_store.items() if v["expires_at"] < now]
    for k in expired:
        del _code_store[k]


def store_code(email: str, purpose: str = "register", ttl_minutes: int = 10) -> str:
    """Generate and store a verification code for an email."""
    _clean_expired()
    code = _generate_code()
    key = f"{email}:{purpose}"
    _code_store[key] = {
        "code": code,
        "email": email,
        "purpose": purpose,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=ttl_minutes),
    }
    return code


def verify_code(email: str, code: str, purpose: str = "register") -> bool:
    """Verify a code. Returns True and deletes code if valid."""
    _clean_expired()
    key = f"{email}:{purpose}"
    entry = _code_store.get(key)
    if not entry:
        return False
    if entry["code"] != code:
        return False
    del _code_store[key]
    return True


def send_email(to: str, subject: str, html_body: str) -> bool:
    """Send email via 163 SMTP."""
    try:
        msg = MIMEMultipart("alternative")
        msg["From"] = f"FORGE <{settings.smtp_user}>"
        msg["To"] = to
        msg["Subject"] = subject
        msg.attach(MIMEText(html_body, "html", "utf-8"))

        with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=10) as server:
            server.login(settings.smtp_user, settings.smtp_password)
            server.sendmail(settings.smtp_user, to, msg.as_string())

        logger.info(f"Email sent to {to}: {subject}")
        return True
    except Exception as e:
        logger.error(f"Email send failed to {to}: {e}")
        return False


def send_verification_code(to: str, code: str, purpose: str = "register") -> bool:
    """Send a verification code email."""
    if purpose == "register":
        subject = "FORGE 注册验证码"
        title = "注册验证码"
        desc = "您正在注册 FORGE 账号"
    elif purpose == "reset":
        subject = "FORGE 密码重置验证码"
        title = "密码重置验证码"
        desc = "您正在重置 FORGE 账号密码"
    else:
        subject = "FORGE 验证码"
        title = "验证码"
        desc = "您正在进行身份验证"

    html = f"""
    <div style="max-width:400px;margin:0 auto;font-family:-apple-system,sans-serif;color:#1a2332;">
      <div style="padding:32px 28px;border:1px solid #e5e2dc;background:#fff;">
        <div style="font-size:20px;font-weight:800;letter-spacing:3px;margin-bottom:24px;font-family:Georgia,serif;">FORGE</div>
        <div style="font-size:16px;font-weight:700;margin-bottom:8px;">{title}</div>
        <p style="font-size:13px;color:#6b7280;margin:0 0 20px;">{desc}，验证码 10 分钟内有效：</p>
        <div style="text-align:center;padding:20px;background:#f7f5f2;margin-bottom:20px;">
          <span style="font-size:32px;font-weight:700;letter-spacing:8px;font-family:monospace;color:#1a2332;">{code}</span>
        </div>
        <p style="font-size:11px;color:#999;margin:0;">如非本人操作，请忽略此邮件。</p>
      </div>
      <div style="text-align:center;padding:16px;font-size:10px;color:#999;">
        © 2026 FORGE · AI 信息聚合与知识加工平台
      </div>
    </div>
    """
    return send_email(to, subject, html)
