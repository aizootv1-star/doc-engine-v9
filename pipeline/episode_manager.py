#!/usr/bin/env python3
"""Scaffold and inspect V9 episode workspaces under `episodes/<slug>`."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
from pathlib import Path

from v9_common import EPISODES_DIR, atomic_write_json, load_channel_config


def sanitize_slug(raw: str) -> str:
    slug = re.sub(r"[^a-z0-9-]+", "-", raw.lower().strip()).strip("-")
    if not slug:
        raise ValueError("Slug cannot be empty")
    return slug


def create_episode(
    slug: str,
    niche: str,
    mode: str,
    title: str | None = None,
    render_mode: str = "auto",
) -> Path:
    slug = sanitize_slug(slug)
    channel = load_channel_config(niche)  # validates niche
    ep_dir = EPISODES_DIR / slug
    for sub in ("audio", "assets_raw", "assets_cutout", "assets_depth", "blender_shots", "engine_shots", "thumbnails", "stills", "output", "tmp"):
        (ep_dir / sub).mkdir(parents=True, exist_ok=True)

    today = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
    ledger_path = ep_dir / "claim_ledger.json"
    if not ledger_path.exists():
        atomic_write_json(
            ledger_path,
            {
                "episode": slug,
                "claims": [
                    {
                        "id": "C01",
                        "text": "Starter verified fact slot — replace via Wave 1A AI Mode Carbon scout.",
                        "type": "number",
                        "value": "0%",
                        "framing": "fact",
                        "sensitive": False,
                        "confidence": "high",
                        "sources": [
                            {
                                "kind": "primary",
                                "title": "Primary Source Title",
                                "retrieved": today,
                                "url": "https://example.org/primary",
                            }
                        ],
                    }
                ],
            },
        )

    ep_json = ep_dir / "episode.v9.json"
    if not ep_json.exists():
        atomic_write_json(
            ep_json,
            {
                "schemaVersion": "v9.0",
                "slug": slug,
                "title": title or slug.replace("-", " ").title(),
                "niche": channel["id"],
                "mode": mode,
                "renderMode": render_mode,
                "fps": 30,
                "beats": [
                    {
                        "id": "b01",
                        "durationSec": 4.2,
                        "visualModule": "DetectiveDeskHost",
                        "motionCurve": "TACTILE_SNAP",
                        "enterFrames": 14,
                        "hostMode": "DESK_HERO",
                        "hostPose": "lean_forward_intense",
                        "bgmStem": "bgm_tension.mp3",
                        "sfxCues": [{"cue": "stamp_slam", "jCutLeadMs": -50, "pan": 0.0, "gainDb": -8.0}],
                        "claimRefs": ["C01"],
                        "chapterTitle": "Cold Open",
                        "chapterReset": False,
                        "voPauseAfterMs": 350,
                        "narration": "Placeholder cold open hook anchored by verified source [CLAIM:C01].",
                        "typography": {"headline": "COLD OPEN", "lineHeight": 1.24, "letterSpacing": 0},
                        "visualData": {"statValue": "0%", "caption": "Replace via bridge_import.py"},
                    }
                ],
            },
        )

    return ep_dir


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Manage V9 episode workspaces.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_new = sub.add_parser("new")
    p_new.add_argument("slug")
    p_new.add_argument("--niche", default="geopolitics")
    p_new.add_argument("--mode", default="pilot", choices=["full", "pilot", "shorts-9x16"])
    p_new.add_argument("--render-mode", default="auto", choices=["auto", "mix", "hybrid", "full-blender"])
    p_new.add_argument("--title", default=None)

    sub.add_parser("list")
    args = parser.parse_args(argv)

    if args.cmd == "new":
        d = create_episode(args.slug, args.niche, args.mode, args.title, render_mode=args.render_mode)
        print(f"Created V9 workspace: {d}")
    elif args.cmd == "list":
        eps = sorted(p.name for p in EPISODES_DIR.iterdir() if p.is_dir() and not p.name.startswith("."))
        print(json.dumps({"episodes": eps}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
