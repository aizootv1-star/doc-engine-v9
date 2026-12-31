#!/usr/bin/env python3
"""Safe On-Demand Bridge to cached `mvanhorn/last30days-skill` v5.1.2 (MIT).

Zero pinned tokens (`0` overhead in `~/.agents/skills/`).
Security & Termux guardrails enforced unconditionally:
  - Always passes `--research-only` (topic text can never act as an admin command).
  - Always passes `--no-browser-cookies` (never reads desktop browser cookie stores).
  - Never exposes or invokes `transcript_harvest.py` (blocks `--source`, `--since`, harvest flags).
  - Allowlists safe source names only; defaults to `youtube,hackernews,polymarket,github`
    (all live-verified on Termux with `yt-dlp`, zero paid API keys).
    Note: keyless `reddit` returns HTTP 403 on some mobile carrier/Wi-Fi IPs; pass `--sources reddit,...` opt-in.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

LAST30DAYS_ROOT = (
    Path.home() / ".cache" / "skills_hub" / "mvanhorn" / "last30days-skill" / "skills" / "last30days"
)
ENGINE_PY = LAST30DAYS_ROOT / "scripts" / "last30days.py"

DEFAULT_SOURCES = "youtube,hackernews,polymarket,github"
ALLOWED_SOURCES = frozenset({
    "youtube",
    "podcasts",
    "hackernews",
    "polymarket",
    "github",
    "reddit",
    "grounding",
    "trendshift",
    "bluesky",
})
ALLOWED_EMITS = ("json", "md", "brief", "compact")
ALLOWED_DEPTHS = ("quick", "default", "deep")


def _yt_dlp_version() -> str | None:
    bin_p = shutil.which("yt-dlp")
    if not bin_p:
        return None
    try:
        res = subprocess.run([bin_p, "--version"], capture_output=True, text=True, timeout=8)
        return res.stdout.strip() if res.returncode == 0 else None
    except Exception:
        return None


def probe_trend_research() -> dict[str, Any]:
    yt_ver = _yt_dlp_version()
    return {
        "available": ENGINE_PY.is_file() and sys.version_info >= (3, 12),
        "engine_path": str(ENGINE_PY),
        "python_version": f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}",
        "yt_dlp_ready": bool(yt_ver),
        "yt_dlp_version": yt_ver,
        "gh_cli_ready": bool(shutil.which("gh")),
        "default_sources": DEFAULT_SOURCES.split(","),
        "opt_in_sources": sorted(ALLOWED_SOURCES - set(DEFAULT_SOURCES.split(","))),
        "security_locks": {
            "research_only": True,
            "no_browser_cookies": True,
            "transcript_harvest_blocked": True,
            "pinned_tokens": 0,
        },
        "notes": {
            "reddit_keyless": "Opt-in only; returns HTTP 403 on some mobile IPs (Brave/DDG/Startpage may throttle).",
            "termux_cache_warn": "Android /data ownership may log a harmless cache-write warning; stdout output is unaffected.",
        },
    }


def validate_sources(raw: str) -> str:
    parts = [p.strip().lower() for p in raw.split(",") if p.strip()]
    if not parts:
        raise ValueError("Empty --sources list")
    bad = [p for p in parts if p not in ALLOWED_SOURCES]
    if bad:
        raise ValueError(f"Unsupported or disallowed source(s): {bad}. Allowed: {sorted(ALLOWED_SOURCES)}")
    return ",".join(parts)


def build_engine_cmd(
    topic: str,
    *,
    days: int = 30,
    depth: str = "quick",
    sources: str = DEFAULT_SOURCES,
    emit: str = "json",
    json_profile: str = "agent",
) -> list[str]:
    clean_topic = topic.strip()
    if not clean_topic:
        raise ValueError("Research topic cannot be empty")
    if depth not in ALLOWED_DEPTHS:
        raise ValueError(f"Invalid depth '{depth}'. Valid: {ALLOWED_DEPTHS}")
    if emit not in ALLOWED_EMITS:
        raise ValueError(f"Invalid emit '{emit}'. Valid: {ALLOWED_EMITS}")
    if days < 1 or days > 365:
        raise ValueError("days must be in [1, 365]")
    safe_sources = validate_sources(sources)

    cmd = [
        sys.executable,
        str(ENGINE_PY),
        "--research-only",
        "--no-browser-cookies",
        "--days",
        str(days),
        "--search",
        safe_sources,
        "--emit",
        emit,
    ]
    if emit == "json":
        cmd.extend(["--json-profile", json_profile])
    if depth == "quick":
        cmd.append("--quick")
    elif depth == "deep":
        cmd.append("--deep")
    # Pass topic last behind '--' so topic text starting with '-' can never become an admin/harvest flag.
    cmd.extend(["--", clean_topic])
    return cmd


def run_research(
    topic: str,
    *,
    days: int = 30,
    depth: str = "quick",
    sources: str = DEFAULT_SOURCES,
    emit: str = "json",
    out_path: Path | None = None,
    timeout_sec: int = 180,
    allow_missing: bool = True,
) -> dict[str, Any]:
    if not ENGINE_PY.is_file():
        if not allow_missing:
            raise FileNotFoundError(f"Missing cached last30days engine: {ENGINE_PY}")
        return {
            "ok": False,
            "status": "SKIP_HOST_DEP",
            "returncode": 0,
            "topic": topic.strip(),
            "reason": f"Missing cached last30days engine: {ENGINE_PY}",
            "sources_requested": sources.split(","),
        }
    cmd = build_engine_cmd(topic, days=days, depth=depth, sources=sources, emit=emit)
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_sec)

    if out_path is not None and res.stdout:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(res.stdout, encoding="utf-8")

    summary: dict[str, Any] = {
        "ok": res.returncode == 0,
        "returncode": res.returncode,
        "topic": topic.strip(),
        "days": days,
        "depth": depth,
        "sources_requested": sources.split(","),
        "saved_to": str(out_path) if (out_path and res.stdout) else None,
    }
    if emit == "json" and res.stdout.strip():
        try:
            payload = json.loads(res.stdout)
            results = payload.get("results") or []
            by_src: dict[str, int] = {}
            for item in results:
                s = str(item.get("source") or "unknown")
                by_src[s] = by_src.get(s, 0) + 1
            summary["source_status"] = payload.get("source_status") or {}
            summary["results_count"] = len(results)
            summary["counts_by_source"] = by_src
            summary["clusters_count"] = len(payload.get("clusters") or [])
            summary["top_results"] = [
                {
                    "source": r.get("source"),
                    "published_at": r.get("published_at"),
                    "title": (r.get("title") or "")[:120],
                    "url": r.get("url"),
                    "engagement": r.get("engagement"),
                }
                for r in results[:10]
            ]
            if out_path is None:
                summary["data"] = payload
        except json.JSONDecodeError:
            summary["raw_stdout"] = res.stdout[:4000]
    else:
        summary["output"] = res.stdout
    if res.returncode != 0:
        summary["stderr_tail"] = (res.stderr or "")[-800:]
    return summary


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Safe on-demand bridge to cached last30days-skill v5.1.2.")
    p.add_argument("topic", nargs="?", default=None, help="Topic to research across recent live sources")
    p.add_argument("--probe", action="store_true", help="Check cached engine, yt-dlp, gh & security locks")
    p.add_argument("--days", type=int, default=30)
    p.add_argument("--depth", choices=ALLOWED_DEPTHS, default="quick")
    p.add_argument("--sources", default=DEFAULT_SOURCES)
    p.add_argument("--emit", choices=ALLOWED_EMITS, default="json")
    p.add_argument("--out", type=Path, default=None, help="Write raw stdout JSON/MD brief to this path")
    p.add_argument("--timeout", type=int, default=180)
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_trend_research(), indent=2))
        return 0
    if not args.topic:
        p.error("Provide a topic or --probe")
    rep = run_research(
        args.topic,
        days=args.days,
        depth=args.depth,
        sources=args.sources,
        emit=args.emit,
        out_path=args.out,
        timeout_sec=args.timeout,
    )
    if args.emit == "json" or args.out is not None:
        print(json.dumps(rep, ensure_ascii=False, indent=2))
    else:
        print(rep.get("output") or "")
    return 0 if rep["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
