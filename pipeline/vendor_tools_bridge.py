#!/usr/bin/env python3
"""Unified CLI Bridge for Previously Unwired Pure-Code Vendor Packs (L078).

Exposes 5 existing local vendor toolkits through `factory.py` with ZERO extra pinned
skill tokens and honest host-capability guards (e.g. Cloud-only `cv2` checks):
  - ui-sfx          -> vendor/openmotion_growth_score/score.mjs (zero-dep procedural WAV)
  - mocap           -> vendor/cmu_mocap/ (12 CMU 2D mocap JSON clips + bvh2clip.mjs)
  - motion-recreate -> vendor/openmotion_recreate/scripts/ (optical-flow/homography)
  - open-edits      -> vendor/open_edits/ (study.py, scaffold_skill.py, 3 PIL templates)
  - snapcn          -> vendor/snapcn_mit/ (motion-check, core, analyze-music.mts, anti-patterns)
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
VENDOR_DIR = PROJECT_ROOT / "vendor"
SCORE_MJS = VENDOR_DIR / "openmotion_growth_score" / "score.mjs"
MOCAP_DIR = VENDOR_DIR / "cmu_mocap"
MOCAP_CATALOG = MOCAP_DIR / "catalog.json"
MOCAP_CLIPS = MOCAP_DIR / "clips"
MOCAP_BVH = MOCAP_DIR / "bvh2clip.mjs"
RECREATE_DIR = VENDOR_DIR / "openmotion_recreate" / "scripts"
OPEN_EDITS_DIR = VENDOR_DIR / "open_edits"
SNAPCN_DIR = VENDOR_DIR / "snapcn_mit"


def _has_cv2() -> bool:
    return importlib.util.find_spec("cv2") is not None


def _run(cmd: list[str]) -> int:
    return subprocess.run(cmd, cwd=str(PROJECT_ROOT)).returncode


def cmd_ui_sfx(args: list[str]) -> int:
    if not SCORE_MJS.is_file():
        print(f"Missing {SCORE_MJS}", file=sys.stderr)
        return 2
    if not args or args[0] == "--probe":
        print(json.dumps({"available": True, "script": str(SCORE_MJS), "cues": ["tick", "pop", "blip", "ding", "whoosh", "rise", "hit"]}, indent=2))
        return 0
    if len(args) != 2:
        print("Usage: factory.py ui-sfx --probe | <cues.json> <out.wav>", file=sys.stderr)
        return 2
    cues_p = Path(args[0]).resolve()
    out_p = Path(args[1]).resolve()
    if not cues_p.is_file():
        print(f"Missing cues JSON: {cues_p}", file=sys.stderr)
        return 2
    out_p.parent.mkdir(parents=True, exist_ok=True)
    rc = _run(["node", str(SCORE_MJS), str(cues_p), str(out_p)])
    if rc == 0 and (not out_p.is_file() or out_p.stat().st_size < 44):
        print(f"Empty WAV output: {out_p}", file=sys.stderr)
        return 1
    return rc


def _load_mocap_catalog() -> list[dict[str, Any]]:
    if not MOCAP_CATALOG.is_file():
        return []
    return list(json.loads(MOCAP_CATALOG.read_text(encoding="utf-8")))


def cmd_mocap(args: list[str]) -> int:
    cat = _load_mocap_catalog()
    action = args[0] if args else "list"
    if action == "list":
        print(json.dumps({"count": len(cat), "clips": cat}, indent=2))
        return 0
    if action == "info" and len(args) >= 2:
        name = args[1]
        hit = next((c for c in cat if c.get("name") == name), None)
        if not hit:
            print(f"Unknown mocap clip '{name}'. Available: {[c.get('name') for c in cat]}", file=sys.stderr)
            return 2
        clip_p = MOCAP_CLIPS / f"{name}.json"
        print(json.dumps({**hit, "path": str(clip_p), "exists": clip_p.is_file()}, indent=2))
        return 0
    if action == "path" and len(args) >= 2:
        clip_p = MOCAP_CLIPS / f"{args[1]}.json"
        if not clip_p.is_file():
            print(f"Missing mocap clip: {clip_p}", file=sys.stderr)
            return 2
        print(str(clip_p))
        return 0
    if action == "convert" and len(args) >= 3:
        return _run(["node", str(MOCAP_BVH), *args[1:]])
    print("Usage: factory.py mocap list | info <name> | path <name> | convert <in.bvh> <out.json> [flags]", file=sys.stderr)
    return 2


def cmd_motion_recreate(args: list[str]) -> int:
    scripts = sorted(p.name for p in RECREATE_DIR.glob("*.py")) if RECREATE_DIR.is_dir() else []
    recon_js = VENDOR_DIR / "openmotion_recreate" / "assets" / "reconstruction.js"
    action = args[0] if args else "probe"
    if action == "probe":
        print(json.dumps({
            "available": bool(scripts),
            "cv2_available": _has_cv2(),
            "scripts": scripts,
            "reconstruction_js": recon_js.is_file(),
            "note": "Runs locally when cv2 is installed; otherwise use GitHub Cloud x64.",
        }, indent=2))
        return 0
    script_map = {
        "measure": "measure_motion.py",
        "observe": "observe_marks.py",
        "register": "register_motion.py",
    }
    if action not in script_map:
        print(f"Usage: factory.py motion-recreate probe | measure | observe | register [args]", file=sys.stderr)
        return 2
    target = RECREATE_DIR / script_map[action]
    if not target.is_file():
        print(f"Missing script: {target}", file=sys.stderr)
        return 2
    if action in {"measure", "observe"} and not _has_cv2():
        print(json.dumps({"ok": False, "skipped": "SKIP_HOST_DEP", "reason": "cv2 not installed locally; run on Cloud x64"}))
        return 2
    return _run([sys.executable, str(target), *args[1:]])


def cmd_open_edits(args: list[str]) -> int:
    re_scripts = OPEN_EDITS_DIR / "reverse_engineer" / "scripts"
    tpl_dir = OPEN_EDITS_DIR / "templates"
    action = args[0] if args else "list"
    if action in {"list", "probe"}:
        print(json.dumps({
            "available": OPEN_EDITS_DIR.is_dir(),
            "scripts": sorted(p.name for p in re_scripts.glob("*.py")) if re_scripts.is_dir() else [],
            "templates": sorted(p.name for p in tpl_dir.glob("*.py")) if tpl_dir.is_dir() else [],
        }, indent=2))
        return 0
    if action == "study":
        return _run([sys.executable, str(re_scripts / "study.py"), *args[1:]])
    if action == "scaffold":
        return _run([sys.executable, str(re_scripts / "scaffold_skill.py"), *args[1:]])
    print("Usage: factory.py open-edits list | study [args] | scaffold [args]", file=sys.stderr)
    return 2


def cmd_snapcn(args: list[str]) -> int:
    action = args[0] if args else "probe"
    mc_dir = SNAPCN_DIR / "motion-check"
    core_dir = SNAPCN_DIR / "core"
    anti_md = SNAPCN_DIR / "refs" / "anti-patterns.md"
    analyze_mts = SNAPCN_DIR / "scripts" / "analyze-music.mts"
    if action in {"probe", "list"}:
        print(json.dumps({
            "available": SNAPCN_DIR.is_dir(),
            "motion_check": sorted(p.name for p in mc_dir.glob("*.ts")) if mc_dir.is_dir() else [],
            "core": sorted(p.name for p in core_dir.iterdir()) if core_dir.is_dir() else [],
            "anti_patterns_md": anti_md.is_file(),
            "analyze_music_mts": analyze_mts.is_file(),
            "oklch_wired_in_src": (PROJECT_ROOT / "src" / "core" / "oklchColor.ts").is_file(),
        }, indent=2))
        return 0
    if action == "anti-patterns":
        if not anti_md.is_file():
            return 2
        sys.stdout.write(anti_md.read_text(encoding="utf-8"))
        return 0
    if action == "analyze-music":
        if not analyze_mts.is_file():
            return 2
        return _run(["node", str(analyze_mts), *args[1:]])
    print("Usage: factory.py snapcn probe | anti-patterns | analyze-music [args]", file=sys.stderr)
    return 2


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Unified CLI bridge for existing local vendor packs (L078).")
    ap.add_argument("tool", choices=["ui-sfx", "mocap", "motion-recreate", "open-edits", "snapcn"])
    ap.add_argument("args", nargs=argparse.REMAINDER)
    ns = ap.parse_args(argv)
    dispatch = {
        "ui-sfx": cmd_ui_sfx,
        "mocap": cmd_mocap,
        "motion-recreate": cmd_motion_recreate,
        "open-edits": cmd_open_edits,
        "snapcn": cmd_snapcn,
    }
    return dispatch[ns.tool](list(ns.args))


if __name__ == "__main__":
    raise SystemExit(main())
