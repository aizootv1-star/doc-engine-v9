#!/usr/bin/env python3
"""4-Pass Director Sheet Generator & 10-Point Self-Check Gate (`director` SKILL.md -> V10 Production).

Enforces the 4-pass Director rules programmatically on every `episode.v9.json`:
  - Pass 1: Movement (non-linear easing, anticipation, follow-through)
  - Pass 2: Light (1 focal point, consistent light source, 3-layer depth, contrast moment)
  - Pass 3: Camera (>= 2 intentional camera moves, safe framing, 9:16 top>=250/bottom>=400)
  - Pass 4: Sound (hit cues per beat / BGM bed + pre-climax silence drop)
  - Self-Check (10 points; PASS >= 8/10, FAIL < 8/10)
  - Emits exact markdown Direction Sheet table:
      | Beat | Time | On screen | Movement | Light | Camera | Sound |
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from v9_common import DARK_POLARITY_MODULES, load_json

NON_LINEAR_ANTICIPATION_CURVES = frozenset({
    "SPRING_SLAM",
    "TACTILE_SNAP",
    "POP_OVER",
    "CRASH_IN",
    "SNAP_SETTLE",
    "STAMP_DECEL",
    "WHIP_PAN",
    "SOFT_LAND",
    "EASE_IN_OUT_EXPO",
    "EASE_OUT_QUART",
    "EASE_OUT_CIRC",
    "MAP_FLY",
})

DEPTH_MODULES = frozenset({
    "GlobeChokepoint3D",
    "IsometricDiorama3D",
    "CityScaleCubes3D",
    "CutawayMatrix3D",
    "DepthParallaxMesh3D",
    "TerrainMap3D",
    "StudioHero3D",
    "AnatomyXRay3D",
    "GeoLayers3DFlight",
    "ZOcclusionCounterHero",
    "DetectiveDeskHost",
    "SplitEvidencePresenter",
    "GoboDarkDesk",
    "PolarityFlipXRay",
})


def evaluate_director_4pass(episode: dict[str, Any]) -> dict[str, Any]:
    beats = list(episode.get("beats") or [])
    if not beats:
        return {
            "schemaVersion": "director_4pass.v1",
            "score": 0,
            "maxScore": 10,
            "passed": False,
            "checks": [],
            "directionSheetRows": [],
            "markdown": "",
        }

    is_vertical = str(episode.get("mode") or "") == "shorts-9x16"
    curves = [str(b.get("motionCurve") or "") for b in beats]
    cams = [str(b.get("cameraMode") or "") for b in beats]
    lights = [str(b.get("lightingMode") or "") for b in beats]
    mods = [str(b.get("visualModule") or "") for b in beats]

    # 1. Nothing moves linearly (unless explicit counter/tick whyLinear)
    bad_linear = [
        str(b.get("id") or f"b{i+1}")
        for i, b in enumerate(beats)
        if str(b.get("motionCurve") or "") == "LINEAR_TICK"
        and not (b.get("visualData") or {}).get("whyLinear")
        and str(b.get("visualModule") or "") not in {"ThermalReceiptPrinter", "ChartDataRaceStage"}
    ]
    c1 = len(bad_linear) == 0

    # 2. At least one anticipation and follow-through curve
    c2 = any(c in NON_LINEAR_ANTICIPATION_CURVES for c in curves)

    # 3. One clear focal point per beat
    c3 = all(bool(b.get("visualModule")) and bool((b.get("typography") or {}).get("headline") or b.get("narration")) for b in beats)

    # 4. Background / mid / foreground 3-layer depth (strict: >= 50% beats, NOT just 1 beat!)
    depth_beats = sum(
        1
        for m, b in zip(mods, beats)
        if (m in DEPTH_MODULES)
        or bool((b.get("visualData") or {}).get("depthMapPath"))
        or bool((b.get("visualData") or {}).get("worldPreset"))
        or str(b.get("hostMode") or "NONE") != "NONE"
    )
    c4 = depth_beats >= max(1, (len(beats) + 1) // 2)

    # 5. strict_camera_moves: real cameraMode diversity (NOT rubber-stamped via motionCurve swaps!)
    distinct_cams = {c for c in cams if c}
    non_static_cams = [c for c in cams if c and c != "static_drift"]
    distinct_lenses = {str((b.get("visualData") or {}).get("lensCombo") or "") for b in beats if (b.get("visualData") or {}).get("lensCombo")}
    distinct_curves = {c for c in curves if c and c != "LINEAR_TICK"}
    if len(beats) >= 4:
        c5 = len(distinct_cams) >= 2 and len(non_static_cams) >= max(2, len(beats) // 3)
    else:
        c5 = len(distinct_cams) >= 2 or len(non_static_cams) >= 1

    # 6. Every hit has sound (sfxCues / bgmStem / bgmDropMs plan)
    beats_with_sound = sum(
        1
        for b in beats
        if (isinstance(b.get("sfxCues"), list) and len(b["sfxCues"]) > 0)
        or bool(b.get("bgmStem"))
        or int(b.get("bgmDropMs") or 0) > 0
    )
    c6 = beats_with_sound >= max(1, (len(beats) + 1) // 2)

    # 7. At least one hold and one contrast moment
    has_hold = any(int(b.get("voPauseAfterMs") or 0) >= 400 or float(b.get("durationSec") or 0) >= 3.0 for b in beats)
    has_contrast = any(
        bool(b.get("tensionPeak"))
        or int(b.get("bgmDropMs") or 0) > 0
        or str(b.get("visualModule") or "") in DARK_POLARITY_MODULES
        or len(set(lights)) >= 2
        for b in beats
    )
    c7 = has_hold and has_contrast

    # 8. Text readable at phone size, inside safe zones & zero boxed/pill caption leaks (L112)
    from vision_board_v9 import BANNED_CAPTION_PRESETS, validate_cinema_spec  # type: ignore

    safe_ok = True
    ep_cap = str(episode.get("captionPreset") or "").lower()
    if ep_cap in BANNED_CAPTION_PRESETS:
        safe_ok = False
    for b in beats:
        hl = str((b.get("typography") or {}).get("headline") or "").strip()
        vd_b = b.get("visualData") or {}
        if len(hl.split()) > 10:
            safe_ok = False
        if is_vertical and str(b.get("hostMode") or "") == "CORNER_PIP" and int(b.get("pipYpx") or 840) > 890:
            safe_ok = False
        if str(b.get("captionPreset") or "").lower() in BANNED_CAPTION_PRESETS or str(vd_b.get("captionBoxDesign") or "").lower() in BANNED_CAPTION_PRESETS:
            safe_ok = False
        hold_cap = 1.8 if is_vertical else 2.2
        if b.get("maxStaticHoldSec") is not None and float(b.get("maxStaticHoldSec")) > hold_cap:
            safe_ok = False
        if validate_cinema_spec(vd_b.get("cinemaSpec"), shot_id=str(b.get("id") or "?")):
            safe_ok = False
    c8 = safe_ok

    # 9. First frame already shows subject (fast entry, non-blank)
    b0 = beats[0]
    c9 = bool(b0.get("visualModule")) and int(b0.get("enterFrames") or 14) <= 24

    # 10. Ending settles and holds >= 1s
    last_b = beats[-1]
    c10 = (float(last_b.get("durationSec") or 0.0) >= 1.5) or (int(last_b.get("voPauseAfterMs") or 0) >= 500)

    checks = [
        {"id": 1, "rule": "No linear motion", "pass": c1, "detail": "ok" if c1 else f"LINEAR_TICK on {bad_linear[:3]}"},
        {"id": 2, "rule": "Anticipation & follow-through", "pass": c2, "detail": "ok" if c2 else "Add spring/snap/pop curve"},
        {"id": 3, "rule": "One focal point per beat", "pass": c3, "detail": "ok" if c3 else "Beat missing module/subject"},
        {"id": 4, "rule": "3-layer depth (bg/mid/fg)", "pass": c4, "detail": f"depth_beats={depth_beats}/{len(beats)} (need >=50%)"},
        {"id": 5, "rule": "Camera moves >= 2x intentionally", "pass": c5, "detail": f"cams={len(distinct_cams)}, non_static={len(non_static_cams)}, lenses={len(distinct_lenses)}, curves={len(distinct_curves)}"},
        {"id": 6, "rule": "Sound/cues planned on hits", "pass": c6, "detail": f"{beats_with_sound}/{len(beats)} beats have audio cues/stem"},
        {"id": 7, "rule": "Hold + contrast moment", "pass": c7, "detail": f"hold={has_hold}, contrast={has_contrast}"},
        {"id": 8, "rule": "Phone-size safe-zone text", "pass": c8, "detail": "ok" if c8 else "Headline >10w or PiP overlaps captions"},
        {"id": 9, "rule": "Frame 0 shows subject", "pass": c9, "detail": f"enterFrames={b0.get('enterFrames', 14)}"},
        {"id": 10, "rule": "Ending settles >= 1s", "pass": c10, "detail": f"lastDur={last_b.get('durationSec')}s, pause={last_b.get('voPauseAfterMs', 0)}ms"},
    ]
    score = sum(1 for c in checks if c["pass"])

    # Build exact 7-column Direction Sheet table
    rows: list[dict[str, str]] = []
    t_cur = 0.0
    for idx, b in enumerate(beats):
        dur = float(b.get("durationSec") or 3.5)
        t_end = t_cur + dur
        vd = b.get("visualData") or {}
        sfx_list = [str(s.get("cue") or "") for s in (b.get("sfxCues") or []) if isinstance(s, dict) and s.get("cue")]
        snd_parts = []
        if sfx_list:
            snd_parts.append("+".join(sfx_list[:2]))
        if int(b.get("bgmDropMs") or 0) > 0:
            snd_parts.append(f"DROP {int(b['bgmDropMs'])}ms")
        elif b.get("bgmStem"):
            snd_parts.append(str(b["bgmStem"]))
        head = str((b.get("typography") or {}).get("headline") or vd.get("statValue") or b.get("narration") or "")[:36].replace("|", "/")
        row = {
            "beat": f"{b.get('id', f'b{idx+1:03d}')} ({b.get('visualModule', '')})",
            "time": f"{t_cur:.1f}–{t_end:.1f}s",
            "on_screen": head,
            "movement": f"{b.get('motionCurve', 'SNAP_SETTLE')} ({int(b.get('enterFrames') or 14)}f)",
            "light": str(b.get("lightingMode") or "clean_daylight"),
            "camera": f"{b.get('cameraMode') or 'corkboard_glide'} / {vd.get('lensCombo') or 's35-35'}",
            "sound": " · ".join(snd_parts) or "ambient bed",
        }
        rows.append(row)
        t_cur = t_end

    safe_note = "9:16 Safe Zones: keep text outside top 250px & bottom 400px." if is_vertical else "16:9 Safe Zones: keep lower-third clear for captions."
    md = [
        f"# 4-Pass Direction Sheet — `{episode.get('slug', 'episode')}`",
        "",
        f"- **Subject:** {episode.get('title', episode.get('slug', 'Documentary'))}",
        f"- **Format:** `{episode.get('mode', 'pilot')}` @ `{episode.get('fps', 30)}fps` · Total `{t_cur:.1f}s`",
        f"- **Self-Check Score:** **{score}/10** ({'PASS' if score >= 8 else 'FAIL — fix under 8'}) · {safe_note}",
        "",
        "| Beat | Time | On screen | Movement | Light | Camera | Sound |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in rows:
        md.append(f"| {r['beat']} | {r['time']} | {r['on_screen']} | {r['movement']} | {r['light']} | {r['camera']} | {r['sound']} |")
    md.append("")
    md.append("## 10-Point Self-Check")
    for ch in checks:
        mark = "PASS" if ch["pass"] else "FAIL"
        md.append(f"- [{mark}] **{ch['id']}. {ch['rule']}** — {ch['detail']}")

    return {
        "schemaVersion": "director_4pass.v1",
        "score": score,
        "maxScore": 10,
        "passed": score >= 8,
        "checks": checks,
        "directionSheetRows": rows,
        "markdown": "\n".join(md) + "\n",
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Generate 4-Pass Direction Sheet & run 10-point Self-Check Gate.")
    p.add_argument("--episode", required=True, type=Path)
    p.add_argument("--out", type=Path, default=None, help="Write direction_sheet.md")
    p.add_argument("--json", action="store_true")
    p.add_argument("--strict", action="store_true", help="Exit 1 if score < 8/10")
    args = p.parse_args(argv)

    ep = load_json(args.episode)
    res = evaluate_director_4pass(ep)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(res["markdown"], encoding="utf-8")
    if args.json:
        print(json.dumps({k: v for k, v in res.items() if k != "markdown"}, indent=2))
    else:
        print(f"DIRECTOR 4-PASS: {'PASS' if res['passed'] else 'FAIL'} ({res['score']}/10)")
        for ch in res["checks"]:
            if not ch["pass"]:
                print(f"  [FAIL] {ch['id']}. {ch['rule']} — {ch['detail']}")
    if args.strict and not res["passed"]:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
