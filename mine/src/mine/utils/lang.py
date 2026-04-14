"""Content-based language detection.

Why exists: RSS/podcast feeds often lie about language (Google News routes
Chinese articles via en feeds, etc). Trust the actual characters, not metadata.
"""
from __future__ import annotations


def _normalize(hint: str | None) -> str | None:
    if not hint:
        return None
    h = hint.strip().lower()
    if h.startswith("zh"):
        return "zh"
    if h.startswith("en"):
        return "en"
    if h.startswith("ja"):
        return "ja"
    if h.startswith("ko"):
        return "ko"
    return h[:10] or None


def detect_lang(text: str | None, hint: str | None = None) -> str | None:
    """Return normalized language code, content-first.

    - >=15% CJK Han characters -> zh
    - >=10% Hiragana/Katakana -> ja
    - >=10% Hangul -> ko
    - Otherwise: normalized hint, else 'en' if any latin letters, else None
    """
    if not text:
        return _normalize(hint)
    total = len(text)
    if total == 0:
        return _normalize(hint)

    # Kana is a hard fingerprint of Japanese — Chinese has zero kana.
    kana = sum(1 for c in text if "\u3040" <= c <= "\u30ff")
    if kana / total >= 0.05:
        return "ja"

    hangul = sum(1 for c in text if "\uac00" <= c <= "\ud7a3")
    if hangul / total >= 0.05:
        return "ko"

    # Threshold 5% — scraped Chinese articles have lots of URL/HTML noise that
    # dilutes the ratio, but pure English articles still score 0%.
    han = sum(1 for c in text if "\u4e00" <= c <= "\u9fff")
    if han / total >= 0.05:
        return "zh"

    normalized_hint = _normalize(hint)
    if normalized_hint:
        return normalized_hint

    latin = sum(1 for c in text if c.isascii() and c.isalpha())
    if latin > 0:
        return "en"
    return None
