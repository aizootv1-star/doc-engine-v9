#!/usr/bin/env python3
"""Pre-Production Director Vision Board (`pipeline/vision_board_v9.py`).

Enforces creative & visual direction BEFORE any scene code is written:
- Loads `config/VIRAL_REEL_DNA.json` (21 measured viral reels + 3 archetypes + 3D cinema laws + skill matrix).
- Scans actual installed skills in `~/.agents/skills/` so real skills are bound to EVERY shot.
- Automatically mixes **2.5D After-Effects cutout shots** with **real 3D inside-body/mechanism cutaways**
  (`hybrid_25d_plus_3d_inside_body`) whenever narration enters internal anatomy/physics/engineering.
- Strictly blocks lazy failures: repeated consecutive palette/prop, boxed HUD words, missing camera
  motivation, missing 3D cutaway share, or unbound skills.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
from pathlib import Path
from typing import Any

from v9_common import CONFIG_DIR, PROJECT_ROOT, atomic_write_json, load_json

DNA_PATH = CONFIG_DIR / "VIRAL_REEL_DNA.json"
ZACK_DNA_PATH = CONFIG_DIR / "ZACK_D_3D_DNA.json"
USER_SKILLS_DIR = Path.home() / ".agents" / "skills"


def _match_scale_band(text: str, zack_dna: dict[str, Any], fallback_topic: str = "") -> dict[str, Any]:
    for candidate in (text or "", fallback_topic or ""):
        low = candidate.lower()
        if not low:
            continue
        for band in zack_dna.get("scaleLadder") or []:
            for kw in band.get("keywords") or []:
                if kw.lower() in low:
                    return band
    for band in zack_dna.get("scaleLadder") or []:
        if band.get("id") == "inside_body_anatomy":
            return band
    return {"id": "inside_body_anatomy", "lightingPreset": "overcast_cinema_zack", "cameraMove": "orbit-dive straight into cross-section cavity", "illustrationBadge": True}

INSIDE_3D_RE = re.compile(
    r"\b(inside|inner|valve|artery|vein|blood|rbc|vessel|nerve|spine|brain|neuron|cell|dna|muscle|"
    r"fiber|gut|protozoa|circuit|silicon|wafer|chip|engine|piston|gear|cross[- ]?section|cutaway|"
    r"tunnel|underground|root|node|chamber|andar|nas|khoon|dimaag|dil|dhadkan|हड्डी|दिमाग|दिल|नस|खून|कोशिका)\b",
    re.I,
)
BANNED_HUD_WORDS_RE = re.compile(
    r"\b(stat pill|kpi card|rounded box|dashboard box|hud panel|badge card|"
    r"subtitle box|caption box|caption pill|glass box caption|opaque card|"
    r"cartoon capsule|plastic human|capsulegeometry|hormozi[_ ]pop|raw ct blob|pink potato)\b",
    re.I,
)

NO_AI_VIDEO_DEFAULT = True

BANNED_CAPTION_PRESETS = frozenset({
    "hormozi_pop", "boxed_pill", "card_caption",
    "high_contrast_pill", "high_contrast_dark_pill_facc15",
    "clean_pill", "pill_caption", "editorial_strip",
})

HALATION_BANNED_PROFILES = frozenset({
    "dark_liquid_glass", "light_glass_interrupt", "semiconductor_noir",
    "hardware_gallery_light", "clean_science_editorial", "medical_clinical_3d",
    "ocean_subsea_geo", "finance_saas_editorial", "stylized_cartoon_clay",
})

FOG_BANNED_ENV_CLASSES = frozenset({"vacuum_space", "cleanroom_iso1", "macro_tabletop"})

BANNED_LAYER_TYPES = frozenset({"raw_ct_opaque_organ_hero", "capsule_human", "plastic_capsule"})


def validate_cinema_spec(spec: dict[str, Any] | None, shot_id: str = "?") -> list[str]:
    """Validate v10.3 per-shot optics, halation, fog & DRT physics invariants."""
    if not isinstance(spec, dict) or not spec:
        return []
    errs: list[str] = []
    focal = spec.get("focalMm")
    if focal is not None and not (18.0 <= float(focal) <= 200.0):
        errs.append(f"{shot_id}: cinemaSpec.focalMm={focal} outside [18, 200]")
    fstop = spec.get("fStop")
    if fstop is not None and not (1.2 <= float(fstop) <= 16.0):
        errs.append(f"{shot_id}: cinemaSpec.fStop={fstop} outside [1.2, 16.0]")
    drt = spec.get("drtMode")
    if drt is not None and drt not in {"agx_punchy", "pbr_neutral"}:
        errs.append(f"{shot_id}: cinemaSpec.drtMode='{drt}' invalid")
    hal = spec.get("halation") or {}
    if isinstance(hal, dict):
        strength = float(hal.get("strength") or 0.0)
        if strength > 0.18:
            errs.append(f"{shot_id}: cinemaSpec.halation.strength={strength} > 0.18 cap")
        lp = str(spec.get("lookProfile") or "")
        if bool(hal.get("enabled")) and lp in HALATION_BANNED_PROFILES and not str(spec.get("halationOverrideReason") or "").strip():
            errs.append(f"{shot_id}: cinemaSpec.halation forbidden on profile '{lp}' without halationOverrideReason")
    atmo = spec.get("atmosphere") or {}
    if isinstance(atmo, dict):
        env_cls = str(atmo.get("environmentClass") or "")
        if bool(atmo.get("fog")) and env_cls in FOG_BANNED_ENV_CLASSES:
            errs.append(f"{shot_id}: cinemaSpec.atmosphere.fog=True forbidden in environmentClass='{env_cls}'")
    return errs


NOUN_WORLD_RULES = (
    (re.compile(r"\bbrain\b|दिमाग़?", re.I), ("brain", "vagus", "torso", "neural", "telemetry", "दिमाग", "dimaag")),
    (re.compile(r"\bheart\b|दिल|हृदय", re.I), ("heart", "myocard", "cardiac", "ventric", "surgeon", "aorta", "dil", "दिल")),
    (re.compile(r"\bnerve\b|vagus|नस", re.I), ("nerve", "vagus", "tether", "spinal", "signal", "नस")),
    (re.compile(r"\bsa\s*node\b|बिजलीघर|करंट|electric|spark|pulse", re.I), ("sa", "node", "starburst", "purkinje", "spark", "electric", "current", "करंट", "बिजली")),
    (re.compile(r"\bblood\b|\brbc\b|\bartery\b|\baorta\b|महाधमनी|ख़ून|खून", re.I), ("artery", "aorta", "lumen", "tunnel", "rbc", "blood", "vessel", "खून", "महाधमनी")),
    (re.compile(r"\bicu\b|hospital|monitor|ecg|अस्पताल", re.I), ("icu", "monitor", "ecg", "qrs", "hospital", "bedside", "अस्पताल")),
    (re.compile(r"\bmuscle\b|contract|मांसपेशी|सिकुड़", re.I), ("muscle", "myocard", "ct", "s0690", "contract", "cutaway", "ribcage", "मांसपेशी")),
    # Multi-domain coverage rules (geopolitics, finance, tech, space/aviation, crime/law)
    (re.compile(r"\b(ocean|sea|cable|ship|tanker|hormuz)\b|समुद्र", re.I), ("ocean", "sea", "cable", "subsea", "tanker", "ship", "globe", "hormuz", "port", "समुद्र")),
    (re.compile(r"\b(upi|bank|money|tax|rupee|dollar|bill|receipt)\b|रुपय|पैस|बिल|रसीद", re.I), ("upi", "bank", "phone", "qr", "ledger", "receipt", "bill", "terminal", "vault", "currency", "money")),
    (re.compile(r"\b(chip|silicon|server|code|gpu|ai|model)\b|चिप|सर्वर", re.I), ("chip", "wafer", "silicon", "server", "rack", "ide", "matrix", "circuit", "datacenter", "node")),
    (re.compile(r"\b(rocket|orbit|planet|satellite|plane|wing|jet)\b|अंतरिक्ष|रॉकेट", re.I), ("rocket", "orbit", "satellite", "planet", "space", "wing", "plane", "hangar", "tunnel", "launch")),
    (re.compile(r"\b(court|evidence|vault|file|police|crime)\b|सबूत|तिजोरी", re.I), ("court", "dossier", "desk", "vault", "file", "folder", "evidence", "room", "lock")),
)

DOMAIN_WORLD_HINTS: dict[str, list[str]] = {
    "medical": [
        "vagus_torso_glass",
        "icu_ecg_monitor",
        "macro_wet_heart",
        "sa_node_starburst",
        "ct_ribcage_cutaway_3d",
        "artery_tunnel_rbc_3d",
        "surgical_or_hands",
        "langendorff_glass_rig",
    ],
    "geopolitics": ["globe_chokepoint_orbital", "subsea_cable_trench", "container_port_aerial", "radar_corridor_map", "cargo_deck_macro", "diplomatic_dossier_desk"],
    "finance_business": ["upi_phone_qr_macro", "clearing_ledger_terminal", "thermal_receipt_desk", "bank_vault_glass", "data_race_wall", "rupee_flow_node"],
    "tech_ai": ["silicon_wafer_cleanroom", "server_rack_corridor", "ide_code_cutaway", "gpu_die_macro", "fiber_optic_tunnel", "neural_graph_stage"],
    "space_science": ["launch_pad_wide", "orbital_satellite_earth", "solar_corona_macro", "vacuum_chamber_test", "telemetry_mission_desk", "planet_horizon_limb"],
    "aviation_engineering": ["wind_tunnel_wing", "cockpit_avionics_macro", "turbine_blade_cutaway", "hangar_blueprint_floor", "runway_wide_dolly", "black_box_teardown"],
    "mystery_crime": ["noir_evidence_desk", "vault_corridor_isometric", "redacted_memo_macro", "cctv_floorplan_room", "archive_cabinet_aisle", "interrogation_tungsten_spot"],
}

WORLD_PLATES_HINT = DOMAIN_WORLD_HINTS["medical"]


def _pick_domain_key(topic: str) -> str:
    low = topic.lower()
    for dkey, kw_re in (
        ("medical", r"\b(heart|brain|organ|artery|vagus|blood|cell|lung|kidney|cancer|vaccine|ecg|icu)\b|दिल|दिमाग|खून|कैंसर"),
        ("finance_business", r"\b(upi|bank|tax|gst|rupee|dollar|gdp|stock|nifty|sebi|economy|bill|receipt|payment)\b|रुपय|पैस|बैंक"),
        ("geopolitics", r"\b(hormuz|ocean|subsea|cable|border|tanker|shipping|port|strait|country|war)\b|समुद्र|बंदरगाह"),
        ("tech_ai", r"\b(chip|silicon|ai|llm|gpu|server|code|git|database|algorithm|processor|software)\b|चिप|सर्वर"),
        ("space_science", r"\b(rocket|orbit|space|moon|mars|satellite|gps|planet|atom|quantum|relativity)\b|अंतरिक्ष|रॉकेट"),
        ("aviation_engineering", r"\b(plane|jet|turbine|wing|aircraft|flight|bridge|dam|engine|train)\b|हवाई"),
        ("mystery_crime", r"\b(crime|vault|theft|fraud|scam|evidence|court|mystery|prison|raid)\b|चोरी|तिजोरी|सबूत"),
    ):
        if re.search(kw_re, low, re.I):
            return dkey
    return "tech_ai"

PALETTE_CYCLE = [
    {"name": "midnight_teal", "bg": "#114A59", "accent": "#7DD3FC"},
    {"name": "mustard_paper", "bg": "#CC9C3C", "accent": "#991B1B"},
    {"name": "royal_violet", "bg": "#3C2275", "accent": "#FACC15"},
    {"name": "clinical_teal_wood", "bg": "#1A7578", "accent": "#FDBA74"},
    {"name": "terracotta_crimson", "bg": "#9A321B", "accent": "#FDE047"},
    {"name": "emerald_lab", "bg": "#1B5E42", "accent": "#FDE68A"},
    {"name": "vintage_sepia", "bg": "#6B4C30", "accent": "#38BDF8"},
    {"name": "cobalt_workshop", "bg": "#1D3C78", "accent": "#FB923C"},
]


def discover_installed_skills() -> set[str]:
    if not USER_SKILLS_DIR.is_dir():
        return set()
    return {p.name for p in USER_SKILLS_DIR.iterdir() if p.is_dir() and (p / "SKILL.md").is_file()}


def _bind_skills(role_keys: list[str], dna: dict[str, Any], installed: set[str]) -> list[str]:
    matrix = dna.get("skillRoutingMatrix") or {}
    picked: list[str] = []
    for k in role_keys:
        for s in matrix.get(k, []):
            if (not installed or s in installed) and s not in picked:
                picked.append(s)
    return picked[:6]


def build_offline_vision_board(
    topic: str,
    slug: str,
    *,
    archetype: str = "hybrid_25d_plus_3d_inside_body",
    lines: list[str] | None = None,
    target_sec: float = 60.0,
    no_ai_video: bool = NO_AI_VIDEO_DEFAULT,
) -> dict[str, Any]:
    dna = load_json(DNA_PATH)
    zack_dna = load_json(ZACK_DNA_PATH) if ZACK_DNA_PATH.is_file() else {}
    arch_map = dna.get("archetypes") or {}
    arch = arch_map.get(archetype) or arch_map["hybrid_25d_plus_3d_inside_body"]
    installed = discover_installed_skills()

    if not lines:
        n_shots = max(4, min(16, int(round(target_sec / 3.8))))
        lines = [
            f"{topic} — hook beat {i + 1}" if i == 0 else f"Physical proof inside beat {i + 1}" if i % 2 == 1 else f"Everyday analogy payoff beat {i + 1}"
            for i in range(n_shots)
        ]

    shot_dur = round(target_sec / max(1, len(lines)), 2)
    domain_key = _pick_domain_key(topic)
    domain_worlds = DOMAIN_WORLD_HINTS.get(domain_key) or DOMAIN_WORLD_HINTS["tech_ai"]
    shots: list[dict[str, Any]] = []
    for i, text in enumerate(lines):
        pal = PALETTE_CYCLE[i % len(PALETTE_CYCLE)]
        band = _match_scale_band(text, zack_dna, fallback_topic=topic)
        wants_3d = archetype == "pure_3d_continuous_pov" or (
            archetype == "hybrid_25d_plus_3d_inside_body" and (bool(INSIDE_3D_RE.search(text)) or i % 3 == 1)
        )
        if archetype == "pure_3d_continuous_pov":
            layer_mode = "3d_pov_colab_t4"
            roles = ["3d_inside_body_and_worlds", "shaders_and_volumetrics", "audio_and_sync"]
            cam_move = str(band.get("cameraMove") or "continuous 3D spline dolly + slight banking")
            trans = "seamless_single_take"
        elif wants_3d:
            layer_mode = "3d_cutaway_threejs"
            roles = ["3d_inside_body_and_worlds", "shaders_and_volumetrics", "vision_board_and_motion"]
            cam_move = str(band.get("cameraMove") or "orbit-dive straight into cross-section cavity")
            trans = "zoom_through"
        else:
            layer_mode = "2.5d_cutout_ae"
            roles = ["25d_cutout_editorial", "vision_board_and_motion", "audio_and_sync"]
            cam_move = "4-plane parallax push + spring overshoot prop slam"
            trans = "whip_blur" if i % 2 == 0 else "cut_the_curve"

        is_hook = i == 0
        is_end = i == len(lines) - 1
        focal = 35 if (is_hook or is_end) else (85 if wants_3d else 50)
        fstop = 2.0 if (is_hook or is_end) else (1.8 if wants_3d else 2.8)
        env_cls = "macro_tabletop" if wants_3d else "interior_studio"
        look_prof = "medical_clinical_3d" if domain_key == "medical" else ("finance_saas_editorial" if domain_key == "finance_business" else "clean_science_editorial")
        wkey = domain_worlds[i % len(domain_worlds)] if archetype != "pure_3d_continuous_pov" else f"pov_world_{i % 6:02d}_{band.get('id', domain_key)}"

        shots.append({
            "id": f"s{i + 1:02d}",
            "durationSec": shot_dur,
            "spokenLine": text.strip(),
            "renderLayerMode": layer_mode,
            "layerType": "ribcage_glass_cage_plus_plate" if (domain_key == "medical" and wants_3d) else ("true_3d_threejs" if wants_3d else "photoreal_plate_25d"),
            "worldKey": wkey,
            "scaleBand": band.get("id", "inside_body_anatomy" if domain_key == "medical" else "macro_mechanism"),
            "lightingPreset": band.get("lightingPreset", "overcast_cinema_zack"),
            "illustrationBadge": bool(band.get("illustrationBadge", False)) if wants_3d else False,
            "palette": pal,
            "heroPropCutout": f"unique_prop_{i + 1:02d}_{re.sub(r'[^a-z0-9]+', '_', text.lower())[:18].strip('_')}",
            "physicalAction": f"Physical prop/3D cutaway enacts: {text.strip()[:90]}",
            "cameraMove": cam_move,
            "whatChanged": "Reveals new causal layer or interior mechanism",
            "transitionIn": trans,
            "typeSystem": arch.get("typeSystem", "mayank_top_left_2line"),
            "captionPreset": "bare_centered_devanagari",
            "hudOverlay": "NONE",
            "bridgeElement": {"type": "shape" if i % 2 == 0 else "color", "targetNext": f"s{min(len(lines), i + 2):02d}"},
            "cinemaSpec": {
                "enableV103": True,
                "lookProfile": look_prof,
                "drtMode": "agx_punchy",
                "focalMm": focal,
                "fStop": fstop,
                "focusDistM": 1.6 if wants_3d else 2.8,
                "halation": {"enabled": False, "thresh": 1.15, "strength": 0.0},
                "atmosphere": {"environmentClass": env_cls, "fog": False, "tyndallBeams": False},
            },
            "skillsBound": _bind_skills(roles, dna, installed),
            "targetSyncMs": 120,
        })

    return {
        "schemaVersion": "vision_board.v3",
        "mode": "offline_planner",
        "slug": slug,
        "topic": topic,
        "archetype": archetype,
        "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "viralDnaSource": "config/VIRAL_REEL_DNA.json",
        "zackDnaSource": "config/ZACK_D_3D_DNA.json",
        "blenderAllowed": False,
        "aiVideoAllowed": not no_ai_video,
        "antiBoxAntiCartoonLock": True,
        "ctHeroPolicy": "ribcage_glass_cage_plus_photoreal_organ_plate",
        "actHeroStillsRequired": True,
        "primaryAnatomySource": "codepawl-ct",
        "fastThreeJsRunner": "cloud/colab_threejs_runner.py",
        "diegeticVfxAvailable": [
            "CircularCutawayMask",
            "ForceArrow3D",
            "ElectricSparkArc",
            "NeonTargetOutline",
            "DepthHeatmapMaterial",
            "MetaballDropletShader",
            "ColorScriptActLighting",
            "TrackedScreenCard3D",
        ],
        "audioSpec": {
            "profile": "zack_dry_explainer" if archetype == "pure_3d_continuous_pov" else arch.get("audioProfile", "hindi_editorial_science_doc"),
            "targetLufs": -14.2,
            "targetLraRangeLu": [1.5, 2.6] if archetype == "pure_3d_continuous_pov" else None,
            "targetSubMaxPct": 3.0 if archetype == "pure_3d_continuous_pov" else None,
            "bedToVoxGapDb": (dna["audioMixProfiles"]["zack_dry_explainer" if archetype == "pure_3d_continuous_pov" else arch.get("audioProfile", "hindi_editorial_science_doc")]["bedToVoxGapDb"]),
            "cutAudioSyncTargetMs": 60 if archetype == "pure_3d_continuous_pov" else 120,
        },
        "antiSlideshowContract": dna["antiSlideshowHardThresholds"]["zack_explainer_3d" if archetype == "pure_3d_continuous_pov" else "default"],
        "installedSkillsDetected": len(installed),
        "shots": shots,
    }


def compute_world_diversity(shots: list[dict[str, Any]]) -> dict[str, Any]:
    worlds = [
        str(s.get("worldKey") or f"{(s.get('palette') or {}).get('bg', '')}|{s.get('scaleBand', '')}")
        for s in shots
    ]
    unique_worlds = sorted({w for w in worlds if w.strip("| ")})
    max_run = 0
    cur_run = 0
    prev = None
    for w in worlds:
        if w == prev:
            cur_run += 1
        else:
            cur_run = 1
            prev = w
        max_run = max(max_run, cur_run)
    total_sec = sum(float(s.get("durationSec") or 0.0) for s in shots)
    return {
        "totalSec": round(total_sec, 2),
        "uniqueWorlds": len(unique_worlds),
        "maxConsecutiveSameWorld": max_run,
        "worlds": unique_worlds,
    }


def validate_vision_board(board: dict[str, Any]) -> tuple[list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    shots = board.get("shots") or []
    if not shots:
        return ["Vision board has zero shots."], warnings

    if board.get("aiVideoAllowed") is True:
        errors.append("aiVideoAllowed=true is forbidden by permanent user policy (L098: NO AI video).")
    if board.get("blenderAllowed") is True:
        errors.append("blenderAllowed=true is forbidden by permanent user policy (L095: NO Blender).")
    cap_preset = str(board.get("captionPreset") or "").lower()
    if cap_preset in BANNED_CAPTION_PRESETS:
        errors.append(f"captionPreset='{cap_preset}' is forbidden on ALL doc/IMAX/Zack/editorial channels (L099/L100/L112).")

    arch = str(board.get("archetype") or "")
    dna = load_json(DNA_PATH)
    installed = discover_installed_skills()

    prev_bg = None
    prev_prop = None
    n_3d = 0
    for s in shots:
        sid = str(s.get("id", "?"))
        mode = str(s.get("renderLayerMode") or "")
        if mode not in {"2.5d_cutout_ae", "3d_cutaway_threejs", "3d_pov_colab_t4", "split_host_action"}:
            errors.append(f"{sid}: invalid renderLayerMode '{mode}'")
        if mode in {"3d_cutaway_threejs", "3d_pov_colab_t4"}:
            n_3d += 1
        bg = str((s.get("palette") or {}).get("bg") or "")
        if not bg:
            errors.append(f"{sid}: missing palette.bg")
        elif prev_bg and bg.lower() == prev_bg.lower() and arch != "pure_3d_continuous_pov":
            errors.append(f"{sid}: repeats consecutive background color '{bg}'")
        prev_bg = bg

        prop = str(s.get("heroPropCutout") or "")
        if not prop:
            errors.append(f"{sid}: missing unique heroPropCutout")
        elif prev_prop and prop == prev_prop and arch != "pure_3d_continuous_pov":
            errors.append(f"{sid}: repeats consecutive heroPropCutout '{prop}'")
        prev_prop = prop

        if not str(s.get("whatChanged") or "").strip():
            errors.append(f"{sid}: missing camera motivation 'whatChanged'")
        if BANNED_HUD_WORDS_RE.search(json.dumps(s, ensure_ascii=False)):
            errors.append(f"{sid}: contains banned boxed HUD element (0/21 measured viral reels in VIRAL_REEL_DNA.json v2 use boxed HUD cards)")
        if str(s.get("layerType") or "") in BANNED_LAYER_TYPES:
            errors.append(f"{sid}: forbidden layerType='{s.get('layerType')}' (no opaque CT hero blobs or capsule humans)")
        errors.extend(validate_cinema_spec(s.get("cinemaSpec"), shot_id=sid))

        # Spoken-noun -> visual world/action coverage check (L098)
        spoken = str(s.get("spokenLine") or "")
        action_blob = " ".join([
            str(s.get("worldKey") or ""),
            str(s.get("heroPropCutout") or ""),
            str(s.get("physicalAction") or ""),
            str(s.get("scaleBand") or ""),
        ]).lower()
        for rx, cues in NOUN_WORLD_RULES:
            if rx.search(spoken) and not any(c in action_blob for c in cues):
                warnings.append(f"{sid}: spoken noun matched {rx.pattern} but action/world lacks matching cue ({cues[:4]})")

        skills = list(s.get("skillsBound") or [])
        if not skills:
            errors.append(f"{sid}: no skillsBound from ~/.agents/skills/ (skill library left unused!)")
        elif installed:
            missing = [sk for sk in skills if sk not in installed]
            if missing:
                warnings.append(f"{sid}: skills not locally installed: {missing}")

        if arch == "mayank_25d_cutout_ae" and float(s.get("durationSec") or 0) > 5.0:
            warnings.append(f"{sid}: durationSec={s.get('durationSec')}s exceeds Mayank fast-cut 2.6-4.3s target")

    # Anti-Single-Void-Spin World Diversity Gate (L098)
    div = compute_world_diversity(shots)
    if div["totalSec"] >= 20.0 and div["uniqueWorlds"] < 4:
        errors.append(
            f"world diversity failure (L098): {div['totalSec']}s board has only {div['uniqueWorlds']} distinct world(s) "
            "(minimum 4 required to prevent lonely single-organ void spins)."
        )
    if div["maxConsecutiveSameWorld"] > 2:
        errors.append(
            f"world diversity failure (L098): repeats the same worldKey/environment {div['maxConsecutiveSameWorld']} "
            "consecutive beats (max 2 allowed)."
        )

    if arch == "hybrid_25d_plus_3d_inside_body":
        min_ratio = float((dna["archetypes"][arch]).get("min3dShotRatio", 0.25))
        actual_ratio = n_3d / max(1, len(shots))
        if actual_ratio < min_ratio:
            errors.append(f"hybrid_25d_plus_3d_inside_body requires >= {min_ratio:.0%} real 3D cutaway shots (got {actual_ratio:.0%}: {n_3d}/{len(shots)})")

    return errors, warnings


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Pre-Production Viral-DNA Vision Board Generator & Validator.")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p_b = sub.add_parser("build")
    p_b.add_argument("--topic", required=True)
    p_b.add_argument("--slug", required=True)
    p_b.add_argument("--archetype", choices=["mayank_25d_cutout_ae", "hybrid_25d_plus_3d_inside_body", "pure_3d_continuous_pov"], default="hybrid_25d_plus_3d_inside_body")
    p_b.add_argument("--target-sec", type=float, default=60.0)
    p_b.add_argument("--script", type=Path, default=None)
    p_b.add_argument("--out", type=Path, default=None)

    p_v = sub.add_parser("validate")
    p_v.add_argument("board_json", type=Path)

    ns = ap.parse_args(argv)
    if ns.cmd == "build":
        lines = None
        if ns.script and ns.script.is_file():
            raw = ns.script.read_text(encoding="utf-8")
            lines = [ln.strip() for ln in re.split(r"[\n।.?!]+", raw) if len(ln.strip()) >= 8]
        board = build_offline_vision_board(ns.topic, ns.slug, archetype=ns.archetype, lines=lines, target_sec=ns.target_sec)
        errs, warns = validate_vision_board(board)
        out_p = ns.out or (PROJECT_ROOT / "episodes" / ns.slug / "plan" / "vision_board.json")
        atomic_write_json(out_p, board)
        print(json.dumps({"ok": not errs, "out": str(out_p), "shots": len(board["shots"]), "archetype": ns.archetype, "errors": errs, "warnings": warns}, indent=2, ensure_ascii=False))
        return 1 if errs else 0

    board = load_json(ns.board_json)
    errs, warns = validate_vision_board(board)
    for w in warns:
        print(f"WARN: {w}")
    if errs:
        print("VISION BOARD FAIL:")
        for e in errs:
            print(f"  - {e}")
        return 1
    print(f"VISION BOARD PASS ({len(board.get('shots', []))} shots, archetype={board.get('archetype')})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
