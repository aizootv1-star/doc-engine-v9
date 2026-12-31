#!/usr/bin/env python3
"""Full Multi-Engine Style Catalog Indexer & Matcher (`pipeline/style_catalog_v9.py`).

Eliminates hardcoded 10/132 explainer-video & 4/630 cpp-3d caps by dynamically indexing
ALL real installed styles across every engine on disk into `config/style_catalog_index.json`:
  - `explainer-video` (`132` verified styles from `styles/*/style.json` + `STYLE.md`)
  - `cpp-3d` (`630` C++20 looks from `library/index.sqlite` with mood/camera/light/colour/signature!)
  - `3d-animator-look` (`12` kit styles + `50` procedural GLSL looks across 5 `ten-looks` scenes!)
  - `deepesh-style` (`9` Python editorial style packs from `2d-video-editing-studio/styles/*.py`)
  - `remotion-v9` (`24` canonical Remotion modules + `2` `img2threejs` procedural 3D heroes)
  - `video-shotcraft` (recipe demo TSX cards)
  - `img2threejs-pbr` (`27` measured PBR material families)
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
from collections import Counter
from pathlib import Path
from typing import Any

from v9_common import CONFIG_DIR, PROJECT_ROOT, atomic_write_json

HOME = Path.home()
OUT_PATH = CONFIG_DIR / "style_catalog_index.json"
MANIFEST_PATH = CONFIG_DIR / "style_picker_manifest.json"
DEPT_PATH = CONFIG_DIR / "ENGINE_DEPARTMENTS.json"

STOPWORDS = frozenset({
    "the", "and", "for", "with", "from", "that", "this", "into", "over", "under", "your", "our",
    "are", "was", "were", "has", "have", "will", "not", "but", "you", "all", "one", "two", "can",
})

KIT_LOOKS = [
    ("lit", "Default lit PBR stage"),
    ("clay", "Matte sculpted clay maquette"),
    ("paper", "Cut paper folded craft"),
    ("shadow", "Dramatic silhouette shadow theater"),
    ("blueprint", "Technical white-on-blue CAD blueprint"),
    ("toon", "Cel-shaded stepped cartoon ink"),
    ("voxel", "Blocky cubic voxel diorama"),
    ("thermal", "Infrared false-color thermal heat map"),
    ("synth", "Synthwave retro horizon grid"),
    ("chrome", "Liquid mirror chrome metallic reflection"),
    ("neon", "Dark stage glowing neon wireframe"),
    ("mix", "Cross-cut split material showcase"),
]

# 5 scenes x 10 procedural GLSL looks inside 3d-animator/recipes/ten-looks/
TEN_LOOK_SCENES = ("balloon", "lighthouse", "railway", "rocket", "submarine")
TEN_LOOK_VARIANTS = (
    "stained-glass", "knitted-wool", "ice-crystal", "oil-paint", "mosaic-tile",
    "origami-paper", "porcelain", "jade-carving", "gold-leaf", "felt-fabric",
)

REMOTION_MODULES = [
    ("TornStripUnroll", "editorial paper collage torn strip document newspaper reveal"),
    ("ThermalReceiptPrinter", "editorial receipt bill tax fee gst ledger tabular invoice"),
    ("DetectiveDeskHost", "host desk detective presenter mystery anchor narrative"),
    ("PolarityFlipXRay", "editorial dark twist xray secret truth exposed contradiction"),
    ("SplitEvidencePresenter", "host split evidence comparison stat card chart proof"),
    ("GoboDarkDesk", "editorial dark noir blinds tungsten desk dossier"),
    ("ZOcclusionCounterHero", "editorial cutout depth occlusion counter odometer number hero"),
    ("GeoLayers3DFlight", "3d map flight route border corridor spline geopolitics"),
    ("SubSecondMontage", "editorial fast montage flash cuts kinetic hook"),
    ("GlobeChokepoint3D", "3d globe ocean sea cable satellite strait shipping route orbit"),
    ("IsometricDiorama3D", "3d isometric diorama room vault building warehouse city"),
    ("CityScaleCubes3D", "3d cubes skyscraper scale billion trillion crore economy compare"),
    ("CutawayMatrix3D", "3d cutaway matrix chip silicon server network pipeline architecture"),
    ("DepthParallaxMesh3D", "2.5d photoreal depth parallax displacement plate zoom camera"),
    ("TerrainMap3D", "3d terrain mountain elevation ridge topography corridor"),
    ("StudioHero3D", "3d studio hero product hardware lens prism exploded teardown PBR"),
    ("AnatomyXRay3D", "3d anatomy organ heart lungs brain kidney xray body cutaway"),
    ("ChartDataRaceStage", "data chart race bar ranking leaderboard candlestick stock market"),
    ("CodeIdeStage", "data code ide terminal syntax python typescript developer"),
    ("PaperDoodleStage", "motion vector doodle analogy everyday human phone petrol"),
    ("GsapMotionStage", "motion gsap morph path ui chat prompt simulation kinetic"),
    ("CanvasGenerativeStage", "motion canvas generative waveform signal particle network"),
    ("LottieRiveStage", "motion lottie rive cartoon mascot character vector animation"),
    ("SplitTalkingHead", "host talking head split broll creator opinion podcast"),
    ("Smartphone3D", "img2threejs procedural 3d titanium smartphone oled upi reel message"),
    ("TitanicWreck3D", "img2threejs procedural 3d titanic ship wreck abyssal ocean cable 3800m"),
]


def _tokenize(text: str) -> list[str]:
    toks = re.findall(r"[a-z0-9]{2,}", text.lower())
    return [t for t in toks if t not in STOPWORDS][:40]


def build_catalog() -> dict[str, Any]:
    entries: list[dict[str, Any]] = []

    # 1. explainer-video (ALL 132 real styles!)
    exp_dir = HOME / ".cache" / "doorlessai" / "explainer-video" / "styles"
    if exp_dir.is_dir():
        for d in sorted(exp_dir.iterdir()):
            if not d.is_dir() or not (d / "STYLE.md").is_file():
                continue
            meta_txt = ""
            sj = d / "style.json"
            if sj.is_file():
                try:
                    j = json.loads(sj.read_text(encoding="utf-8", errors="replace"))
                    meta_txt = f"{j.get('name', '')} {j.get('category', '')} {j.get('description', '')} {' '.join(j.get('tags', []))}"
                except Exception:
                    pass
            sm = (d / "STYLE.md").read_text(encoding="utf-8", errors="replace")[:450]
            blob = f"{d.name.replace('-', ' ')} {meta_txt} {sm}"
            entries.append({
                "id": d.name,
                "engine": "explainer-video",
                "title": d.name.replace("-", " ").title(),
                "keywords": _tokenize(blob),
                "source": str(d.relative_to(HOME)),
            })

    # 2. cpp-3d-styles (ALL 630 SQLite looks!)
    cpp_db = HOME / ".cache" / "petergpt" / "cpp-3d-styles" / "skills" / "code-to-video-cpp" / "library" / "index.sqlite"
    if cpp_db.is_file():
        con = sqlite3.connect(str(cpp_db))
        try:
            for row in con.execute("SELECT id, name, title, collection, family, mood, scale, camera, light, movement, colour, signature FROM look"):
                sid, name, title, coll, fam, mood, scale, cam, light, move, col, sig = row
                blob = " ".join(str(x or "") for x in (name, title, coll, fam, mood, scale, cam, light, move, col, sig))
                entries.append({
                    "id": str(sid),
                    "engine": "cpp-3d",
                    "title": f"{name} ({title})" if title else str(name),
                    "camera": str(cam or ""),
                    "light": str(light or ""),
                    "mood": str(mood or ""),
                    "keywords": _tokenize(blob),
                    "source": f"cpp-3d-styles/library/index.sqlite#{sid}",
                })
        finally:
            con.close()

    # 3. 3d-animator looks (12 kit + 50 ten-looks matrix = 62!)
    for lk, desc in KIT_LOOKS:
        entries.append({
            "id": f"kit-{lk}",
            "engine": "3d-animator-look",
            "title": f"3D Animator Kit Look: {lk}",
            "keywords": _tokenize(f"{lk} {desc} 3d shader threejs"),
            "source": f"vendor/three_d_animator_kit/styles.js#{lk}",
        })
    for sc in TEN_LOOK_SCENES:
        for var in TEN_LOOK_VARIANTS:
            entries.append({
                "id": f"{sc}-{var}",
                "engine": "3d-animator-look",
                "title": f"{sc.title()} / {var.replace('-', ' ').title()}",
                "keywords": _tokenize(f"{sc} {var} glsl procedural shader 3d look"),
                "source": f"3d-animator/recipes/ten-looks/{sc}/looks.html",
            })

    # 4. Deepesh Studio v2/v3 Python editorial styles (9 styles!)
    deep_styles = HOME / "extensions" / "2d-video-editing-studio" / "styles"
    if deep_styles.is_dir():
        for pyf in sorted(deep_styles.glob("*.py")):
            if pyf.name.startswith("_"):
                continue
            txt = pyf.read_text(encoding="utf-8", errors="replace")[:400]
            entries.append({
                "id": pyf.stem,
                "engine": "deepesh-style",
                "title": f"Deepesh Style: {pyf.stem.replace('_', ' ').title()}",
                "keywords": _tokenize(f"{pyf.stem.replace('_', ' ')} editorial {txt}"),
                "source": f"extensions/2d-video-editing-studio/styles/{pyf.name}",
            })

    # 5. Remotion native modules + img2threejs heroes (26!)
    for mod, desc in REMOTION_MODULES:
        entries.append({
            "id": mod,
            "engine": "remotion-v9",
            "title": mod,
            "keywords": _tokenize(f"{mod} {desc}"),
            "source": "src/scenes/",
        })

    # 6. video-shotcraft demos (if cached)
    sc_demos = HOME / ".cache" / "skills_hub" / "Vincentwei1021" / "video-shotcraft" / "demos"
    if sc_demos.is_dir():
        for tsx in sorted(sc_demos.rglob("*.tsx")):
            rel = tsx.relative_to(sc_demos)
            if any(p.startswith("_") for p in rel.parts):
                continue
            entries.append({
                "id": str(rel.with_suffix("")).replace("\\", "/"),
                "engine": "video-shotcraft",
                "title": rel.stem.replace("-", " ").title(),
                "keywords": _tokenize(" ".join(rel.with_suffix("").parts).replace("-", " ")),
                "source": f"video-shotcraft/demos/{rel.as_posix()}",
            })

    # 7. img2threejs measured PBR priors (27!)
    mat_json = PROJECT_ROOT / "vendor" / "img2threejs" / "docs" / "materials" / "material-reference.json"
    if mat_json.is_file():
        for m in json.loads(mat_json.read_text(encoding="utf-8")).get("materials") or []:
            entries.append({
                "id": m["id"],
                "engine": "img2threejs-pbr",
                "title": m["id"],
                "keywords": _tokenize(f"{m['id']} {m.get('family', '')} {m.get('subtype', '')} {m.get('finish', '')}"),
                "source": "vendor/img2threejs/docs/materials/material-reference.json",
            })

    # 8. Apache-2.0 HeyGen HyperFrames vendored blocks (29!)
    hf_blocks_dir = PROJECT_ROOT / "vendor" / "hyperframes_motion" / "blocks"
    dept_cfg_p = CONFIG_DIR / "ENGINE_DEPARTMENTS.json"
    dept_hf = ((json.loads(dept_cfg_p.read_text(encoding="utf-8")).get("departments") or {}).get("hyperframes") or {}) if dept_cfg_p.is_file() else {}
    webgpu_set = set(dept_hf.get("webGpuBlocks") or [])
    hf_slot_kws: dict[str, tuple[str, list[str]]] = {}
    for sname, sinfo in (dept_hf.get("slotCatalog") or {}).items():
        for bid in sinfo.get("blocks") or []:
            hf_slot_kws[bid] = (sname, list(sinfo.get("keywords") or []))
    if hf_blocks_dir.is_dir():
        for d in sorted(hf_blocks_dir.iterdir()):
            if not d.is_dir():
                continue
            meta_p = d / "registry-item.json"
            title, desc = d.name, ""
            if meta_p.is_file():
                try:
                    meta = json.loads(meta_p.read_text(encoding="utf-8", errors="replace"))
                    title = str(meta.get("title") or meta.get("name") or d.name)
                    desc = str(meta.get("description") or "")[:300]
                except Exception:
                    pass
            slot_name, skws = hf_slot_kws.get(d.name, ("general", []))
            entries.append({
                "id": d.name,
                "engine": "hyperframes",
                "title": title,
                "slot": slot_name,
                "requiresWebGpu": d.name in webgpu_set,
                "keywords": _tokenize(f"{d.name.replace('-', ' ')} {title} {desc} {slot_name.replace('_', ' ')} {' '.join(skws)}"),
                "source": f"vendor/hyperframes_motion/blocks/{d.name}",
            })

    # 9. MIT Skillry Motion deduplicated offline shots (20: 11 standalone auto-routable, 8 presenter, 1 image-required!)
    sk_cat_p = PROJECT_ROOT / "vendor" / "skillry_motion_mit" / "references" / "catalog-20.json"
    if sk_cat_p.is_file():
        for entry in json.loads(sk_cat_p.read_text(encoding="utf-8")):
            it = (entry.get("items") or [None])[0]
            if not isinstance(it, dict) or not it.get("slug"):
                continue
            slug = str(it["slug"])
            sh = it.get("shape") or {}
            dr = it.get("direction") or {}
            req_imgs = list(sh.get("requiredImages") or [])
            needs_pres = bool(it.get("needs_presenter"))
            slot_name, skws = hf_slot_kws.get(slug, (str(it.get("cat") or "general"), []))
            blob = " ".join([
                slug.replace("-", " "),
                str(it.get("name") or ""),
                str(it.get("desc") or ""),
                " ".join(it.get("beats") or []),
                " ".join(dr.get("terms") or []),
                " ".join(skws),
            ])
            entries.append({
                "id": slug,
                "engine": "skillry-motion",
                "title": str(it.get("name") or slug),
                "slot": slot_name,
                "needsPresenter": needs_pres,
                "requiredImages": req_imgs,
                "autoRoutable": (not needs_pres and len(req_imgs) == 0),
                "keywords": _tokenize(blob),
                "source": f"vendor/skillry_motion_mit/scripts/effects/{slug}.mjs",
            })

    # CI cache-preservation guard: never wipe committed cached-engine styles when ~/.cache is absent
    present_engines = {e["engine"] for e in entries}
    preserved_cached: list[str] = []
    if OUT_PATH.is_file():
        try:
            old_cat = json.loads(OUT_PATH.read_text(encoding="utf-8"))
            for old_e in old_cat.get("entries") or []:
                oe = str(old_e.get("engine") or "")
                if oe and oe not in present_engines:
                    entries.append(old_e)
                    if oe not in preserved_cached:
                        preserved_cached.append(oe)
        except Exception:
            pass

    counts = dict(Counter(e["engine"] for e in entries))
    return {
        "schemaVersion": "style_catalog.v1",
        "totalEntries": len(entries),
        "countsByEngine": counts,
        "preservedCachedEngines": preserved_cached,
        "entries": entries,
    }


def match_styles(query: str, engine: str | None = None, top_k: int = 8, catalog: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    cat = catalog or (json.loads(OUT_PATH.read_text(encoding="utf-8")) if OUT_PATH.is_file() else build_catalog())
    q_toks = set(_tokenize(query))
    if not q_toks:
        return []
    scored: list[tuple[int, dict[str, Any]]] = []
    for e in cat.get("entries") or []:
        if engine and e.get("engine") != engine:
            continue
        kset = set(e.get("keywords") or [])
        hits = len(q_toks & kset)
        # Bonus for direct substring hit in ID
        id_low = str(e.get("id", "")).lower()
        for t in q_toks:
            if t in id_low:
                hits += 2
        if hits > 0:
            scored.append((hits, e))
    scored.sort(key=lambda x: (-x[0], x[1]["engine"], x[1]["id"]))
    return [{**e, "score": sc} for sc, e in scored[:top_k]]


def build_style_picker_manifest(catalog: dict[str, Any] | None = None) -> dict[str, Any]:
    """Emit compact capability-tagged manifest for all 1,087 styles across 9 engines (zero ~/.cache dep)."""
    cat = catalog or json.loads(OUT_PATH.read_text(encoding="utf-8"))
    dept = json.loads(DEPT_PATH.read_text(encoding="utf-8")) if DEPT_PATH.is_file() else {}
    hf_cfg = (dept.get("departments") or {}).get("hyperframes") or {}
    webgpu_only = set(hf_cfg.get("webGpuBlocks") or [])
    presenter_req = set(hf_cfg.get("skillryPresenterBlocks") or [])
    img_req = set(hf_cfg.get("skillryImageRequiredBlocks") or [])

    engine_meta: dict[str, dict[str, Any]] = {
        "remotion-v9": {"compute": "gh_cpu_or_colab", "customSource": False, "role": "scene_module"},
        "explainer-video": {"compute": "gh_cpu_or_colab", "customSource": True, "role": "scene_style"},
        "cpp-3d": {"compute": "gh_cpu_or_colab", "customSource": True, "role": "scene_style"},
        "3d-animator-look": {"compute": "gh_cpu_or_colab", "customSource": False, "role": "look_preset"},
        "video-shotcraft": {"compute": "gh_cpu", "customSource": True, "role": "shot_card"},
        "hyperframes": {"compute": "gh_cpu", "customSource": True, "role": "html_block"},
        "skillry-motion": {"compute": "gh_cpu", "customSource": True, "role": "html_block"},
        "img2threejs-pbr": {"compute": "gh_cpu_or_colab", "customSource": False, "role": "material_prior_only"},
        "deepesh-style": {"compute": "gh_cpu", "customSource": False, "role": "editorial_pack"},
    }

    from vision_board_v9 import BANNED_CAPTION_PRESETS  # type: ignore

    ui_box_re = re.compile(
        r"(?:^|-)(?:pill|kpi-quad|lower-third-glass|comment-montage|card-stack|leaderboard-card|dashboard|notification)(?:-|$)",
        re.I,
    )
    engines_summary: dict[str, dict[str, Any]] = {}
    out_entries: list[dict[str, Any]] = []
    for e in cat.get("entries") or []:
        eng = str(e.get("engine") or "")
        sid = str(e.get("id") or "")
        meta = engine_meta.get(eng, {"compute": "gh_cpu", "customSource": False, "role": "scene_style"})
        needs_pres = bool(e.get("needsPresenter")) or sid in presenter_req
        req_imgs = len(e.get("requiredImages") or []) if isinstance(e.get("requiredImages"), list) else int(bool(e.get("requiredImages")))
        if sid in img_req and req_imgs == 0:
            req_imgs = 1
        req_wgpu = bool(e.get("requiresWebGpu")) or sid in webgpu_only
        ui_saas_only = bool(ui_box_re.search(sid)) and eng in {"hyperframes", "skillry-motion"}
        auto_ok = (not needs_pres) and (req_imgs == 0) and (not req_wgpu)
        out_entries.append({
            "key": f"{eng}/{sid}",
            "engine": eng,
            "id": sid,
            "title": str(e.get("title") or sid)[:72],
            "compute": meta["compute"],
            "role": meta["role"],
            "needsCustomSource": bool(meta["customSource"]),
            "needsPresenterMedia": needs_pres,
            "requiredImages": req_imgs,
            "requiresWebGpu": req_wgpu,
            "autoRoutable": auto_ok,
            "uiSaasOnly": ui_saas_only,
            "antiBoxSafe": (sid.lower() not in BANNED_CAPTION_PRESETS) and (not ui_saas_only),
            "keywords": list(e.get("keywords") or [])[:12],
        })
        es = engines_summary.setdefault(eng, {
            "count": 0,
            "compute": meta["compute"],
            "customSource": bool(meta["customSource"]),
            "role": meta["role"],
            "autoRoutable": 0,
            "webGpuOnly": [],
            "presenterMediaRequired": [],
            "imagesRequired": [],
        })
        es["count"] += 1
        if auto_ok:
            es["autoRoutable"] += 1
        if req_wgpu:
            es["webGpuOnly"].append(sid)
        if needs_pres:
            es["presenterMediaRequired"].append(sid)
        if req_imgs > 0:
            es["imagesRequired"].append(sid)

    return {
        "schemaVersion": "style_picker_manifest.v1",
        "totalStyles": len(out_entries),
        "engineCount": len(engines_summary),
        "engines": engines_summary,
        "entries": out_entries,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Build or query the full multi-engine style catalog.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("build")
    sub.add_parser("manifest")
    p_m = sub.add_parser("match")
    p_m.add_argument("query")
    p_m.add_argument("--engine", default=None)
    p_m.add_argument("--top", type=int, default=8)

    ns = ap.parse_args(argv)
    if ns.cmd == "build":
        cat = build_catalog()
        atomic_write_json(OUT_PATH, cat)
        man = build_style_picker_manifest(cat)
        atomic_write_json(MANIFEST_PATH, man)
        print(json.dumps({"ok": True, "path": str(OUT_PATH), "manifest": str(MANIFEST_PATH), "totalEntries": cat["totalEntries"], "countsByEngine": cat["countsByEngine"]}, indent=2))
        return 0
    if ns.cmd == "manifest":
        man = build_style_picker_manifest()
        atomic_write_json(MANIFEST_PATH, man)
        print(json.dumps({"ok": True, "manifest": str(MANIFEST_PATH), "totalStyles": man["totalStyles"], "engineCount": man["engineCount"]}, indent=2))
        return 0
    if ns.cmd == "match":
        res = match_styles(ns.query, engine=ns.engine, top_k=ns.top)
        print(json.dumps(res, indent=2))
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
