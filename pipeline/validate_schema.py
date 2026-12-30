#!/usr/bin/env python3
"""Strict V9 episode JSON schema, pacing, polarity & Devanagari safety validator."""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from typing import Any

from v9_common import (
    BGM_STEMS,
    CAMERA_MODES,
    CINE_LENS_COMBOS,
    DARK_POLARITY_MODULES,
    FOLEY_CUES,
    HOST_MODES,
    HOST_POSES,
    LIGHTING_MODES,
    MOTION_CURVES,
    NARRATIVE_ACTS,
    RENDER_ENGINES,
    RENDER_MODES,
    SNAPPY_CURVES,
    STORY_BEAT_TYPES,
    TRANSITION_TYPES,
    VISUAL_MODULES,
    load_channel_config,
    load_json,
)

DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")


def validate_episode_schema(episode: dict[str, Any]) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []

    if episode.get("schemaVersion") != "v9.0":
        errors.append(f"schemaVersion must be 'v9.0' (got {episode.get('schemaVersion')!r})")

    for req in ("slug", "title", "niche", "fps", "beats"):
        if req not in episode:
            errors.append(f"Missing required top-level field '{req}'")

    niche = str(episode.get("niche", ""))
    channel_cfg: dict[str, Any] = {}
    if niche:
        try:
            channel_cfg = load_channel_config(niche)
        except FileNotFoundError as exc:
            if isinstance(episode.get("channelPalette"), dict) and episode["channelPalette"].get("bg"):
                channel_cfg = {
                    "id": niche,
                    "palette": episode["channelPalette"],
                    "darkRatioCap": 0.90,
                }
            else:
                errors.append(str(exc))

    fps = int(episode.get("fps", 30))
    if fps not in (24, 30, 60):
        errors.append(f"Unsupported fps={fps} (expected 24|30|60)")

    render_mode = episode.get("renderMode")
    if render_mode is not None and str(render_mode) not in RENDER_MODES:
        errors.append(f"Invalid top-level renderMode '{render_mode}' (expected off|auto|mix|hybrid)")

    beats = episode.get("beats")
    if not isinstance(beats, list) or not beats:
        errors.append("'beats' must be a non-empty list")
        return errors, warnings

    total_dur = 0.0
    dark_dur = 0.0
    sub_pulse_count = 0
    seen_ids: set[str] = set()
    prev_modules: list[str] = []
    allowed_mods = set(channel_cfg.get("allowedModules") or [])
    banned_mods = set(channel_cfg.get("bannedModules") or [])
    dedicated_native_mods = {
        "AnatomyXRay3D",
        "ChartDataRaceStage",
        "CodeIdeStage",
        "GsapMotionStage",
        "LottieRiveStage",
        "CanvasGenerativeStage",
        "PaperDoodleStage",
        "SplitTalkingHead",
    }

    for idx, beat in enumerate(beats):
        bid = str(beat.get("id", f"beat[{idx}]"))
        if bid in seen_ids:
            errors.append(f"Duplicate beat id '{bid}'")
        seen_ids.add(bid)

        dur = float(beat.get("durationSec", 0.0))
        if dur <= 0.25:
            errors.append(f"{bid}: durationSec={dur} must be > 0.25s")
        total_dur += dur

        vmod = str(beat.get("visualModule", ""))
        if vmod not in VISUAL_MODULES:
            errors.append(f"{bid}: invalid visualModule '{vmod}'")
        if vmod in banned_mods or (allowed_mods and vmod not in allowed_mods):
            errors.append(f"{bid}: visualModule '{vmod}' is forbidden/disallowed for channel niche '{niche}'")
        if vmod in DARK_POLARITY_MODULES:
            dark_dur += dur

        # Prevent >=3 consecutive identical visual modules (key multi-shot presets by shot ID so distinct cinema/UI scenes pass)
        vd_obj = beat.get("visualData") or {}
        gp_id = str(vd_obj.get("gsapPreset") or "")
        pd_tag = str(vd_obj.get("pdoomShotTag") or "")
        sc_id = str(vd_obj.get("spaceCinemaShot") or "")
        wc_id = str(vd_obj.get("waterShotTag") or "")
        variety_key = (
            f"{vmod}:{gp_id}:{pd_tag}"
            if (vmod == "GsapMotionStage" and gp_id.startswith("pdoom_") and pd_tag)
            else f"{vmod}:{gp_id}"
            if (vmod == "GsapMotionStage" and (gp_id.startswith("glass_") or gp_id.startswith("pdoom_") or gp_id.startswith("heart_doc_") or gp_id.startswith("mayank_heart_")))
            else f"{vmod}:{sc_id}"
            if (vmod == "StudioHero3D" and sc_id)
            else f"{vmod}:{wc_id}"
            if (vmod == "StudioHero3D" and wc_id)
            else vmod
        )
        if len(prev_modules) >= 2 and prev_modules[-1] == variety_key and prev_modules[-2] == variety_key:
            errors.append(f"{bid}: 3+ consecutive identical visualModule '{variety_key}' violates pacing variety rule")
        prev_modules.append(variety_key)

        curve = str(beat.get("motionCurve", ""))
        if curve not in MOTION_CURVES:
            errors.append(f"{bid}: invalid motionCurve '{curve}'")

        enter_frames = int(beat.get("enterFrames", 14))
        if curve in SNAPPY_CURVES and enter_frames > 42:
            errors.append(f"{bid}: curve '{curve}' enterFrames={enter_frames} exceeds <= 42f TACTILE_SNAP cap")

        host_mode = str(beat.get("hostMode", "NONE"))
        if host_mode not in HOST_MODES:
            errors.append(f"{bid}: invalid hostMode '{host_mode}'")

        host_pose = str(beat.get("hostPose", "neutral_explain"))
        if host_pose not in HOST_POSES:
            errors.append(f"{bid}: invalid hostPose '{host_pose}'")

        cam_mode = beat.get("cameraMode")
        if cam_mode is not None and str(cam_mode) not in CAMERA_MODES:
            errors.append(f"{bid}: invalid cameraMode '{cam_mode}'")

        light_mode = beat.get("lightingMode")
        if light_mode is not None and str(light_mode) not in LIGHTING_MODES:
            errors.append(f"{bid}: invalid lightingMode '{light_mode}'")

        trans_type = beat.get("transitionType")
        if trans_type is not None and str(trans_type) not in TRANSITION_TYPES:
            errors.append(f"{bid}: invalid transitionType '{trans_type}'")

        narration = str(beat.get("narration", "")).strip()
        if not narration:
            errors.append(f"{bid}: missing narration text")
        words = len(narration.split())
        is_host_anchor = host_mode in {"DESK_HERO", "SPLIT_EVIDENCE"} or vmod == "DetectiveDeskHost"
        if not is_host_anchor and vmod != "SubSecondMontage":
            if dur > 5.50:
                errors.append(f"{bid}: non-anchor beat durationSec={dur:.2f}s exceeds <= 5.50s asymmetric cap")
            if words > 16:
                warnings.append(f"{bid}: narration has {words} words (target <= 13w per visual beat)")

        static_hold = float(beat.get("maxStaticHoldSec", dur if vmod == "DetectiveDeskHost" else 1.8))
        if static_hold > 2.20 and host_mode == "NONE":
            errors.append(f"{bid}: maxStaticHoldSec={static_hold:.2f}s exceeds 2.20s cap without active host")

        bgm = str(beat.get("bgmStem", "bgm_tension.mp3"))
        if bgm not in BGM_STEMS:
            errors.append(f"{bid}: unknown bgmStem '{bgm}'")

        for sfx in beat.get("sfxCues") or []:
            cue = str(sfx.get("cue", ""))
            if cue not in FOLEY_CUES:
                errors.append(f"{bid}: unknown Foley cue '{cue}'")
            if cue == "sub_pulse_tight":
                sub_pulse_count += 1
            pan = float(sfx.get("pan", 0.0))
            if not (-0.5 <= pan <= 0.5):
                errors.append(f"{bid}: SFX pan={pan} outside safe [-0.5, +0.5] range")

        typo = beat.get("typography") or {}
        if DEVANAGARI_RE.search(narration) or DEVANAGARI_RE.search(str(typo.get("headline", ""))):
            if float(typo.get("letterSpacing", 0)) > 0:
                errors.append(f"{bid}: positive letterSpacing forbidden on Devanagari text")
            if str(typo.get("textTransform", "")).lower() == "uppercase":
                errors.append(f"{bid}: textTransform='uppercase' forbidden on Devanagari text")
            lh = float(typo.get("lineHeight", 1.38))
            if lh < 1.22:
                errors.append(f"{bid}: Devanagari lineHeight={lh} must be >= 1.22 (body >= 1.38)")

        vd = beat.get("visualData") or {}
        re_eng = vd.get("renderEngine")
        if re_eng is not None and str(re_eng) not in RENDER_ENGINES:
            errors.append(f"{bid}: invalid visualData.renderEngine '{re_eng}'")
        if re_eng is not None and str(re_eng) not in {"remotion", "remotion-v9", "three"}:
            pres = str(vd.get("brollPresentation") or "full_stage")
            if pres == "full_stage" and vmod in dedicated_native_mods:
                errors.append(f"{bid}: external engine '{re_eng}' with brollPresentation='full_stage' clashes with native module '{vmod}' (use 'pip_exhibit')")

        lens_combo = vd.get("lensCombo")
        if lens_combo is not None and str(lens_combo) not in CINE_LENS_COMBOS:
            errors.append(f"{bid}: invalid visualData.lensCombo '{lens_combo}' (valid: {CINE_LENS_COMBOS})")

        n_act = beat.get("narrativeAct")
        if n_act is not None and str(n_act) not in NARRATIVE_ACTS:
            errors.append(f"{bid}: invalid narrativeAct '{n_act}'")

        sb_type = beat.get("storyBeatType")
        if sb_type is not None and str(sb_type) not in STORY_BEAT_TYPES:
            errors.append(f"{bid}: invalid storyBeatType '{sb_type}'")

        if beat.get("bgmDropMs") is not None:
            drop_ms = int(beat["bgmDropMs"])
            if drop_ms < 0 or drop_ms > 1500:
                errors.append(f"{bid}: bgmDropMs={drop_ms} must stay within [0, 1500]ms (use room tone, never >1.5s dead air)")

    # Polarity budget: 80% Mineral Paper / 20% Dark (or declared channel darkRatioCap / dark_liquid_glass reel mode)
    ep_look = str(episode.get("lookProfile") or (episode.get("postProcessing") or {}).get("lookProfile") or "")
    ep_fmt_mode = str(episode.get("formatMode") or "")
    if ep_look == "dark_liquid_glass" or ep_fmt_mode == "saas_glass_reel":
        dark_cap = 1.0
    else:
        dark_cap = float(channel_cfg.get("darkRatioCap", 0.90 if channel_cfg.get("houseStyle") in {"cyber-terminal", "studio-pathtrace"} else 0.32))
    if total_dur > 0:
        dark_ratio = dark_dur / total_dur
        if dark_ratio > dark_cap:
            errors.append(
                f"Dark polarity ratio {dark_ratio:.1%} exceeds {dark_cap:.0%} ceiling (target ~20% carbon / 80% mineral paper)"
            )
        max_sub_pulses = max(3, int(round((total_dur / 60.0) * 3.0)))
        if sub_pulse_count > max_sub_pulses:
            errors.append(f"sub_pulse_tight count={sub_pulse_count} exceeds cap {max_sub_pulses} (<= 3 per 60s)")

    return errors, warnings


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate episode.v9.json against V9-ULTIMATE rules.")
    parser.add_argument("episode_json", type=Path)
    args = parser.parse_args(argv)

    data = load_json(args.episode_json)
    errors, warnings = validate_episode_schema(data)
    for w in warnings:
        print(f"WARN: {w}")
    if errors:
        print("SCHEMA FAIL:")
        for e in errors:
            print(f"  - {e}")
        return 1
    print(f"SCHEMA PASS ({len(data.get('beats', []))} beats validated)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
