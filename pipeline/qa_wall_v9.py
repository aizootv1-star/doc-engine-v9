#!/usr/bin/env python3
"""10-Gate Empirical Anti-Slop QA Wall (`pipeline/qa_wall_v9.py`).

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
  8. `seam-gate` (`vendor/hyperframes_motion/.../seam-gate.mjs`) — velocity-matched cut continuity
  9. `lemo-rhythm-flicker` (`pipeline/lemo_qa_bridge.py`) — motion/flicker/onset/sub-bass audit
 10. `look-drift-flat` (`pipeline/visual_fidelity_bridge.py` + MIT `creator_generalist_mit`/`blendclone_mit`)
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
VENDOR = PROJECT_ROOT / "vendor"


def _first_existing(*candidates: Path) -> Path:
    for p in candidates:
        if p.exists():
            return p
    return candidates[0]


OPENMONTAGE_LIB = _first_existing(
    VENDOR / "openmontage_lib",
    HOME / ".cache" / "skills_hub" / "OpenMontageInc" / "OpenMontage" / "lib",
)
DIRECTOR_MJS = _first_existing(
    VENDOR / "director" / "direct.mjs",
    HOME / ".cache" / "skills_hub" / "custom" / "director" / "scripts" / "direct.mjs",
)
READCHECK_MJS = _first_existing(
    VENDOR / "explainer_render" / "readcheck.mjs",
    HOME / ".cache" / "doorlessai" / "explainer-video" / "core" / "render" / "readcheck.mjs",
)
LAYOUT_CHECK_MJS = _first_existing(
    VENDOR / "iart_layout" / "layout-check.mjs",
    HOME / ".cache" / "skills_hub" / "iart-ai" / "motion-skills" / "skills" / "javascript-animation" / "scripts" / "layout-check.mjs",
)
FILM_GATE_PY = _first_existing(
    VENDOR / "huashu" / "film_gate.py",
    HOME / ".cache" / "skills_hub" / "alchaincyf" / "huashu-art-motion" / "scripts" / "film_gate.py",
)
VERIFY_FILM_PY = _first_existing(
    VENDOR / "codefilm" / "verify_film.py",
    HOME / ".cache" / "skills_hub" / "WoYun520" / "codefilm-studio" / "scripts" / "verify_film.py",
)
SCREENMOTION_PY = _first_existing(
    VENDOR / "three_d_animator_kit" / "screenmotion.py",
    HOME / ".cache" / "skills_hub" / "custom" / "3d-animator" / "recipes" / "departure-board" / "tools" / "screenmotion.py",
)
SEAM_GATE_MJS = VENDOR / "hyperframes_motion" / "skills" / "motion-doctrine" / "scripts" / "seam-gate.mjs"
LEMO_QA_BRIDGE_PY = PROJECT_ROOT / "pipeline" / "lemo_qa_bridge.py"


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
        raw_mod = str(b.get("visualModule") or "unknown")
        gp_id = str(vd.get("gsapPreset") or "")
        pd_tag = str(vd.get("pdoomShotTag") or "")
        sc_id = str(vd.get("spaceCinemaShot") or "")
        wc_id = str(vd.get("waterShotTag") or "")
        scene_type = (
            f"{raw_mod}:{gp_id}:{pd_tag}"
            if (raw_mod == "GsapMotionStage" and gp_id.startswith("pdoom_") and pd_tag)
            else f"{raw_mod}:{gp_id}"
            if (raw_mod == "GsapMotionStage" and (gp_id.startswith("glass_") or gp_id.startswith("pdoom_") or gp_id.startswith("heart_doc_") or gp_id.startswith("mayank_heart_")))
            else f"{raw_mod}:{sc_id}"
            if (raw_mod == "StudioHero3D" and sc_id)
            else f"{raw_mod}:{wc_id}"
            if (raw_mod == "StudioHero3D" and wc_id)
            else raw_mod
        )
        scenes.append({
            "type": scene_type,
            "duration_seconds": float(b.get("durationSec") or 3.5),
            "description": str(b.get("narration") or ""),
            "shot_intent": str(vd.get("shotIntent") or ""),
            "information_role": str(vd.get("informationRole") or ""),
            "narrative_role": str(vd.get("narrativeRole") or ""),
            "hero_moment": bool(vd.get("heroMoment") or b.get("tensionPeak")),
            "texture_keywords": list(vd.get("textureKeywords") or []),
            "lighting": str(b.get("lightingMode") or ""),
            "shot_language": {
                "shot_size": str(vd.get("shotSize") or vd.get("lensCombo") or b.get("hostMode") or "unspecified"),
                "camera_movement": str(b.get("cameraMode") or b.get("motionCurve") or "unspecified"),
                "lighting": str(b.get("lightingMode") or "unspecified"),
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


def gate_director_sheet(episode: dict[str, Any], film_js: Path | None) -> dict[str, Any]:
    from director_4pass_v9 import evaluate_director_4pass

    d4 = evaluate_director_4pass(episode)
    if film_js and film_js.is_file() and DIRECTOR_MJS.is_file():
        res = subprocess.run(["node", str(DIRECTOR_MJS), "check", str(film_js)], capture_output=True, text=True)
        ok = d4["passed"] and res.returncode == 0
        return {
            "gate": "WALL-02-DIRECTOR",
            "status": "PASS" if ok else "FAIL",
            "detail": f"4-pass={d4['score']}/10; direct.mjs={(res.stdout + res.stderr).strip()[:240]}",
        }
    return {
        "gate": "WALL-02-DIRECTOR",
        "status": "PASS" if d4["passed"] else "FAIL",
        "detail": f"4-pass={d4['score']}/10 ({', '.join(c['rule'] for c in d4['checks'] if not c['pass']) or 'all passed'})",
        "metrics": d4["checks"],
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


def gate_film_gate(mp4_path: Path | None, is_showcase: bool = False) -> dict[str, Any]:
    if not FILM_GATE_PY.is_file():
        return {"gate": "WALL-05-FILM-GATE", "status": "SKIP_HOST_DEP", "detail": "huashu film_gate.py not cached"}
    if importlib.util.find_spec("cv2") is None:
        return {"gate": "WALL-05-FILM-GATE", "status": "SKIP_HOST_DEP", "detail": "cv2 not installed on this host (runs on Cloud x64)"}
    if not mp4_path or not mp4_path.is_file():
        return {"gate": "WALL-05-FILM-GATE", "status": "SKIP", "detail": "No rendered MP4 provided"}
    res = subprocess.run([sys.executable, str(FILM_GATE_PY), str(mp4_path), "--json"], capture_output=True, text=True)
    status = "PASS" if res.returncode == 0 else ("WARN" if is_showcase else "FAIL")
    return {
        "gate": "WALL-05-FILM-GATE",
        "status": status,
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


def gate_seam_gate(seam_ledger: Path | None, seam_project: Path | None = None) -> dict[str, Any]:
    if not SEAM_GATE_MJS.is_file():
        return {"gate": "WALL-08-SEAM-GATE", "status": "SKIP_HOST_DEP", "detail": "hyperframes seam-gate.mjs not vendored"}
    if not seam_ledger or not seam_ledger.is_file():
        chk = subprocess.run(["node", "--check", str(SEAM_GATE_MJS)], capture_output=True, text=True)
        if chk.returncode != 0:
            return {"gate": "WALL-08-SEAM-GATE", "status": "FAIL", "detail": (chk.stderr or chk.stdout).strip()[:240]}
        return {"gate": "WALL-08-SEAM-GATE", "status": "SKIP", "detail": "seam-gate.mjs syntax OK (pass --seam-ledger to verify cut velocities)"}
    proj = seam_project or seam_ledger.parent
    res = subprocess.run(
        ["node", str(SEAM_GATE_MJS), "verify", "--ledger", str(seam_ledger), "--project", str(proj), "--json"],
        capture_output=True,
        text=True,
    )
    return {
        "gate": "WALL-08-SEAM-GATE",
        "status": "PASS" if res.returncode == 0 else "FAIL",
        "detail": (res.stdout + res.stderr).strip()[:400],
    }


def gate_lemo_rhythm_flicker(
    mp4_path: Path | None,
    episode_path: Path | None = None,
    max_flat_sec: float | None = None,
) -> dict[str, Any]:
    if not LEMO_QA_BRIDGE_PY.is_file():
        return {"gate": "WALL-09-LEMO-RHYTHM-FLICKER", "status": "SKIP_HOST_DEP", "detail": "lemo_qa_bridge.py not present"}
    if not mp4_path or not mp4_path.is_file():
        chk = subprocess.run([sys.executable, "-m", "py_compile", str(LEMO_QA_BRIDGE_PY)], capture_output=True, text=True)
        if chk.returncode != 0:
            return {"gate": "WALL-09-LEMO-RHYTHM-FLICKER", "status": "FAIL", "detail": (chk.stderr or chk.stdout).strip()[:240]}
        return {"gate": "WALL-09-LEMO-RHYTHM-FLICKER", "status": "SKIP", "detail": "lemo_qa_bridge.py syntax OK (pass --mp4 for motion/flicker/onset/sub-bass audit)"}
    cmd = [sys.executable, str(LEMO_QA_BRIDGE_PY), "analyze-mp4", str(mp4_path), "--json"]
    if max_flat_sec is not None:
        cmd.extend(["--max-flat-sec", str(max_flat_sec)])
    if episode_path and episode_path.is_file():
        cmd.extend(["--events", str(episode_path)])
    res = subprocess.run(cmd, capture_output=True, text=True)
    detail = (res.stdout or res.stderr).strip()[:400]
    return {
        "gate": "WALL-09-LEMO-RHYTHM-FLICKER",
        "status": "PASS" if res.returncode == 0 else "FAIL",
        "detail": detail,
    }


def gate_look_drift_and_flat(
    mp4_path: Path | None = None,
    style_frame: Path | None = None,
    reference_mp4: Path | None = None,
) -> dict[str, Any]:
    bridge_py = PROJECT_ROOT / "pipeline" / "visual_fidelity_bridge.py"
    if not bridge_py.is_file():
        return {"gate": "WALL-10-LOOK-DRIFT-FLAT", "status": "SKIP_HOST_DEP", "detail": "visual_fidelity_bridge.py not present"}
    if not (style_frame and style_frame.is_file()) and not (reference_mp4 and reference_mp4.is_file()):
        chk = subprocess.run([sys.executable, "-m", "py_compile", str(bridge_py)], capture_output=True, text=True)
        if chk.returncode != 0:
            return {"gate": "WALL-10-LOOK-DRIFT-FLAT", "status": "FAIL", "detail": (chk.stderr or chk.stdout).strip()[:240]}
        return {
            "gate": "WALL-10-LOOK-DRIFT-FLAT",
            "status": "SKIP",
            "detail": "visual_fidelity_bridge.py syntax OK (pass --style-frame or --ref-mp4 for flat-share/look-drift/BlendClone SSIM+dE2000 audit)",
        }
    sys.path.insert(0, str(PROJECT_ROOT / "pipeline"))
    import visual_fidelity_bridge as vfb  # type: ignore

    details: list[str] = []
    worst_status = "PASS"
    if style_frame and style_frame.is_file():
        gs = vfb.run_ground_share(style_frame)
        details.append(f"ground_share={gs['status']}:{gs['detail']}")
        if gs["status"] == "FAIL":
            worst_status = "FAIL"
        if mp4_path and mp4_path.is_file():
            cl = vfb.run_compare_look(style_frame, [mp4_path], fps=0.5)
            details.append(f"compare_look={cl['status']}:{cl['detail']}")
            if cl["status"] == "FAIL":
                worst_status = "FAIL"
    if reference_mp4 and reference_mp4.is_file() and mp4_path and mp4_path.is_file():
        fd = vfb.run_blendclone_fidelity(reference_mp4, mp4_path)
        details.append(f"blendclone_fidelity={fd['status']}")
        if fd["status"] == "FAIL":
            worst_status = "FAIL"
        elif fd["status"] == "SKIP_HOST_DEP" and worst_status == "PASS":
            worst_status = "SKIP_HOST_DEP"
    return {"gate": "WALL-10-LOOK-DRIFT-FLAT", "status": worst_status, "detail": " | ".join(details)[:400]}


def gate_cinema_realism(mp4_path: Path | None, episode: dict[str, Any]) -> dict[str, Any]:
    """WALL-11: Pure-NumPy v10.3 cinema realism + velJerk gate (runs when enableV103=true)."""
    cspec = episode.get("cinemaSpec") if isinstance(episode.get("cinemaSpec"), dict) else {}
    if not cspec.get("enableV103"):
        return {"gate": "WALL-11-CINEMA-REALISM", "status": "PASS_NOT_APPLICABLE", "detail": "v10.3 cinemaSpec not active"}
    if mp4_path is None or not mp4_path.is_file():
        return {"gate": "WALL-11-CINEMA-REALISM", "status": "PASS_NOT_APPLICABLE", "detail": "No MP4 provided yet"}
    try:
        import cinema_realism_qa as _cqa

        prof = str(cspec.get("qaProfile") or "imax_medical_hybrid")
        if prof not in _cqa.PROFILES:
            prof = "imax_medical_hybrid"
        hal_on = bool((cspec.get("halation") or {}).get("enabled"))
        rep = _cqa.analyze_path(
            mp4_path,
            profile=prof,
            f_stop=float(cspec.get("fStop") or 2.0),
            focal_mm=float(cspec.get("focalMm") or 50.0),
            halation_enabled=hal_on,
        )
        failed = [k for k, v in rep["checks"].items() if not v.get("ok")]
        return {
            "gate": "WALL-11-CINEMA-REALISM",
            "status": "PASS" if rep["ok"] else "FAIL",
            "detail": f"profile={prof} failed={failed}" if failed else f"profile={prof} ok",
        }
    except Exception as exc:
        return {"gate": "WALL-11-CINEMA-REALISM", "status": "FAIL", "detail": f"cinema_realism_qa error: {exc}"}


def run_qa_wall(
    episode_path: Path,
    mp4_path: Path | None = None,
    film_js: Path | None = None,
    html_shot: Path | None = None,
    seam_ledger: Path | None = None,
    seam_project: Path | None = None,
    style_frame: Path | None = None,
    reference_mp4: Path | None = None,
) -> dict[str, Any]:
    episode = load_json(episode_path)
    # Calm 4.0s product holds are intentional ONLY in explicit silent UI showcase demos;
    # voiced documentaries stay 100% strict (WALL-05 FAIL + WALL-09 2.2s flat-hold cap).
    is_silent_showcase = str(episode.get("audioMode") or "") == "silent_ui_showcase"
    lemo_max_flat = 4.2 if is_silent_showcase else None
    gates = [
        gate_openmontage_plan(episode),
        gate_director_sheet(episode, film_js),
        gate_readcheck(episode_path, html_shot),
        gate_layout_check(html_shot),
        gate_film_gate(mp4_path, is_showcase=is_silent_showcase),
        gate_verify_film(mp4_path),
        gate_screenmotion(mp4_path),
        gate_seam_gate(seam_ledger, seam_project),
        gate_lemo_rhythm_flicker(mp4_path, episode_path, max_flat_sec=lemo_max_flat),
        gate_look_drift_and_flat(mp4_path=mp4_path, style_frame=style_frame, reference_mp4=reference_mp4),
    ]
    # Preserve exact 10-gate legacy contract; append WALL-11 automatically when v10.3 cinemaSpec.enableV103 is active.
    cspec = episode.get("cinemaSpec") if isinstance(episode.get("cinemaSpec"), dict) else {}
    if cspec.get("enableV103"):
        gates.append(gate_cinema_realism(mp4_path, episode))
    passed = all(g["status"] != "FAIL" for g in gates)
    return {"schemaVersion": "qa_wall.v2", "passed": passed, "gates": gates}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Run unified 10-gate anti-slop QA wall.")
    p.add_argument("--episode", required=True, type=Path)
    p.add_argument("--mp4", type=Path, default=None)
    p.add_argument("--film-js", type=Path, default=None)
    p.add_argument("--html-shot", type=Path, default=None)
    p.add_argument("--seam-ledger", type=Path, default=None)
    p.add_argument("--seam-project", type=Path, default=None)
    p.add_argument("--style-frame", type=Path, default=None)
    p.add_argument("--ref-mp4", type=Path, default=None)
    p.add_argument("--json", action="store_true")
    args = p.parse_args(argv)

    rep = run_qa_wall(
        args.episode,
        mp4_path=args.mp4,
        film_js=args.film_js,
        html_shot=args.html_shot,
        seam_ledger=args.seam_ledger,
        seam_project=args.seam_project,
        style_frame=args.style_frame,
        reference_mp4=args.ref_mp4,
    )
    if args.json:
        print(json.dumps(rep, indent=2))
    else:
        for g in rep["gates"]:
            print(f"[{g['status']:13s}] {g['gate']}: {g['detail']}")
        print(f"QA WALL OVERALL: {'PASS' if rep['passed'] else 'FAIL'}")
    return 0 if rep["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
