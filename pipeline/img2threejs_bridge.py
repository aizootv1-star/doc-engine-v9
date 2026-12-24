#!/usr/bin/env python3
"""On-Demand Bridge to `img2threejs/img2threejs` (Apache-2.0, pure-code procedural Three.js).

Provides zero-bloat access to the lazily cached `img2threejs` core at
`~/.cache/skills_hub/img2threejs/img2threejs`:
  1. `probe` — real presence/integrity check (zero Hyper3D/Tripo paid APIs, keeps three@0.187.0).
  2. `materials` / `material <id>` — queries measured PBR priors from `material-reference.json` (27 materials).
  3. `check-equirect <img_path>` — deterministic gate catching non-2:1 / black-corner globe textures
     (prevents the B03 square-photo-on-SphereGeometry disaster BEFORE any cloud render!).
  4. `sheet <ref> <render> <out>` — calls `forge/stage4_review/make_comparison_sheet.py` (pure stdlib PNG).
  5. `diagnose <args...>` — delegates to `forge/stage4_review/diagnose_render.py`.

Zero pinned skill tokens (`0`). Pure Python 3.10+ stdlib (Pillow optional only for JPEG decode inside
`check-equirect`).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

IMG2THREEJS_ROOT = Path.home() / ".cache" / "skills_hub" / "img2threejs" / "img2threejs"
MAT_REF_PATH = IMG2THREEJS_ROOT / "docs" / "materials" / "material-reference.json"
MAKE_SHEET_SCRIPT = IMG2THREEJS_ROOT / "forge" / "stage4_review" / "make_comparison_sheet.py"
DIAGNOSE_SCRIPT = IMG2THREEJS_ROOT / "forge" / "stage4_review" / "diagnose_render.py"
SKILL_MD = IMG2THREEJS_ROOT / "SKILL.md"


def _safe_env() -> dict[str, str]:
    env = dict(os.environ)
    env.setdefault("TMPDIR", "/data/user/0/ai.antigem/files/usr/tmp")
    return env


def load_material_library() -> dict[str, Any]:
    if not MAT_REF_PATH.is_file():
        raise FileNotFoundError(f"Missing material-reference.json at {MAT_REF_PATH}")
    return json.loads(MAT_REF_PATH.read_text(encoding="utf-8"))


def probe_img2threejs() -> dict[str, Any]:
    present = IMG2THREEJS_ROOT.is_dir() and SKILL_MD.is_file() and MAT_REF_PATH.is_file()
    if not present:
        return {"available": False, "root": str(IMG2THREEJS_ROOT)}
    lib = load_material_library()
    mats = lib.get("materials") or []
    forge_dir = IMG2THREEJS_ROOT / "forge"
    review_scripts = sorted(p.name for p in (forge_dir / "stage4_review").glob("*.py")) if (forge_dir / "stage4_review").is_dir() else []
    grimoire_files = sum(1 for _ in (IMG2THREEJS_ROOT / "grimoire").rglob("*.md")) if (IMG2THREEJS_ROOT / "grimoire").is_dir() else 0
    return {
        "available": True,
        "license": "Apache-2.0",
        "paidGeneratorsSkipped": ["Hyper3D", "Tripo"],
        "root": str(IMG2THREEJS_ROOT),
        "materialsCount": len(mats),
        "reviewGatesCount": len(review_scripts),
        "grimoireDocsCount": grimoire_files,
        "hasComparisonSheet": MAKE_SHEET_SCRIPT.is_file(),
        "hasDiagnoseRender": DIAGNOSE_SCRIPT.is_file(),
    }


def get_material_prior(material_id: str) -> dict[str, Any]:
    lib = load_material_library()
    for m in lib.get("materials") or []:
        if m.get("id") == material_id or material_id in (m.get("aliases") or []):
            return m
    raise KeyError(f"Material '{material_id}' not found in material-reference.json")


def check_equirectangular_texture(img_path: Path) -> dict[str, Any]:
    """Verify a texture is suitable for SphereGeometry equirectangular mapping (2:1, no black corners)."""
    if not img_path.is_file():
        return {"ok": False, "reason": f"File not found: {img_path}"}
    try:
        from PIL import Image  # type: ignore
    except ImportError:
        return {"ok": False, "reason": "Pillow required for JPEG/PNG dimension & corner check"}

    with Image.open(img_path) as im:
        rgb = im.convert("RGB")
        w, h = rgb.size
        ratio = w / max(1, h)
        pad = max(2, min(w, h) // 40)
        corners = [
            rgb.getpixel((pad, pad)),
            rgb.getpixel((w - 1 - pad, pad)),
            rgb.getpixel((pad, h - 1 - pad)),
            rgb.getpixel((w - 1 - pad, h - 1 - pad)),
        ]
        corner_luma = [0.2126 * r + 0.7152 * g + 0.0722 * b for (r, g, b) in corners]
        black_corners = sum(1 for lum in corner_luma if lum < 6.0)

    issues: list[str] = []
    if not (1.85 <= ratio <= 2.15):
        issues.append(f"aspect_ratio={ratio:.3f} (expected ~2.000 equirectangular 2:1 map, got {w}x{h})")
    if black_corners >= 3:
        issues.append(f"black_corners={black_corners}/4 (looks like cropped round planet on black space, not unwrapped map!)")
    return {
        "ok": len(issues) == 0,
        "path": str(img_path),
        "width": w,
        "height": h,
        "aspectRatio": round(ratio, 3),
        "cornerLuma": [round(x, 1) for x in corner_luma],
        "issues": issues,
    }


def make_comparison_sheet(ref_path: Path, render_path: Path, out_path: Path, label: str = "img2threejs-qa") -> int:
    if not MAKE_SHEET_SCRIPT.is_file():
        raise FileNotFoundError(f"Missing {MAKE_SHEET_SCRIPT}")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    res = subprocess.run(
        [
            sys.executable,
            str(MAKE_SHEET_SCRIPT),
            "--reference", str(ref_path),
            "--render", str(render_path),
            "--output", str(out_path),
            "--label", label,
        ],
        env=_safe_env(),
    )
    return res.returncode


def run_diagnose_render(extra_args: list[str]) -> int:
    if not DIAGNOSE_SCRIPT.is_file():
        raise FileNotFoundError(f"Missing {DIAGNOSE_SCRIPT}")
    res = subprocess.run([sys.executable, str(DIAGNOSE_SCRIPT), *extra_args], env=_safe_env())
    return res.returncode


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Bridge to cached img2threejs pure-code procedural 3D core")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("probe")
    sub.add_parser("materials")
    p_mat = sub.add_parser("material")
    p_mat.add_argument("id")
    p_eq = sub.add_parser("check-equirect")
    p_eq.add_argument("image", type=Path)
    p_sheet = sub.add_parser("sheet")
    p_sheet.add_argument("reference", type=Path)
    p_sheet.add_argument("render", type=Path)
    p_sheet.add_argument("output", type=Path)
    p_sheet.add_argument("--label", default="img2threejs-qa")
    p_diag = sub.add_parser("diagnose")
    p_diag.add_argument("args", nargs=argparse.REMAINDER)

    ns = ap.parse_args(argv)
    if ns.cmd == "probe":
        print(json.dumps(probe_img2threejs(), indent=2))
        return 0
    if ns.cmd == "materials":
        lib = load_material_library()
        for m in lib.get("materials") or []:
            print(f"{m['id']}\t{m['family']}/{m['subtype']}")
        return 0
    if ns.cmd == "material":
        print(json.dumps(get_material_prior(ns.id), indent=2))
        return 0
    if ns.cmd == "check-equirect":
        out = check_equirectangular_texture(ns.image)
        print(json.dumps(out, indent=2))
        return 0 if out["ok"] else 2
    if ns.cmd == "sheet":
        return make_comparison_sheet(ns.reference, ns.render, ns.output, label=ns.label)
    if ns.cmd == "diagnose":
        return run_diagnose_render(ns.args)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
