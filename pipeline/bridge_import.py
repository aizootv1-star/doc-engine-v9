#!/usr/bin/env python3
"""Parse Gemini/AI-Mode draft JSON or Markdown fences -> verified `episode.v9.json`."""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from claim_gate import validate_episode_claims
from v9_common import (
    CAMERA_MODES,
    HOST_MODES,
    HOST_POSES,
    LIGHTING_MODES,
    MOTION_CURVES,
    TRANSITION_TYPES,
    VISUAL_MODULES,
    atomic_write_json,
    load_json,
)
from validate_schema import validate_episode_schema

JSON_FENCE_RE = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.S)


def extract_json_payload(raw_text: str) -> dict[str, Any]:
    raw_text = raw_text.strip()
    if raw_text.startswith("{"):
        return json.loads(raw_text)
    if m := JSON_FENCE_RE.search(raw_text):
        return json.loads(m.group(1))
    raise ValueError("No valid JSON object or ```json``` block found in draft input.")


def normalize_episode_payload(raw: dict[str, Any], slug: str | None = None, niche: str | None = None) -> dict[str, Any]:
    ep = dict(raw)
    ep["schemaVersion"] = "v9.0"
    if slug:
        ep["slug"] = slug
    if niche:
        ep["niche"] = niche
    ep.setdefault("fps", 30)

    normalized_beats: list[dict[str, Any]] = []
    for idx, b in enumerate(ep.get("beats", [])):
        beat = dict(b)
        beat.setdefault("id", f"b{idx + 1:02d}")
        if beat.get("visualModule") not in VISUAL_MODULES:
            beat["visualModule"] = VISUAL_MODULES[idx % len(VISUAL_MODULES)]
        if beat.get("motionCurve") not in MOTION_CURVES:
            beat["motionCurve"] = "TACTILE_SNAP"
        if beat.get("hostMode") not in HOST_MODES:
            beat["hostMode"] = "NONE"
        if beat.get("hostPose") not in HOST_POSES:
            beat["hostPose"] = "neutral_explain"
        if beat.get("cameraMode") not in CAMERA_MODES:
            beat["cameraMode"] = "tip_follow" if beat["visualModule"] == "GeoLayers3DFlight" else "static_drift"
        if beat.get("lightingMode") not in LIGHTING_MODES:
            beat["lightingMode"] = (
                "gobo_blinds"
                if beat["visualModule"] == "GoboDarkDesk"
                else "tungsten_cone"
                if beat["visualModule"] == "DetectiveDeskHost"
                else "clean_daylight"
            )
        if beat.get("transitionType") not in TRANSITION_TYPES:
            beat["transitionType"] = "light_leak_flash" if beat["visualModule"] == "GeoLayers3DFlight" else "whip_blur"
        beat["enterFrames"] = min(42, max(6, int(beat.get("enterFrames", 14))))
        beat.setdefault("bgmStem", "bgm_tension.mp3")
        normalized_beats.append(beat)
    ep["beats"] = normalized_beats
    return ep


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Import Gemini/Web AI draft into validated episode.v9.json.")
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--ledger", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--slug", default=None)
    parser.add_argument("--niche", default=None)
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args(argv)

    raw = extract_json_payload(args.input.read_text(encoding="utf-8"))
    ep = normalize_episode_payload(raw, slug=args.slug, niche=args.niche)

    if args.verify:
        errs, warns = validate_episode_schema(ep)
        for w in warns:
            print(f"WARN: {w}")
        ledger = load_json(args.ledger)
        errs.extend(validate_episode_claims(ep, ledger))
        if errs:
            print("BRIDGE IMPORT VALIDATION FAIL:")
            for e in errs:
                print(f"  - {e}")
            return 1

    atomic_write_json(args.out, ep)
    print(f"Imported & wrote {args.out} ({len(ep['beats'])} beats)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
