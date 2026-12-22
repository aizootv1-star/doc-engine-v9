#!/usr/bin/env python3
"""Universal Multi-Format Video Router (`pipeline/format_router_v9.py`).

Prevents lazy "3D-only" or "paper-only" tunnel vision by routing EVERY beat of ANY script
across all 6 real production tracks backed by `OpenMontage`, `video-shotcraft`,
`video-talkcraft`, and `doc-engine-v9`:

  1. REAL_FOOTAGE          — OpenMontage `documentary-montage.yaml` + real_media_fetcher (NASA/Wikimedia/Archive/Pexels)
  2. PHOTOREAL_PLATE_25D   — Cinema image plate + DA2S depth parallax (`DepthParallaxMesh3D`)
  3. TALKCRAFT_EXPLAINER   — `video-talkcraft` 109 voiceover explainer cards + anti-slideshow camera
  4. SHOTCRAFT_PRODUCT_UI  — `video-shotcraft` 124 product/UI/promo recipe cards & polished `demos/`
  5. EDITORIAL_DOSSIER     — Receipts, torn strips, data charts, polarity flip investigations
  6. TRUE_3D_GLB           — Cutaways, organs, machines ONLY with real `.glb`/PBR/NASA texture (anti-toy gate!)
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from v9_common import load_json

HOME = Path.home()
OPENMONTAGE_CACHE = HOME / ".cache" / "skills_hub" / "OpenMontageInc" / "OpenMontage"
SHOTCRAFT_CACHE = HOME / ".cache" / "skills_hub" / "Vincentwei1021" / "video-shotcraft"
TALKCRAFT_CACHE = HOME / ".cache" / "skills_hub" / "Vincentwei1021" / "video-talkcraft"

TRACK_KEYWORDS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("SHOTCRAFT_PRODUCT_UI", (
        "app", "saas", "website", "dashboard", "button", "ui", "ux", "landing page", "repo",
        "github", "api", "code", "terminal", "ide", "feature", "launch", "promo", "signup",
        "workflow", "typescript", "python", "react", "screenshot",
    )),
    ("TRUE_3D_GLB", (
        "cross section", "cross-section", "cutaway", "anatomy", "organ", "heart", "lung", "brain",
        "kidney", "liver", "ribcage", "gearbox", "turbine", "engine", "inside the", "x-ray",
        "exploded view", "disassemble", "molecule", "wafer", "optics",
    )),
    ("EDITORIAL_DOSSIER", (
        "receipt", "bill", "invoice", "tax", "fee", "mdr", "scam", "fraud", "dossier", "evidence",
        "report", "audit", "chart", "percent", "ranking", "top 10", "comparison", "timeline",
        "lawsuit", "bankrupt", "revenue", "profit", "billion", "crore", "lakh",
    )),
    ("REAL_FOOTAGE", (
        "ocean", "sea", "ship", "anchor", "shark", "whale", "subsea", "cable", "satellite",
        "rocket", "nasa", "planet", "earth", "city", "street", "train", "railway", "airport",
        "history", "war", "archive", "storm", "mountain", "forest", "river", "factory", "port",
    )),
    ("PHOTOREAL_PLATE_25D", (
        "night", "shadow", "secret", "mystery", "vault", "silhouette", "dramatic", "cinematic",
        "close up", "close-up", "portrait", "corridor", "abandoned", "glowing", "rain", "noir",
    )),
)

OPENMONTAGE_PIPELINE_BY_TRACK: dict[str, str] = {
    "REAL_FOOTAGE": "documentary-montage.yaml",
    "PHOTOREAL_PLATE_25D": "cinematic.yaml",
    "TALKCRAFT_EXPLAINER": "animated-explainer.yaml",
    "SHOTCRAFT_PRODUCT_UI": "screen-demo.yaml",
    "EDITORIAL_DOSSIER": "animated-explainer.yaml",
    "TRUE_3D_GLB": "animation.yaml",
}

SHOTCRAFT_CARD_MAP: dict[str, str] = {
    "chart": "data/odometer-digit-roll",
    "card": "ui-entrance/spotlight-hero-card",
    "dashboard": "effects/dashboard-glow-highlight-pill",
    "code": "ui-entrance/deck-deal-flyin",
    "camera": "camera/tension-camera-moves",
    "reveal": "opening/logo-shrink-wordmark-lockup",
}


def _kw_hits(blob: str, kws: tuple[str, ...]) -> int:
    hits = 0
    for kw in kws:
        if re.search(rf"(?<!\w){re.escape(kw)}(?!\w)", blob):
            hits += 1
    return hits


def _extract_queries(text: str, max_q: int = 3) -> list[str]:
    clean = re.sub(r"[^\w\s-]", " ", text, flags=re.UNICODE)
    words = [w for w in clean.split() if len(w) >= 4 and w.isascii()][:8]
    if not words:
        return ["documentary atmospheric wide shot"]
    queries = [" ".join(words[:3])]
    if len(words) >= 5:
        queries.append(" ".join(words[2:5]))
    return queries[:max_q]


def _pick_shotcraft_demo(blob: str) -> str | None:
    for kw, card in SHOTCRAFT_CARD_MAP.items():
        if kw in blob:
            return card
    return "ui-entrance/spotlight-hero-card"


def probe_multi_format_hubs() -> dict[str, Any]:
    om_tools = sorted(p.name for p in (OPENMONTAGE_CACHE / "tools").rglob("*.py")) if (OPENMONTAGE_CACHE / "tools").is_dir() else []
    om_styles = sorted(p.name for p in (OPENMONTAGE_CACHE / "styles").glob("*.yaml")) if (OPENMONTAGE_CACHE / "styles").is_dir() else []
    sc_demos = list((SHOTCRAFT_CACHE / "demos").rglob("*.tsx")) if (SHOTCRAFT_CACHE / "demos").is_dir() else []
    tc_cards = list(TALKCRAFT_CACHE.rglob("*.md")) if TALKCRAFT_CACHE.is_dir() else []
    return {
        "openmontage_cached": OPENMONTAGE_CACHE.is_dir(),
        "openmontage_tools_py": len(om_tools),
        "openmontage_styles": om_styles,
        "shotcraft_demos_tsx": len(sc_demos),
        "shotcraft_jianying": (SHOTCRAFT_CACHE / "jianying-export").is_dir(),
        "talkcraft_cached": TALKCRAFT_CACHE.is_dir(),
        "talkcraft_files_md": len(tc_cards),
    }


def classify_beat(beat: dict[str, Any]) -> dict[str, Any]:
    narration = str(beat.get("narration") or "")
    hl = str((beat.get("typography") or {}).get("headline") or "")
    blob = f"{narration} {hl}".lower()
    vd = beat.get("visualData") or {}

    best_track = "TALKCRAFT_EXPLAINER"
    best_score = 0
    for track, kws in TRACK_KEYWORDS:
        sc = _kw_hits(blob, kws)
        if sc > best_score:
            best_score = sc
            best_track = track

    # Check anti-toy gate on TRUE_3D_GLB beats
    anti_toy_warning: str | None = None
    has_real_3d_asset = bool(
        vd.get("glbPropPath")
        or vd.get("organPreset")
        or vd.get("hdriPath")
        or vd.get("earthTexturePath")
        or vd.get("pbrMaterialSet")
    )
    if best_track == "TRUE_3D_GLB" and not has_real_3d_asset:
        anti_toy_warning = (
            "ANTI-TOY GATE: TRUE_3D_GLB beat lacks real .glb/PBR/organ/Earth texture — "
            "source real CC0/GLB asset or switch beat to REAL_FOOTAGE / PHOTOREAL_PLATE_25D."
        )

    return {
        "beat_id": str(beat.get("id") or ""),
        "track": best_track,
        "confidence_hits": best_score,
        "openmontage_pipeline": OPENMONTAGE_PIPELINE_BY_TRACK[best_track],
        "recommended_module": str(beat.get("visualModule") or ""),
        "media_queries": _extract_queries(blob) if best_track in {"REAL_FOOTAGE", "PHOTOREAL_PLATE_25D"} else [],
        "shotcraft_card": _pick_shotcraft_demo(blob) if best_track == "SHOTCRAFT_PRODUCT_UI" else None,
        "talkcraft_sync": best_track in {"TALKCRAFT_EXPLAINER", "EDITORIAL_DOSSIER"},
        "flow_eligible": best_track == "PHOTOREAL_PLATE_25D",
        "anti_toy_warning": anti_toy_warning,
    }


def route_episode_formats(episode: dict[str, Any]) -> dict[str, Any]:
    beats = list(episode.get("beats") or [])
    decisions = [classify_beat(b) for b in beats]
    counts = dict(Counter(d["track"] for d in decisions))
    warnings = [f"{d['beat_id']}: {d['anti_toy_warning']}" for d in decisions if d.get("anti_toy_warning")]
    dominant = max(counts, key=counts.get) if counts else "TALKCRAFT_EXPLAINER"
    return {
        "schemaVersion": "format_plan.v1",
        "slug": str(episode.get("slug") or "episode"),
        "dominant_track": dominant,
        "recommended_openmontage_pipeline": OPENMONTAGE_PIPELINE_BY_TRACK[dominant],
        "track_counts": counts,
        "is_hybrid_multi_format": len(counts) >= 2,
        "anti_toy_warnings": warnings,
        "anti_toy_passed": len(warnings) == 0,
        "beats": decisions,
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Universal 6-Track Multi-Format Video Router.")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--episode", type=Path, default=None)
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("--strict-anti-toy", action="store_true")
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_multi_format_hubs(), indent=2))
        return 0
    if not args.episode:
        p.error("Provide --episode or --probe")
    ep = load_json(args.episode)
    plan = route_episode_formats(ep)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(plan, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({k: v for k, v in plan.items() if k != "beats"}, indent=2))
    if args.strict_anti_toy and not plan["anti_toy_passed"]:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
