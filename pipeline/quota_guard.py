#!/usr/bin/env python3
"""Daily quota ledger enforcing YouTube 2026 3-bucket caps & zero runaway AI calls."""

from __future__ import annotations

import datetime as dt
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from v9_common import EPISODES_DIR, atomic_write_json, load_json

DEFAULT_LEDGER_PATH = EPISODES_DIR / ".quota_ledger.json"
try:
    _PT_TZ: dt.tzinfo = ZoneInfo("America/Los_Angeles")
except ZoneInfoNotFoundError:
    _PT_TZ = dt.timezone.utc

# 2026 verified YouTube Data API v3 isolated daily buckets + internal safety caps
DAILY_LIMITS: dict[str, int] = {
    "youtube_videos_insert": 100,
    "youtube_search_list": 100,
    "youtube_general_units": 10000,
    "gemini_llm_calls": 40,
    "gemini_tts_calls": 80,  # supports 8-key GEMINI_API_KEYS rotation safely
    "gemini_image_calls": 30,
    "hero_video_calls": 0,  # --max-hero-videos 0 default in V9
}


class QuotaExceededError(RuntimeError):
    """Raised when an operation would violate a daily safety or API bucket cap."""


class QuotaGuard:
    def __init__(self, ledger_path: Path = DEFAULT_LEDGER_PATH, limits: dict[str, int] | None = None) -> None:
        self.ledger_path = ledger_path
        self.limits = dict(DAILY_LIMITS)
        if limits:
            self.limits.update(limits)

    def _today(self) -> str:
        # YouTube Data API v3 daily quotas reset at midnight Pacific Time (PT), not UTC.
        return dt.datetime.now(_PT_TZ).strftime("%Y-%m-%d")

    def _load(self) -> dict[str, Any]:
        today = self._today()
        if self.ledger_path.exists():
            data = load_json(self.ledger_path)
            if data.get("date") == today:
                return data
        return {"date": today, "usage": {k: 0 for k in self.limits}}

    def get_usage(self) -> dict[str, Any]:
        data = self._load()
        return {
            "date": data["date"],
            "usage": data["usage"],
            "limits": self.limits,
        }

    def check_and_consume(self, bucket: str, amount: int = 1, dry_run: bool = False) -> dict[str, int]:
        if bucket not in self.limits:
            raise ValueError(f"Unknown quota bucket: {bucket}")
        if amount < 0:
            raise ValueError("Quota amount must be non-negative")

        data = self._load()
        current = int(data["usage"].get(bucket, 0))
        cap = int(self.limits[bucket])
        projected = current + amount
        if projected > cap:
            raise QuotaExceededError(
                f"Quota blocked for bucket '{bucket}': {projected} > daily cap {cap}"
            )
        if not dry_run:
            data["usage"][bucket] = projected
            atomic_write_json(self.ledger_path, data)
        return {"used": projected, "cap": cap, "remaining": cap - projected}


if __name__ == "__main__":
    import json
    import sys

    guard = QuotaGuard()
    if len(sys.argv) > 1 and sys.argv[1] == "--status":
        print(json.dumps(guard.get_usage(), indent=2))
    else:
        print(json.dumps(guard.get_usage(), indent=2))
