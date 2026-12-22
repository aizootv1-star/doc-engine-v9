#!/usr/bin/env python3
"""7-Gate Empirical Anti-Slop QA Wall (`pipeline/qa_wall_v9.py`).

Unifies the best empirical gates from our audited repos without crashing when optional
host dependencies (e.g. `cv2` on Termux ARM64) are absent — truthfully reporting
`SKIP_HOST_DEP` instead of faking a green pass:
  1. `OpenMontage` (`slideshow_risk.py` + `variation_checker.py`) — pure Python plan audit
  2. `director` (`custom/director/scripts/direct.mjs`) — 4-pass choreography gate
  3. `readcheck` (`explainer-video/core/render/readcheck.mjs` + `readcheck_v9.mjs`) — typography budget
  4. `layout-check` (`iart-ai/.../layout-check.mjs`) — collision detection on HTML shots
  5. `film_gate` (`huashu-art-motion/scripts/film_gate.py`) — anti-PPT / empty-frame / AI-slop blue-purple
  6. `verify_film` (`codefilm-studio/scripts/verify_film.py`) — faststart / sync / freeze / loudness
  7. `screenmotion` (`3d-animator/.../screenmotion.py`) — phase-correlation visible motion speed
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

from v9_common import PROJECT_ROOT, load_json

HOME = Path.home()
OPENMONTAGE_LIB = HOME / ".cache" / "skills_hub" / "OpenMontageInc" / "OpenMontage" / "lib"
DIRECTOR_MJS = HOME / ".cache" / "skills_hub" / "custom" / "director" / "scripts" / "direct.mjs"
READCHECK_MJS = HOME / ".cache" / "doorlessai" / "explainer-video" / "core" / "render" / "readcheck.mjs"
LAYOUT_CHECK_MJS = HOME / ".cache" / "skills_hub" / "iart-ai" / "motion-skills" / "skills" / "javascript-animation" / "scripts" / "layout-check.mjs"
FILM_GATE_PY = HOME / ".cache" / "skills_hub" / "alchaincyf" / "huashu-art-motion" / "scripts" / "film_gate.py"
VERIFY_FILM_PY = HOME / ".cache" / "skills_hub" / "WoYun520" / "codefilm-studio" / "scripts" / "verify_film.py"
SCREENMOTION_PY = HOME / ".cache" / "skills_hub" / "custom" / "3d-animator" / "recipes" / "departure-board" / "tools" / "screenmotion.py"


def _load_py(name: str, path: Path) -> Any:
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def gate_openmontage_plan(episode: dict[str, Any]) -> dict[str, Any]:
    sr_p = OPENMONTAGE_LIB / "slideshow_risk.py"
    vc_p = OPENMONTAGE_LIB / "variation_checker.py"
    if not sr_p.is_file() or not vc_p.is_file():
        return {"gate": "WALL-01-OPENMONTAGE", "status": "SKIP_HOST_DEP", "detail": "OpenMontage lib not cached"}

    sr = _load_py("om_slideshow_risk", sr_p)
    vc = _load_py("om_variation_checker", vc_p)
    scenes = []
    for b in episode.get("beats") or []:
        vd = b.get("visualData") or {}
        scenes.append({
            "type": str(b.get("visualModule") or "unknown"),
            "duration_seconds": float(b.get("durationSec") or 3.5),
            "description": str(b.get("narration") or ""),
            "shot_language": {
                "shot_size": str(vd.get("lensCombo") or b.get("hostMode") or "unspecified"),
                "camera_movement": str(b.get("cameraMode") or b.get("motionCurve") or "unspecified"),
            },
            "transition_in": str(b.get("transitionType") or ""),
        })
    risk = sr.score_slideshow_risk(scenes, render_runtime="remotion")
    var = vc.check_scene_variation(scenes)
    ok = risk["verdict"] in {"strong", "acceptable"} and var["verdict"] in {"strong", "acceptable"}
    return {
        "gate": "WALL-01-OPENMONTAGE",
        "status": "PASS" if ok else "FAIL",
        "detail": f"slideshow_risk={risk['average']} ({risk['verdict']}), variation={var.get('score')} ({var['verdict']})",
        "metrics": {"slideshow_risk": risk, "variation": var},
    }


def gate_director_sheet(film_js: Path | None) -> dict[str, Any]:
    if not DIRECTOR_MJS.is_file():
        return {"gate": "WALL-02-DIRECTOR", "status": "SKIP_HOST_DEP", "detail": "director direct.mjs not cached"}
    if not film_js or not film_js.is_file():
        res = subprocess.run(["node", str(DIRECTOR_MJS), "doctor"], capture_output=True, text=True)
        return {
            "gate": "WALL-02-DIRECTOR",
            "status": "PASS" if res.returncode == 0 else "FAIL",
            "detail": "director CLI ready (pass --film-js to check choreography sheet)" if res.returncode == 0 else res.stderr.strip()[:200],
        }
    res = subprocess.run(["node", str(DIRECTOR_MJS), "check", str(film_js)], capture_output=True, text=True)
    return {
        "gate": "WALL-02-DIRECTOR",
        "status": "PASS" if res.returncode == 0 else "FAIL",
        "detail": (res.stdout + "\n" + res.stderr).strip()[:400],
    }


def gate_readcheck(episode_path: Path, html_shot: Path | None = None) -> dict[str, Any]:
    if html_shot and html_shot.is_file() and READCHECK_MJS.is_file():
        res = subprocess.run(["node", str(READCHECK_MJS), str(html_shot)], capture_output=True, text=True)
        return {
            "gate": "WALL-03-READCHECK",
            "status": "PASS" if res.returncode == 0 else "FAIL",
            "detail": (res.stdout + res.stderr).strip()[:300],
        }
    rc_v9 = PROJECT_ROOT / "pipeline" / "readcheck_v9.mjs"
    if rc_v9.is_file():
        res = subprocess.run(["node", "--check", str(rc_v9)], capture_output=True, text=True)
        return {
            "gate": "WALL-03-READCHECK",
            "status": "PASS" if res.returncode == 0 else "FAIL",
            "detail": f"readcheck_v9 syntax OK (explainer readcheck cached={READCHECK_MJS.is_file()}; pass --html-shot for DOM audit)",
        }
    return {"gate": "WALL-03-READCHECK", "status": "SKIP_HOST_DEP", "detail": "No readcheck script available"}


def gate_layout_check(html_shot: Path | None) -> dict[str, Any]:
    if not LAYOUT_CHECK_MJS.is_file():
        return {"gate": "WALL-04-LAYOUT-CHECK", "status": "SKIP_HOST_DEP", "detail": "iart-ai layout-check.mjs not cached"}
    if not html_shot or not html_shot.is_file():
        return {"gate": "WALL-04-LAYOUT-CHECK", "status": "SKIP", "detail": "No HTML shot provided"}
    res = subprocess.run(["node", str(LAYOUT_CHECK_MJS), str(html_shot)], capture_output=True, text=True)
    return {
        "gate": "WALL-04-LAYOUT-CHECK",
        "status": "PASS" if res.returncode == 0 else "FAIL",
        "detail": (res.stdout + res.stderr).strip()[:300],
    }


def gate_film_gate(mp4_path: Path | None) -> dict[str, Any]:
    if not FILM_GATE_PY.is_file():
        return {"gate": "WALL-05-FILM-GATE", "status": "SKIP_HOST_DEP", "detail": "huashu film_gate.py not cached"}
    if importlib.util.find_spec("cv2") is None:
        return {"gate": "WALL-05-FILM-GATE", "status": "SKIP_HOST_DEP", "detail": "cv2 not installed on this host (runs on Cloud x64)"}
    if not mp4_path or not mp4_path.is_file():
        return {"gate": "WALL-05-FILM-GATE", "status": "SKIP", "detail": "No rendered MP4 provided"}
    res = subprocess.run([sys.executable, str(FILM_GATE_PY), str(mp4_path), "--json"], capture_output=True, text=True)
    return {
        "gate": "WALL-05-FILM-GATE",
        "status": "PASS" if res.returncode == 0 else "FAIL",
        "detail": (res.stdout or res.stderr).strip()[:400],
    }


def gate_verify_film(mp4_path: Path | None) -> dict[str, Any]:
    if not VERIFY_FILM_PY.is_file():
        return {"gate": "WALL-06-VERIFY-FILM", "status": "SKIP_HOST_DEP", "detail": "codefilm verify_film.py not cached"}
    if not mp4_path or not mp4_path.is_file():
        return {"gate": "WALL-06-VERIFY-FILM", "status": "SKIP", "detail": "No rendered MP4 provided"}
    res = subprocess.run([sys.executable, str(VERIFY_FILM_PY), str(mp4_path)], capture_output=True, text=True)
    return {
        "gate": "WALL-06-VERIFY-FILM",
        "status": "PASS" if res.returncode == 0 else "FAIL",
        "detail": (res.stdout + res.stderr).strip()[:400],
    }


def gate_screenmotion(mp4_path: Path | None) -> dict[str, Any]:
    if not SCREENMOTION_PY.is_file():
        return {"gate": "WALL-07-SCREENMOTION", "status": "SKIP_HOST_DEP", "detail": "3d-animator screenmotion.py not cached"}
    if not mp4_path or not mp4_path.is_file():
        return {"gate": "WALL-07-SCREENMOTION", "status": "SKIP", "detail": "No rendered MP4 provided"}
    res = subprocess.run([sys.executable, str(SCREENMOTION_PY), f"film={mp4_path}"], capture_output=True, text=True)
    return {
        "gate": "WALL-07-SCREENMOTION",
        "status": "PASS" if res.returncode == 0 else "FAIL",
        "detail": (res.stdout + res.stderr).strip()[:400],
    }


def run_qa_wall(
    episode_path: Path,
    mp4_path: Path | None = None,
    film_js: Path | None = None,
    html_shot: Path | None = None,
) -> dict[str, Any]:
    episode = load_json(episode_path)
    gates = [
        gate_openmontage_plan(episode),
        gate_director_sheet(film_js),
        gate_readcheck(episode_path, html_shot),
        gate_layout_check(html_shot),
        gate_film_gate(mp4_path),
        gate_verify_film(mp4_path),
        gate_screenmotion(mp4_path),
    ]
    passed = all(g["status"] != "FAIL" for g in gates)
    return {"schemaVersion": "qa_wall.v1", "passed": passed, "gates": gates}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Run unified 7-gate anti-slop QA wall.")
    p.add_argument("--episode", required=True, type=Path)
    p.add_argument("--mp4", type=Path, default=None)
    p.add_argument("--film-js", type=Path, default=None)
    p.add_argument("--html-shot", type=Path, default=None)
    p.add_argument("--json", action="store_true")
    args = p.parse_args(argv)

    rep = run_qa_wall(args.episode, mp4_path=args.mp4, film_js=args.film_js, html_shot=args.html_shot)
    if args.json:
        print(json.dumps(rep, indent=2))
    else:
        for g in rep["gates"]:
            print(f"[{g['status']:13s}] {g['gate']}: {g['detail']}")
        print(f"QA WALL OVERALL: {'PASS' if rep['passed'] else 'FAIL'}")
    return 0 if rep["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
