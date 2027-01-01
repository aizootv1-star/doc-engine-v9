#!/usr/bin/env python3
"""Single-Spine Mind↔Harness Adapter (`pipeline/brain_handoff_v9.py`, v10.2).

Wires Gemini App `Neon High` (Mind — creative/script/direction/style/taste critique)
deterministically into `doc-engine-v9` (Harness — audio clock, validation, code, Colab/GH
rendering, HMAC tickets & CI) via ONE canonical contract:
  `episodes/<slug>/plan/brain_handoff.v1.json`

Wraps (does NOT delete) existing directors so all 109+ legacy tests keep passing:
  - When `plan/brain_handoff.v1.json` exists -> THIS spine owns `vision_board.json`,
    `shot_plan.json`, `episode.v9.json` (`userApprovedLock: true`), and `render_plan.json`.
  - When absent -> legacy `factory.py plan` runs untouched.

Subcommands:
  export-brief     -> Write BRIEF_READY handoff + compact top-25 style prompt packet (0 bloat!)
  import-mind      -> Validate JSON Schema + policy locks + all 1,087 styles -> MIND_PLANNED
  compile          -> Lock Mind worlds onto real `audio_timeline.json` -> AUDIO_LOCKED
  import-critique  -> Validate per-world scores -> write stills_verdict/approved + optional ticket
  validate         -> Schema + policy + style integrity check
  status           -> Print current state machine phase & counts
  next-prompt      -> Emit the exact next compact prompt for `brain-bridge`
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import uuid
from pathlib import Path
from typing import Any

from hybrid_director_v9 import build_hybrid_render_plan
from v9_common import CONFIG_DIR, atomic_write_json, load_channel_config, load_json
from vision_board_v9 import validate_vision_board

SCHEMA_PATH = CONFIG_DIR / "brain_handoff.schema.json"
MANIFEST_PATH = CONFIG_DIR / "style_picker_manifest.json"
TASTE_LOG_PATH = CONFIG_DIR / "TASTE_VERDICTS.jsonl"

BANNED_CAPTIONS = frozenset({"hormozi_pop", "high_contrast_pill"})
HALATION_BANNED_LOOKS = frozenset({
    "dark_liquid_glass", "light_glass_interrupt", "semiconductor_noir",
    "hardware_gallery_light", "clean_science_editorial", "medical_clinical_3d",
    "ocean_subsea_geo", "finance_saas_editorial", "stylized_cartoon_clay",
})
ZERO_FOG_ENVS = frozenset({"vacuum_space", "cleanroom_iso1", "macro_tabletop"})
LUTS_DIR = CONFIG_DIR.parent / "assets" / "luts"
HARD_POLICY_LOCKS = {
    "blenderAllowed": False,
    "aiVideoAllowed": False,
    "boxedHudAllowed": False,
    "capsuleHumanAllowed": False,
    "rawCtOrganHeroAllowed": False,
}


def _sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _extract_json_object(raw: str) -> dict[str, Any]:
    txt = raw.strip()
    if txt.startswith("```"):
        lines = txt.splitlines()
        if len(lines) >= 2 and lines[0].startswith("```"):
            txt = "\n".join(lines[1:-1] if lines[-1].strip() == "```" else lines[1:]).strip()
    start = txt.find("{")
    end = txt.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("No JSON object found in input text.")
    return json.loads(txt[start : end + 1])


def load_style_manifest(manifest_path: Path = MANIFEST_PATH) -> dict[str, Any]:
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Missing {manifest_path}. Run: python3 pipeline/style_catalog_v9.py manifest")
    return json.loads(manifest_path.read_text(encoding="utf-8"))


def validate_schema(doc: dict[str, Any], schema_path: Path = SCHEMA_PATH) -> list[str]:
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    try:
        from jsonschema import Draft202012Validator  # type: ignore

        v = Draft202012Validator(schema)
        return [f"{'/'.join(str(p) for p in err.path) or '<root>'}: {err.message}" for err in sorted(v.iter_errors(doc), key=str)]
    except ImportError:
        errs: list[str] = []
        for req in schema.get("required") or []:
            if req not in doc:
                errs.append(f"<root>: missing required '{req}'")
        if doc.get("schemaVersion") != "brain_handoff.v1":
            errs.append("schemaVersion: must equal 'brain_handoff.v1'")
        pl = doc.get("policyLocks") or {}
        for k in HARD_POLICY_LOCKS:
            if pl.get(k) is not False:
                errs.append(f"policyLocks/{k}: must be false")
        return errs


def validate_style_pick(pick: dict[str, Any], manifest: dict[str, Any], label: str) -> list[str]:
    errs: list[str] = []
    eng = str(pick.get("engine") or "").strip()
    sid = str(pick.get("styleId") or "").strip()
    key = f"{eng}/{sid}"
    idx = {str(e["key"]): e for e in (manifest.get("entries") or [])}
    entry = idx.get(key)
    if entry is None:
        return [f"{label}: unknown style '{key}' (not in 1,087 style_picker_manifest.json)"]
    if not entry.get("antiBoxSafe", True):
        errs.append(f"{label}: style '{key}' violates anti-box law")
    if entry.get("needsPresenterMedia") and not bool(pick.get("hasPresenterMedia")):
        errs.append(f"{label}: style '{key}' requires presenter --media (set hasPresenterMedia=true or pick standalone style)")
    req_imgs = int(entry.get("requiredImages") or 0)
    if req_imgs > 0 and int(pick.get("providedImages") or 0) < req_imgs:
        errs.append(f"{label}: style '{key}' requires {req_imgs} image(s) (provided={int(pick.get('providedImages') or 0)})")
    if entry.get("requiresWebGpu") and not bool(pick.get("allowWebGpu")):
        errs.append(f"{label}: style '{key}' requires WebGPU opt-in (allowWebGpu=true)")
    return errs


def validate_cinema_spec(spec: dict[str, Any], label: str = "mindPlan.cinemaSpec") -> list[str]:
    errs: list[str] = []
    lut = str(spec.get("lutCube") or "none").strip()
    if lut and lut.lower() != "none":
        p1 = LUTS_DIR / (lut if lut.endswith(".cube") else f"{lut}.cube")
        if not (p1.is_file() or Path(lut).is_file()):
            errs.append(f"{label}: lutCube '{lut}' not found in assets/luts/")
    hal = spec.get("halation") or {}
    if isinstance(hal, dict):
        if float(hal.get("strength", 0.0)) > 0.18:
            errs.append(f"{label}: halation.strength > 0.18 ceiling")
        if hal.get("enabled") is True:
            look = str(spec.get("lookProfile") or "")
            if look in HALATION_BANNED_LOOKS and not spec.get("halationOverrideReason"):
                errs.append(f"{label}: halation.enabled=true is banned on '{look}' (cyan/glass/cleanroom guard)")
    atm = spec.get("atmosphere") or {}
    if isinstance(atm, dict) and atm.get("fog") is True:
        env_cls = str(atm.get("environmentClass") or "")
        if env_cls in ZERO_FOG_ENVS:
            errs.append(f"{label}: atmosphere.fog=true is forbidden in '{env_cls}'")
    return errs


def validate_handoff_v2(doc: dict[str, Any], schema_path: Path | None = None) -> list[str]:
    """Validate additive anti-slideshow `brain_handoff.v2` micro-beat contract (L122).

    Enforces 2.0-5.5s beats, zero `platePrompt` baked-physics bait, non-empty
    `animatedEntities`, `enginePolicy.scratchHtmlAllowed=false`, and <=20% plate-only cap.
    Leaves `brain_handoff.v1` untouched for full backward compatibility.
    """
    sp = schema_path or (SCHEMA_PATH.parent / "brain_handoff_v2.schema.json")
    errs = validate_schema(doc, sp)
    pol = doc.get("enginePolicy") or {}
    if pol.get("scratchHtmlAllowed") is not False:
        errs.append("enginePolicy.scratchHtmlAllowed must be false")
    if pol.get("heroPlatePromptAllowed") is not False:
        errs.append("enginePolicy.heroPlatePromptAllowed must be false")
    if float(pol.get("maxPlateOnlyRatio", 1.0)) > 0.20:
        errs.append("enginePolicy.maxPlateOnlyRatio must be <= 0.20")
    max_beat = min(5.5, float(pol.get("maxBeatSec", 4.0)))
    beats = doc.get("beats") or []
    for idx, b in enumerate(beats):
        if not isinstance(b, dict):
            continue
        if "platePrompt" in b:
            errs.append(f"beats[{idx}].platePrompt forbidden in v2 (use heroAssets3d or backdropPlatePrompt)")
        if not (b.get("animatedEntities") or []):
            errs.append(f"beats[{idx}].animatedEntities must be non-empty")
        if float(b.get("durationSec", 0.0)) > max_beat + 0.01:
            errs.append(f"beats[{idx}].durationSec {b.get('durationSec')} > maxBeatSec {max_beat}")
        sm = str(b.get("sceneMode") or "")
        if sm in ("pure_3d_glb_physics", "3d_procedural_macro") and not (b.get("heroAssets3d") or []):
            errs.append(f"beats[{idx}].heroAssets3d required for sceneMode='{sm}'")
    return errs


def validate_handoff(doc: dict[str, Any], manifest: dict[str, Any] | None = None) -> list[str]:
    errs = validate_schema(doc)
    pl = doc.get("policyLocks") or {}
    for k, expected in HARD_POLICY_LOCKS.items():
        if pl.get(k) is not expected:
            errs.append(f"policyLocks.{k} must be {expected!r}")
    mp = doc.get("mindPlan")
    if isinstance(mp, dict):
        if str(mp.get("captionPreset") or "") in BANNED_CAPTIONS:
            errs.append(f"mindPlan.captionPreset '{mp.get('captionPreset')}' is permanently banned (box/pill).")
        if isinstance(mp.get("cinemaSpec"), dict):
            errs.extend(validate_cinema_spec(mp["cinemaSpec"], "mindPlan.cinemaSpec"))
        man = manifest or load_style_manifest()
        ps = mp.get("primaryStyle") or {}
        if isinstance(ps, dict):
            errs.extend(validate_style_pick(ps, man, "mindPlan.primaryStyle"))
        for idx, w in enumerate(mp.get("worlds") or []):
            if isinstance(w, dict) and isinstance(w.get("stylePick"), dict):
                errs.extend(validate_style_pick(w["stylePick"], man, f"mindPlan.worlds[{idx}].stylePick"))
            if isinstance(w, dict) and isinstance(w.get("cinemaSpec"), dict):
                errs.extend(validate_cinema_spec(w["cinemaSpec"], f"mindPlan.worlds[{idx}].cinemaSpec"))
    return errs


def pick_top_styles(topic: str, manifest: dict[str, Any], top_k: int = 25) -> list[dict[str, Any]]:
    """Rank compact runnable entries across ALL 9 engines for token-efficient Mind briefs."""
    toks = {t for t in "".join(c if c.isalnum() else " " for c in topic.lower()).split() if len(t) >= 3}
    scored: list[tuple[int, dict[str, Any]]] = []
    for e in manifest.get("entries") or []:
        if not e.get("autoRoutable", False):
            continue
        kws = set(e.get("keywords") or [])
        id_toks = set(str(e.get("id") or "").lower().replace("-", " ").split())
        hits = len(toks & (kws | id_toks)) * 3
        if e.get("engine") == "remotion-v9":
            hits += 1
        scored.append((hits, e))
    scored.sort(key=lambda x: (-x[0], str(x[1].get("engine")), str(x[1].get("id"))))
    # Ensure diversity across engines inside top_k
    out: list[dict[str, Any]] = []
    per_eng: dict[str, int] = {}
    for _, e in scored:
        eng = str(e.get("engine"))
        if per_eng.get(eng, 0) >= 6:
            continue
        out.append({
            "key": e["key"],
            "engine": eng,
            "id": e["id"],
            "compute": e["compute"],
            "role": e["role"],
            "needsCustomSource": e["needsCustomSource"],
        })
        per_eng[eng] = per_eng.get(eng, 0) + 1
        if len(out) >= top_k:
            break
    return out


def _recent_taste_lines(limit: int = 6) -> list[str]:
    if not TASTE_LOG_PATH.is_file():
        return []
    rows = [json.loads(ln) for ln in TASTE_LOG_PATH.read_text(encoding="utf-8", errors="ignore").splitlines() if ln.strip()]
    return [f"[{r.get('verdict', '?')}] {r.get('note', '')}" for r in rows[-limit:]]


def export_brief(
    episode_dir: Path,
    topic: str,
    *,
    channel: str = "medical_zach_3d",
    lang: str = "hinglish",
    aspect: str = "9:16",
    target_sec: float = 30.0,
    mind_source: str = "gemini_neon_high",
) -> tuple[Path, dict[str, Any]]:
    manifest = load_style_manifest()
    relay_tag = f"ep-relay-{episode_dir.name}-{uuid.uuid4().hex[:8]}"
    doc: dict[str, Any] = {
        "schemaVersion": "brain_handoff.v1",
        "episodeId": episode_dir.name,
        "mindSource": mind_source,
        "state": "BRIEF_READY",
        "benchmarkFloor": "heart_30s_imax_hybrid",
        "policyLocks": dict(HARD_POLICY_LOCKS),
        "brief": {
            "topic": topic,
            "channel": channel,
            "lang": lang,
            "aspect": aspect,
            "targetSec": float(target_sec),
            "relayTag": relay_tag,
        },
    }
    ledger_p = episode_dir / "claim_ledger.json"
    verified_claims_brief: list[dict[str, Any]] = []
    if ledger_p.is_file():
        import claim_gate  # type: ignore

        ledger_obj = load_json(ledger_p)
        doc["researchSummary"] = claim_gate.summarize_ledger(ledger_obj, ledger_path=ledger_p, niche=channel)
        verified_claims_brief = [
            {"id": c.get("id"), "text": str(c.get("text") or "")[:120], "value": c.get("value", "")}
            for c in (ledger_obj.get("claims") or [])[:12]
        ]

    errs = validate_schema(doc)
    if errs:
        raise ValueError(f"Brief schema invalid: {errs}")
    out_p = episode_dir / "plan" / "brain_handoff.v1.json"
    atomic_write_json(out_p, doc)
    packet = {
        "episodeId": episode_dir.name,
        "state": "BRIEF_READY",
        "brief": doc["brief"],
        "policyLocks": doc["policyLocks"],
        "engineCapabilities": {k: {fk: v[fk] for fk in ("count", "autoRoutable", "compute", "customSource", "role")} for k, v in (manifest.get("engines") or {}).items()},
        "top25CandidateStyles": pick_top_styles(topic, manifest, top_k=25),
        "verifiedClaims": verified_claims_brief,
        "recentTasteVerdicts": _recent_taste_lines(),
        "requiredReplyKey": "mindPlan",
    }
    return out_p, packet


def import_mind_plan(episode_dir: Path, raw_mind: str | dict[str, Any], *, strict_script: bool = False) -> dict[str, Any]:
    handoff_p = episode_dir / "plan" / "brain_handoff.v1.json"
    if not handoff_p.is_file():
        raise FileNotFoundError(f"Missing {handoff_p}. Run export-brief first.")
    doc = load_json(handoff_p)
    parsed = raw_mind if isinstance(raw_mind, dict) else _extract_json_object(raw_mind)
    mind_plan = parsed["mindPlan"] if "mindPlan" in parsed and isinstance(parsed["mindPlan"], dict) else parsed
    doc["mindPlan"] = mind_plan
    doc["state"] = "MIND_PLANNED"
    errs = validate_handoff(doc)
    if errs:
        raise ValueError("MIND_PLAN_REJECTED:\n  - " + "\n  - ".join(errs))

    import ad_safety_gate  # type: ignore
    import claim_gate  # type: ignore
    import script_audit_v9  # type: ignore

    audit = script_audit_v9.audit_handoff(doc)
    doc["scriptAudit"] = audit
    script_errs = list(audit.get("blockers") or [])
    if strict_script and (int(audit.get("hookScore", 0)) < 60 or int(audit.get("score100", 0)) < 65):
        script_errs.append(f"strict_script_gate:hook={audit.get('hookScore')},score={audit.get('score100')}")
    if script_errs:
        raise ValueError("MIND_SCRIPT_REJECTED:\n  - " + "\n  - ".join(script_errs))

    # Stage #02 Research/Safety pre-quota binding (medical misinfo + optional claim_ledger.json check)
    synth_ep = {
        "title": str(mind_plan.get("winningConcept") or ""),
        "niche": str((doc.get("brief") or {}).get("channel") or ""),
        "beats": [
            {"id": w.get("worldKey", f"w{i}"), "narration": str(w.get("spokenLine") or ""), "durationSec": 4.0}
            for i, w in enumerate(mind_plan.get("worlds") or [])
        ],
    }
    ledger_p = episode_dir / "claim_ledger.json"
    ledger_obj = load_json(ledger_p) if ledger_p.is_file() else None
    ad_errs, ad_warns = ad_safety_gate.validate_ad_safety_detailed(
        synth_ep, packaging=None, ledger=ledger_obj, require_medical_disclaimer=False
    )
    if ledger_obj is not None:
        rsum = claim_gate.summarize_ledger(ledger_obj, ledger_path=ledger_p, niche=synth_ep["niche"])
        rsum["adSafetyStatus"] = "FAIL" if ad_errs else "PASS"
        rsum["warnings"] = ad_warns[:10]
        doc["researchSummary"] = rsum
        if rsum["claimGateStatus"] == "FAIL":
            raise ValueError("MIND_CLAIMS_REJECTED:\n  - " + "\n  - ".join(rsum["errors"]))
    else:
        doc["researchSummary"] = {
            "ledgerPath": "claim_ledger.json",
            "ledgerSha256": "",
            "totalClaims": 0,
            "crossVerifiedCount": 0,
            "distinctDomains": 0,
            "medicalYmyl": synth_ep["niche"] == "medical_zach_3d",
            "sebiFinanceCheck": "PASS",
            "claimGateStatus": "SKIPPED_NO_LEDGER",
            "adSafetyStatus": "FAIL" if ad_errs else "PASS",
            "warnings": ad_warns[:10],
            "errors": ad_errs[:10],
        }
    if ad_errs:
        raise ValueError("MIND_SAFETY_REJECTED:\n  - " + "\n  - ".join(ad_errs))

    atomic_write_json(handoff_p, doc)
    return doc


def _plate_to_layer_type(plate_or_mesh: str) -> str:
    low = plate_or_mesh.lower()
    if any(k in low for k in ("ribcage", "humanatlas", "cc0", "glb", "3d", "tunnel")):
        return "real_3d_cutaway"
    return "25d_cutout_plate"


def _module_from_style(pick: dict[str, Any]) -> str:
    if pick.get("engine") == "remotion-v9":
        return str(pick.get("styleId") or "AnatomyXRay3D")
    return "GsapMotionStage" if pick.get("engine") in {"hyperframes", "skillry-motion"} else "DepthParallaxMesh3D"


def compile_from_audio_clock(episode_dir: Path) -> dict[str, Any]:
    """Deterministically compile Mind plan + real `audio_timeline.json` into locked artifacts."""
    handoff_p = episode_dir / "plan" / "brain_handoff.v1.json"
    audio_tl_p = episode_dir / "plan" / "audio_timeline.json"
    if not handoff_p.is_file():
        raise FileNotFoundError(f"Missing {handoff_p}")
    if not audio_tl_p.is_file():
        raise FileNotFoundError(f"AUDIO_CLOCK_LOCK: Missing {audio_tl_p}. Run Cloud Prep first.")

    doc = load_json(handoff_p)
    errs = validate_handoff(doc)
    if errs:
        raise ValueError("HANDOFF_INVALID:\n  - " + "\n  - ".join(errs))
    mp = doc.get("mindPlan")
    if not isinstance(mp, dict) or not (mp.get("worlds") or []):
        raise ValueError("Missing mindPlan.worlds — run import-mind first.")

    audio_tl = load_json(audio_tl_p)
    total_dur = max(1.0, float(audio_tl.get("duration_sec") or doc["brief"]["targetSec"]))
    worlds: list[dict[str, Any]] = list(mp["worlds"])
    word_weights = [max(1, len(str(w.get("spokenLine") or "").split())) for w in worlds]
    w_sum = float(sum(word_weights))

    # Map worlds onto exact measured total_dur (zero blind guessing!)
    t_cursor = 0.0
    shots: list[dict[str, Any]] = []
    beats: list[dict[str, Any]] = []
    vb_shots: list[dict[str, Any]] = []
    ch_cfg = load_channel_config(str(doc["brief"].get("channel") or "main"))
    is_vert = doc["brief"].get("aspect") == "9:16"

    for idx, w in enumerate(worlds):
        dur = round(total_dur - t_cursor, 3) if idx == len(worlds) - 1 else round(max(1.2, total_dur * (word_weights[idx] / w_sum)), 3)
        start_s = round(t_cursor, 3)
        end_s = round(t_cursor + dur, 3)
        t_cursor = end_s
        spick = w["stylePick"]
        mod = _module_from_style(spick)
        layer_type = _plate_to_layer_type(str(w.get("plateOrMesh") or ""))

        shots.append({
            "shot_id": f"s{idx + 1:02d}",
            "world_key": w["worldKey"],
            "start_sec": start_s,
            "end_sec": end_s,
            "plate_or_mesh": w["plateOrMesh"],
            "camera_motivation": w["cameraMotivation"],
            "lighting_spec": w["lightingSpec"],
            "style_pick": spick,
        })
        vb_shots.append({
            "id": f"s{idx + 1:02d}",
            "worldKey": w["worldKey"],
            "spokenNoun": w["spokenNounAnchor"],
            "narration": w["spokenLine"],
            "layerType": layer_type,
            "heroProp": w["plateOrMesh"],
            "cameraMove": w["cameraMotivation"],
            "lighting": w["lightingSpec"],
            "palette": {"name": f"world_{idx + 1}_{w['worldKey']}", "bg": "#080D14", "accent": "#7DD3FC"},
            "boundSkills": ["zack-d-3d-cinema", "motion-art-direction"],
        })
        beats.append({
            "id": f"b{idx + 1:03d}",
            "durationSec": dur,
            "visualModule": mod,
            "motionCurve": "GLIDE" if idx % 2 == 0 else "SNAP_SETTLE",
            "enterFrames": 10,
            "hostMode": "NONE",
            "hostPose": "neutral_explain",
            "cameraMode": "push_in" if idx % 2 == 0 else "orbit_dive",
            "lightingMode": "rack_focus_dof",
            "transitionType": "cut_the_curve",
            "bgmStem": "bgm_tension.mp3" if mp["audioPreset"] == "dark_glass" else "bgm_calm.mp3",
            "sfxCues": [{"cue": "sub_drop" if idx == 0 else "whoosh", "offsetSec": 0.0, "pan": 0.0}],
            "tensionPeak": idx == len(worlds) - 1,
            "narration": w["spokenLine"],
            "displayText": w["spokenLine"],
            "ttsPhoneticText": str(w.get("ttsSpokenText") or w["spokenLine"]),
            "typography": {
                "headline": w["spokenNounAnchor"],
                "preset": mp["captionPreset"],
                "letterSpacing": 0,
                "lineHeight": 1.38,
            },
            "visualData": {
                "worldKey": w["worldKey"],
                "renderEngine": spick["engine"],
                "engineStyleId": spick["styleId"],
                "plateOrMesh": w["plateOrMesh"],
                "bridgeOut": w.get("bridgeOut") or {},
                "cameraMotivation": w["cameraMotivation"],
                "lightingSpec": w["lightingSpec"],
            },
        })

    vision_board: dict[str, Any] = {
        "schemaVersion": "vision_board.v3",
        "slug": doc["episodeId"],
        "topic": doc["brief"]["topic"],
        "archetype": "hybrid_imax_no_ai",
        "aiVideoAllowed": False,
        "blenderAllowed": False,
        "captionPreset": mp["captionPreset"],
        "distinctWorlds": len({w["worldKey"] for w in worlds}),
        "uncovered_spoken_nouns": [],
        "shots": vb_shots,
    }
    vb_errs, vb_warns = validate_vision_board(vision_board)
    shot_plan: dict[str, Any] = {
        "schemaVersion": "shot_plan.v1",
        "episode_id": doc["episodeId"],
        "orchestrator": "brain_handoff.v1",
        "ai_video_allowed": False,
        "blender_allowed": False,
        "caption_policy": {
            "box_or_pill_allowed": False,
            "preset": mp["captionPreset"],
        },
        "compute_target": mp["computeSpine"],
        "audio_preset": mp["audioPreset"],
        "caption_preset": mp["captionPreset"],
        "cinema_spec": mp.get("cinemaSpec") or {},
        "hdr_post_applied": bool((mp.get("cinemaSpec") or {}).get("enableV103", mp["computeSpine"] == "colab_t4_stage_engine")),
        "benchmark_floor": doc["benchmarkFloor"],
        "shots": shots,
    }
    ep_json: dict[str, Any] = {
        "schemaVersion": "v9.0",
        "slug": doc["episodeId"],
        "title": doc["brief"]["topic"],
        "niche": doc["brief"]["channel"],
        "language": doc["brief"]["lang"],
        "platforms": ["youtube_shorts"] if is_vert else ["youtube_long"],
        "mode": "shorts-9x16" if is_vert else "pilot",
        "fps": 30,
        "renderMode": "hybrid",
        "orchestrator": "brain_handoff.v1",
        "userApprovedLock": True,
        "formatPack": ch_cfg.get("formatPack", "omni-neutral-16x9"),
        "captionPreset": mp["captionPreset"],
        "channelPalette": ch_cfg.get("palette"),
        "postProcessing": {
            "lookProfile": mp["lookProfile"],
            "toneMapping": "agx_punchy",
            "audioPreset": mp["audioPreset"],
            "alreadyGrained": mp["computeSpine"] == "colab_t4_stage_engine",
            "gradeMode": "skip" if mp["computeSpine"] == "colab_t4_stage_engine" else "subtle",
            "n8ao": True,
            "bloom": True,
            "agx": True,
        },
        "beats": beats,
    }

    plan_dir = episode_dir / "plan"
    atomic_write_json(plan_dir / "vision_board.json", vision_board)
    atomic_write_json(plan_dir / "shot_plan.json", shot_plan)
    atomic_write_json(episode_dir / "episode.v9.json", ep_json)
    render_plan = build_hybrid_render_plan(
        ep_json,
        mode="hybrid",
        width=1080 if is_vert else 1920,
        height=1920 if is_vert else 1080,
        episode_dir=episode_dir,
    )
    atomic_write_json(episode_dir / "render_plan.json", render_plan)

    doc["harnessAudio"] = {
        "audioTimelinePath": "plan/audio_timeline.json",
        "sha256": _sha256_file(audio_tl_p),
        "durationSec": round(total_dur, 3),
        "aligner": str(audio_tl.get("aligner") or "unknown"),
    }
    doc["state"] = "AUDIO_LOCKED"
    atomic_write_json(handoff_p, doc)
    return {
        "ok": True,
        "state": doc["state"],
        "durationSec": round(total_dur, 3),
        "shots": len(shots),
        "visionBoardErrors": vb_errs,
        "visionBoardWarnings": vb_warns,
    }


def import_critique(episode_dir: Path, raw_critique: str | dict[str, Any], *, mint: bool = True) -> dict[str, Any]:
    handoff_p = episode_dir / "plan" / "brain_handoff.v1.json"
    doc = load_json(handoff_p)
    parsed = raw_critique if isinstance(raw_critique, dict) else _extract_json_object(raw_critique)
    crit = parsed["mindCritique"] if "mindCritique" in parsed and isinstance(parsed["mindCritique"], dict) else parsed
    verdict = str(crit.get("verdict") or "")
    if verdict not in {"APPROVE_FOR_TICKET", "SURGICAL_REVISE", "HARD_ROLLBACK"}:
        raise ValueError(f"Invalid mindCritique.verdict: {verdict!r}")

    worlds_verdict: dict[str, Any] = crit.get("worlds") or {}
    if verdict == "APPROVE_FOR_TICKET":
        if not worlds_verdict:
            raise ValueError("APPROVE_FOR_TICKET requires per-world scores in mindCritique.worlds.")
        for wk, wv in worlds_verdict.items():
            axes = wv.get("axes") or {}
            if float(axes.get("anti_box_anti_cartoon", 0.0)) < 9.0:
                raise ValueError(f"World '{wk}' failed anti_box_anti_cartoon >= 9.0")
            if float(axes.get("photoreal_organ_coherence", 0.0)) < 8.5:
                raise ValueError(f"World '{wk}' failed photoreal_organ_coherence >= 8.5")
            for ak, av in axes.items():
                if float(av) < 7.5:
                    raise ValueError(f"World '{wk}' axis '{ak}'={av} < 7.5 floor")

    doc["mindCritique"] = crit
    qa_dir = episode_dir / "qa"
    qa_dir.mkdir(parents=True, exist_ok=True)
    atomic_write_json(qa_dir / "stills_verdict.json", {"worlds": worlds_verdict, "verdict": verdict})

    if verdict == "HARD_ROLLBACK":
        doc["state"] = "ROLLED_BACK"
    elif verdict == "APPROVE_FOR_TICKET":
        atomic_write_json(episode_dir / "plan" / "stills_approved.json", {"approved": True, "source": "brain_handoff.v1"})
        doc["state"] = "MIND_APPROVED"
        if mint:
            from ticket_mint import mint_ticket

            tk_p = mint_ticket(episode_dir)
            tk = load_json(tk_p)
            doc["ticket"] = {"path": "plan/render_ticket.json", "hmacSha256": str(tk.get("hmac_sha256") or "")}
            doc["state"] = "TICKETED"
    else:
        doc["state"] = "STILLS_READY"

    atomic_write_json(handoff_p, doc)
    return doc


def next_prompt_for_state(doc: dict[str, Any]) -> str:
    st = doc.get("state")
    eid = doc.get("episodeId")
    if st == "BRIEF_READY":
        return f"Return JSON `{{\"mindPlan\": ...}}` for '{eid}' choosing valid (engine, styleId) picks from top25CandidateStyles (>=4 distinct worlds, zero boxes/AI video/Blender)."
    if st == "MIND_PLANNED":
        return "Harness action: dispatch `.github/workflows/prep-cloud.yml` (zero phone load), then run `factory.py handoff compile`."
    if st == "AUDIO_LOCKED":
        return "Harness action: render 1 hero still per world on Colab T4 / GH Cloud (`--mode stills-multi`), run `vlm_art_critic.py`, then ask Mind for `mindCritique`."
    if st == "STILLS_READY":
        return f"Inspect hero stills for '{eid}' vs heart_30s_imax_hybrid.mp4 and return JSON `{{\"mindCritique\": {{\"verdict\": \"APPROVE_FOR_TICKET|SURGICAL_REVISE|HARD_ROLLBACK\", \"worlds\": ...}}}}`."
    if st == "MIND_APPROVED":
        return "Harness action: run `factory.py ticket mint --episode-dir episodes/<slug>`."
    if st == "TICKETED":
        return "Harness action: dispatch ticketed Colab T4 (`--ticket`) or GH `v9-factory.yml` (`--require-ticket`)."
    return f"State '{st}' — inspect plan/brain_handoff.v1.json."


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Single-spine Mind↔Harness handoff controller (v10.2).")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_ex = sub.add_parser("export-brief")
    p_ex.add_argument("--episode-dir", type=Path, required=True)
    p_ex.add_argument("--topic", required=True)
    p_ex.add_argument("--channel", default="medical_zach_3d")
    p_ex.add_argument("--lang", default="hinglish")
    p_ex.add_argument("--aspect", choices=["9:16", "16:9", "1:1"], default="9:16")
    p_ex.add_argument("--target-sec", type=float, default=30.0)
    p_ex.add_argument("--mind-source", choices=["gemini_neon_high", "gemini_api_8key", "manual"], default="gemini_neon_high")

    p_im = sub.add_parser("import-mind")
    p_im.add_argument("--episode-dir", type=Path, required=True)
    p_im.add_argument("--input", type=Path, required=True)
    p_im.add_argument("--strict-script", action="store_true")

    p_cp = sub.add_parser("compile")
    p_cp.add_argument("--episode-dir", type=Path, required=True)

    p_ic = sub.add_parser("import-critique")
    p_ic.add_argument("--episode-dir", type=Path, required=True)
    p_ic.add_argument("--input", type=Path, required=True)
    p_ic.add_argument("--no-mint", action="store_true")

    for name in ("validate", "status", "next-prompt"):
        sp = sub.add_parser(name)
        sp.add_argument("--episode-dir", type=Path, required=True)

    ns = ap.parse_args(argv)
    if ns.cmd == "export-brief":
        out_p, pkt = export_brief(
            ns.episode_dir, ns.topic, channel=ns.channel, lang=ns.lang,
            aspect=ns.aspect, target_sec=ns.target_sec, mind_source=ns.mind_source,
        )
        print(json.dumps({"ok": True, "handoff": str(out_p), "packet": pkt}, ensure_ascii=False, indent=2))
        return 0
    if ns.cmd == "import-mind":
        doc = import_mind_plan(ns.episode_dir, ns.input.read_text(encoding="utf-8"), strict_script=ns.strict_script)
        print(json.dumps({
            "ok": True,
            "state": doc["state"],
            "worlds": len(doc["mindPlan"]["worlds"]),
            "scriptVerdict": (doc.get("scriptAudit") or {}).get("verdict"),
            "scriptScore100": (doc.get("scriptAudit") or {}).get("score100"),
        }, indent=2))
        return 0
    if ns.cmd == "compile":
        print(json.dumps(compile_from_audio_clock(ns.episode_dir), indent=2))
        return 0
    if ns.cmd == "import-critique":
        doc = import_critique(ns.episode_dir, ns.input.read_text(encoding="utf-8"), mint=not ns.no_mint)
        print(json.dumps({"ok": True, "state": doc["state"], "ticket": doc.get("ticket")}, indent=2))
        return 0

    hp = ns.episode_dir / "plan" / "brain_handoff.v1.json"
    if not hp.is_file():
        print(f"ERROR: Missing {hp}", file=sys.stderr)
        return 2
    doc = load_json(hp)
    if ns.cmd == "validate":
        errs = validate_handoff(doc)
        if errs:
            print("HANDOFF INVALID:\n  - " + "\n  - ".join(errs), file=sys.stderr)
            return 1
        print("HANDOFF VALID")
        return 0
    if ns.cmd == "status":
        print(json.dumps({
            "episodeId": doc.get("episodeId"),
            "state": doc.get("state"),
            "mindSource": doc.get("mindSource"),
            "worlds": len((doc.get("mindPlan") or {}).get("worlds") or []),
            "hasTicket": bool((doc.get("ticket") or {}).get("hmacSha256")),
        }, indent=2))
        return 0
    if ns.cmd == "next-prompt":
        print(next_prompt_for_state(doc))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
