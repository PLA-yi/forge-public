"""Email service via 163 SMTP + Redis code store."""

import logging
import random
import string
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

import redis

from studio.config import settings

logger = logging.getLogger(__name__)

_redis = redis.Redis.from_url(settings.redis_url, decode_responses=True)


def _generate_code(length: int = 6) -> str:
    return "".join(random.choices(string.digits, k=length))


def store_code(email: str, purpose: str = "register", ttl_seconds: int = 600) -> str:
    """Generate and store a verification code in Redis."""
    code = _generate_code()
    key = f"forge:email_code:{purpose}:{email}"
    _redis.setex(key, ttl_seconds, code)
    return code


def verify_code(email: str, code: str, purpose: str = "register") -> bool:
    """Verify a code from Redis. Deletes on success."""
    key = f"forge:email_code:{purpose}:{email}"
    stored = _redis.get(key)
    if not stored or stored != code:
        return False
    _redis.delete(key)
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


def send_welcome_email(to: str, display_name: str) -> bool:
    """Send welcome email after successful registration."""
    subject = f"欢迎加入 FORGE，{display_name}"
    html = f"""
    <div style="max-width:400px;margin:0 auto;font-family:-apple-system,sans-serif;color:#1a2332;">
      <div style="padding:32px 28px;border:1px solid #e5e2dc;background:#fff;">
        <div style="font-size:20px;font-weight:800;letter-spacing:3px;margin-bottom:24px;font-family:Georgia,serif;">FORGE</div>
        <div style="font-size:18px;font-weight:700;margin-bottom:12px;">欢迎加入 FORGE，{display_name}</div>
        <p style="font-size:13px;color:#6b7280;line-height:1.8;margin:0 0 20px;">
          你已成功注册 FORGE — AI 信息聚合与知识加工平台。<br><br>
          FORGE 为你提供：<br>
          · 89+ 数据源实时采集全球 AI 动态<br>
          · 智能标签与重要性评分，过滤噪音<br>
          · 个性化推荐，基于你的角色和兴趣<br>
          · AI 日报、内容摘要、一键翻译
        </p>
        <div style="text-align:center;margin:24px 0;">
          <a href="http://www.forgestudio.cn" style="display:inline-block;padding:12px 32px;background:#1e293b;color:#fff;text-decoration:none;font-size:14px;font-weight:700;letter-spacing:0.05em;">
            开始使用 FORGE
          </a>
        </div>
        <p style="font-size:11px;color:#999;margin:0;">如有问题，请联系管理员。</p>
      </div>
      <div style="text-align:center;padding:16px;font-size:10px;color:#999;">
        © 2026 FORGE · AI 信息聚合与知识加工平台
      </div>
    </div>
    """
    return send_email(to, subject, html)
