#!/usr/bin/env python3
"""Universal Liquid & Frosted Glass 20s Reel Planner (`pipeline/glass_reel_planner.py`).

Generates a schema-valid editable `episode.v9.json` wired to the 6-beat 20s blueprint
from `config/LIQUID_GLASS_SYSTEM.json` (L069), with dark_liquid_glass polarity.

Production default is **voiced** (`audio_mode="vo"`, locked `gemini-3.8-flash-tts`
voice `Enceladus` at 48 kHz / `-14.2 LUFS`); pass `--audio-mode silent` strictly
for visual-only benchmark testing.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
PIPE = ROOT / "pipeline"
if str(PIPE) not in sys.path:
    sys.path.insert(0, str(PIPE))

from validate_schema import validate_episode_schema  # type: ignore
from v9_common import CONFIG_DIR, atomic_write_json, load_json  # type: ignore

SYSTEM_CFG_PATH = CONFIG_DIR / "LIQUID_GLASS_SYSTEM.json"

DEFAULT_PRESETS = [
    ("b001", 2.0, "glass_hook_radar", "ACT1_HOOK", "HOOK", "+84%", "HOOK"),
    ("b002", 4.0, "glass_search_typewriter", "ACT2_STAKES", "SEARCH", "3X FAST", "PILLARS"),
    ("b003", 3.0, "glass_light_interrupt", "ACT3_LOOP", "PATTERN RESET", "LIGHT SHIFT", "SHIFT"),
    ("b004", 5.0, "glass_metric_sparkline", "ACT3_LOOP", "RETENTION", "94.6%", "PROOF"),
    ("b005", 4.0, "glass_orbit_6cards", "ACT4_CLIMAX", "SYSTEM", "6 LAYERS", "SYSTEM"),
    ("b006", 2.0, "glass_play_orb_loop_cta", "ACT5_ECHO", "LOOP", "REPLAY", "LOOP"),
]


def build_glass_reel_episode(
    *,
    slug: str,
    topic: str,
    skin: str = "abyss_teal_prism",
    mode: str = "9x16",
    audio_mode: str = "vo",
) -> dict[str, Any]:
    sys_cfg = load_json(SYSTEM_CFG_PATH)
    skins = sys_cfg.get("colorSkins") or {}
    if skin not in skins:
        raise ValueError(f"Unknown glass skin '{skin}' (valid: {sorted(skins)})")
    skin_cfg = skins[skin]
    is_vertical = mode == "9x16"

    beats: list[dict[str, Any]] = []
    words = [w for w in topic.strip().split() if w]
    short_title = " ".join(words[:5]).upper() if words else "LIQUID GLASS SYSTEM"

    copy_map = {
        "b001": (short_title, f"{topic} — dekho 20 second mein."),
        "b002": (f"{topic}"[:38], "Typewriter search + dynamic reflow pills."),
        "b003": ("DARK SE LIGHT SHIFT", "Attention reset karne ke liye clean pattern interrupt."),
        "b004": (topic[:42], "Monotonic tabular counter + crisp Bezier sparkline."),
        "b005": ("FULL SYSTEM MAP", "6 frosted glass cards orbit around core insight."),
        "b006": ("DOBARA DEKHO", "Seamless loop back to opening orb."),
    }

    cue_by_preset = {
        "glass_hook_radar": "radar_ping",
        "glass_search_typewriter": "typewriter_tick",
        "glass_light_interrupt": "shutter_snap",
        "glass_metric_sparkline": "coin_clink",
        "glass_orbit_6cards": "whip_air_04s",
        "glass_play_orb_loop_cta": "clock_tick",
    }

    meta_by_preset = {
        "glass_hook_radar": ("close-up", "hook_attention", "establish_optical_hero", "hook", ["liquid_glass", "squircle_rim", "specular_arc"], False),
        "glass_search_typewriter": ("medium", "interactive_demo", "show_search_reflow", "setup", ["frosted_acrylic", "cursor_ripple", "glass_pill"], False),
        "glass_light_interrupt": ("wide", "pattern_interrupt", "reset_attention_polarity", "reveal", ["high_key_frosted", "blueprint_grid", "accent_wipe"], True),
        "glass_metric_sparkline": ("macro", "quantitative_proof", "display_shader_samples", "proof", ["tabular_counter", "bezier_glow", "bevel_rim"], False),
        "glass_orbit_6cards": ("establishing", "system_overview", "orbit_six_palettes", "escalation", ["frosted_card", "depth_bokeh", "conic_rim"], False),
        "glass_play_orb_loop_cta": ("close-up", "seamless_callback", "loop_back_to_hook", "payoff", ["glass_orb", "radial_halo", "play_icon"], False),
    }

    for idx, (bid, dur, preset, act, stat_lbl, stat_val, stamp) in enumerate(DEFAULT_PRESETS):
        head, narr = copy_map[bid]
        shot_sz, shot_int, info_role, narr_role, tex_kws, is_hero = meta_by_preset.get(
            preset, ("medium", "ui_showcase", "present_card", "body", ["frosted_glass", "bevel_rim"], False)
        )
        beats.append(
            {
                "id": bid,
                "durationSec": dur,
                "visualModule": "GsapMotionStage",
                "motionCurve": "SNAP_SETTLE" if idx % 2 == 0 else "POP_OVER",
                "enterFrames": 12,
                "hostMode": "NONE",
                "hostPose": "neutral_explain",
                "cameraMode": "yoyo_focus" if idx == 0 else "corkboard_glide",
                "lightingMode": "clean_daylight" if preset == "glass_light_interrupt" else ("tungsten_cone" if idx == 4 else "rack_focus_dof"),
                "transitionType": "rack_focus_cut" if idx % 2 == 0 else "cut_the_curve",
                "bgmStem": "bgm_ticking.mp3" if audio_mode == "silent" else "bgm_calm.mp3",
                "sfxCues": [{"cue": cue_by_preset.get(preset, "shutter_snap"), "offsetSec": 0.08, "pan": 0.0}],
                "tensionPeak": is_hero,
                "narrativeAct": act,
                "narration": narr,
                "typography": {
                    "headline": head,
                    "subline": narr,
                    "preset": "high_contrast_pill",
                },
                "visualData": {
                    "renderEngine": "remotion-v9",
                    "engineStyleId": "GsapMotionStage",
                    "gsapPreset": preset,
                    "cinematicVariant": skin,
                    "shotSize": shot_sz,
                    "shotIntent": shot_int,
                    "informationRole": info_role,
                    "narrativeRole": narr_role,
                    "heroMoment": is_hero,
                    "textureKeywords": tex_kws,
                    "statLabel": stat_lbl,
                    "statValue": stat_val,
                    "stampText": stamp,
                    "caption": head,
                    "odometerTarget": 94.6,
                    "odometerSuffix": "%",
                    "odometerDecimals": 1,
                    "lookProfile": "light_glass_interrupt" if preset == "glass_light_interrupt" else "dark_liquid_glass",
                    "environmentClass": "interior_studio",
                    "renderingIntent": "flat_graphic_2d",
                    "toneMapping": "neutral",
                    "items": [
                        {"label": "HOOK", "value": 18},
                        {"label": "OPTICS", "value": 34},
                        {"label": "FLOW", "value": 52},
                        {"label": "AUDIO", "value": 68},
                        {"label": "DEPTH", "value": 81},
                        {"label": "LOOP", "value": 95},
                    ],
                },
            }
        )

    return {
        "schemaVersion": "v9.0",
        "slug": slug,
        "title": topic,
        "niche": "tech_fireship",
        "language": "hinglish",
        "fps": 30,
        "width": 1080 if is_vertical else 1920,
        "height": 1920 if is_vertical else 1080,
        "format": "shorts_9x16" if is_vertical else "long_16x9",
        "formatMode": "saas_glass_reel",
        "lookProfile": "dark_liquid_glass",
        "audioMode": "vo_explainer" if audio_mode == "vo" else "silent_ui_showcase",
        "ttsSpec": {
            "enabled": audio_mode == "vo",
            "model": "gemini-3.8-flash-tts",
            "endpoint": "/v1beta/interactions",
            "voice": "Enceladus",
            "sampleRateHz": 48000,
            "targetLufs": -14.2,
            "deNoise": False,
        },
        "channelPalette": {
            "bg": skin_cfg["bgDeep"],
            "sheet": skin_cfg["cardCavity"],
            "ink": skin_cfg["inkPrimary"],
            "accent": skin_cfg["accentPrimary"],
            "danger": skin_cfg["accentTertiary"],
            "muted": skin_cfg["inkMuted"],
        },
        "postProcessing": {
            "lookProfile": "dark_liquid_glass",
            "environmentClass": "interior_studio",
            "renderingIntent": "flat_graphic_2d",
            "toneMapping": "neutral",
            "lutPreset": "none",
            "ffmpegGrade": "none",
            "fogDensity": 0.0,
            "dustMode": "none",
            "grainStrength": 1,
            "filmGrain": 0.002,
        },
        "beats": beats,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Generate a 20s Liquid & Frosted Glass Reel episode.v9.json")
    ap.add_argument("--slug", required=True)
    ap.add_argument("--topic", required=True)
    ap.add_argument("--skin", default="abyss_teal_prism")
    ap.add_argument("--mode", choices=["9x16", "16x9"], default="9x16")
    ap.add_argument("--audio-mode", choices=["vo", "silent"], default="vo", help="Default 'vo' (locked Enceladus narrator); use 'silent' strictly for visual testing")
    ap.add_argument("--out", type=Path, default=None)
    args = ap.parse_args(argv)

    ep = build_glass_reel_episode(
        slug=args.slug,
        topic=args.topic,
        skin=args.skin,
        mode=args.mode,
        audio_mode=args.audio_mode,
    )
    errs, warns = validate_episode_schema(ep)
    if errs:
        print("SCHEMA FAIL:", errs, file=sys.stderr)
        return 1
    out_p = args.out or (ROOT / "episodes" / args.slug / "episode.v9.json")
    out_p.parent.mkdir(parents=True, exist_ok=True)
    atomic_write_json(out_p, ep)
    print(json.dumps({"ok": True, "out": str(out_p), "beats": len(ep["beats"]), "skin": args.skin, "mode": args.mode, "warnings": warns}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
