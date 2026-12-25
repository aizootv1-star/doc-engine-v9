#!/usr/bin/env python3
"""Unbypassable Unified Factory Gate (`pipeline/factory_gate.py`).

Every stills check, MP4 cloud render, and CI verify passes through this single gate:
  1. `LESSONS_LEDGER` — ALL 15+ permanent anti-amnesia regression guards
  2. `NO_SCRATCH_BYPASS` — blocks unavailable engines (`ltx-video`, `vork`, etc.) & lone scratch plans
  3. `SCHEMA` + `CLAIMS` + `AD_SAFETY` (when `--episode` is passed)
  4. `DIRECTOR_4PASS_STRICT` (`>= 8/10` with real camera diversity & >=50% 3-layer depth)
  5. `QA_WALL_7GATE` (`vendor/`-backed: OpenMontage, director, readcheck, layout-check, film_gate, verify_film, screenmotion)
  6. `EQUIRECT_TEXTURES` — scans any sphere/globe texture under `public/subsea-v4/*earth*`
  7. `STILLS_RECEIPT` (optional `--require-stills-receipt` before final MP4 video renders!)
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from director_4pass_v9 import evaluate_director_4pass
from lessons_ledger import run_lessons_checks
from qa_wall_v9 import run_qa_wall
from v9_common import PROJECT_ROOT, load_json
from validate_schema import validate_episode_schema

BANNED_SILENT_ENGINES = frozenset({"ltx-video", "vork", "sculta-bonedry", "jolteon", "effectcraft", "filmcraft", "earshot-cli", "claude-draw"})
TEMPLATE_DEMO_RISK_ENGINES = frozenset({"explainer-video", "cpp-3d", "webgpu-vrooom", "banana3-25d", "hyperframes"})


def _resolve_existing_source(raw: str | None) -> Path | None:
    if not raw or not str(raw).strip():
        return None
    cand = Path(str(raw).strip())
    if cand.is_file():
        return cand
    rel = PROJECT_ROOT / cand
    return rel if rel.is_file() else None


def _check_no_template_demo(
    episode_path: Path,
    episode: dict[str, Any],
    allow_template_demo: bool = False,
    require_custom_sources: bool = False,
) -> dict[str, Any]:
    if allow_template_demo:
        return {"ok": True, "issues": [], "detail": "override (--allow-template-demo)"}
    issues: list[str] = []
    plan_path = episode_path.parent / "render_plan.json"
    if plan_path.is_file():
        plan = load_json(plan_path)
        for shot in (plan.get("workloads") or {}).get("github_cpu_shots") or []:
            eng = str(shot.get("render_engine") or "").strip().lower()
            if eng not in TEMPLATE_DEMO_RISK_ENGINES:
                continue
            bid = str(shot.get("beat_id") or "?")
            src = shot.get("source_file")
            if _resolve_existing_source(src) is None:
                issues.append(
                    f"Beat {bid} ({eng}/{shot.get('engine_style_id') or '?'}): missing custom source_file "
                    f"(got {src!r}); refusing raw built-in template demo"
                )
    if require_custom_sources:
        for b in episode.get("beats") or []:
            vd = b.get("visualData") or {}
            eng = str(vd.get("renderEngine") or "").strip().lower()
            if eng not in TEMPLATE_DEMO_RISK_ENGINES:
                continue
            src = vd.get("sourceFile") or vd.get("source_file")
            if _resolve_existing_source(src) is None:
                issues.append(
                    f"Beat {b.get('id')} ({eng}/{vd.get('engineStyleId') or '?'}): missing visualData.sourceFile "
                    "(require_custom_sources=True)"
                )
    return {"ok": len(issues) == 0, "issues": issues, "detail": "ok" if not issues else "; ".join(issues[:4])}


def _check_no_bypass(episode: dict[str, Any], allow_preview_fallback: bool = False) -> dict[str, Any]:
    issues: list[str] = []
    beats = list(episode.get("beats") or [])
    if not beats:
        return {"ok": False, "issues": ["Episode has zero beats"]}
    if not allow_preview_fallback:
        for b in beats:
            eng = str((b.get("visualData") or {}).get("renderEngine") or "").strip().lower()
            if eng in BANNED_SILENT_ENGINES:
                issues.append(f"Beat {b.get('id')}: unavailable engine '{eng}' forbidden without --allow-preview-fallback")
    return {"ok": len(issues) == 0, "issues": issues}


def _check_equirect_assets() -> dict[str, Any]:
    sys.path.insert(0, str(PROJECT_ROOT / "pipeline"))
    import img2threejs_bridge as i2t  # type: ignore

    bad: list[str] = []
    checked = 0
    for p in PROJECT_ROOT.glob("public/**/*earth*.*"):
        if p.suffix.lower() not in {".jpg", ".jpeg", ".png"}:
            continue
        checked += 1
        res = i2t.check_equirectangular_texture(p)
        if not res.get("ok"):
            bad.append(f"{p.relative_to(PROJECT_ROOT)}: {'; '.join(res.get('issues') or ['invalid'])}")
    return {"ok": len(bad) == 0, "checked": checked, "issues": bad}


def run_factory_gate(
    episode_path: Path | None = None,
    mp4_path: Path | None = None,
    require_stills_receipt: bool = False,
    allow_preview_fallback: bool = False,
    allow_template_demo: bool = False,
    require_custom_sources: bool = False,
) -> dict[str, Any]:
    checks: list[dict[str, Any]] = []

    # 1. Persistent anti-amnesia lessons ledger
    ll = run_lessons_checks(PROJECT_ROOT)
    checks.append({
        "gate": "GATE-01-LESSONS-LEDGER",
        "ok": ll["ok"],
        "detail": f"{ll['passed']}/{ll['total']} lessons passing" + ("" if ll["ok"] else f" (failed: {[r['id'] for r in ll['results'] if not r['pass']]})"),
    })

    # 2. Equirectangular texture check across all earth/globe maps in public/
    eq = _check_equirect_assets()
    checks.append({
        "gate": "GATE-02-EQUIRECT-ASSETS",
        "ok": eq["ok"],
        "detail": f"checked={eq['checked']}" + ("" if eq["ok"] else f" issues={eq['issues']}"),
    })

    # 3. Episode-level gates (when episode provided)
    if episode_path is not None:
        if not episode_path.is_file():
            checks.append({"gate": "GATE-03-EPISODE-EXISTS", "ok": False, "detail": f"Missing {episode_path}"})
        else:
            ep = load_json(episode_path)
            nb = _check_no_bypass(ep, allow_preview_fallback=allow_preview_fallback)
            checks.append({
                "gate": "GATE-03-NO-SCRATCH-BYPASS",
                "ok": nb["ok"],
                "detail": "ok" if nb["ok"] else "; ".join(nb["issues"][:4]),
            })

            s_errs, _s_warns = validate_episode_schema(ep)
            checks.append({
                "gate": "GATE-03B-SCHEMA-STRICT",
                "ok": len(s_errs) == 0,
                "detail": "ok" if not s_errs else "; ".join(s_errs[:4]),
            })

            td_chk = _check_no_template_demo(
                episode_path,
                ep,
                allow_template_demo=allow_template_demo,
                require_custom_sources=require_custom_sources,
            )
            checks.append({
                "gate": "GATE-03C-NO-TEMPLATE-DEMO",
                "ok": td_chk["ok"],
                "detail": td_chk["detail"],
            })

            d4 = evaluate_director_4pass(ep)
            checks.append({
                "gate": "GATE-04-DIRECTOR-4PASS-STRICT",
                "ok": bool(d4["passed"]),
                "detail": f"score={d4['score']}/10" + ("" if d4["passed"] else f" failed={[c['rule'] for c in d4['checks'] if not c['pass']]}"),
            })

            wall = run_qa_wall(episode_path, mp4_path=mp4_path)
            checks.append({
                "gate": "GATE-05-QA-WALL-7GATE",
                "ok": bool(wall["passed"]),
                "detail": ", ".join(f"{g['gate']}={g['status']}" for g in wall["gates"]),
            })

            if require_stills_receipt:
                rc = episode_path.parent / "plan" / "stills_approved.json"
                rc_ok = rc.is_file() and bool(load_json(rc).get("approved", False))
                checks.append({
                    "gate": "GATE-06-STILLS-APPROVAL-RECEIPT",
                    "ok": rc_ok,
                    "detail": f"ok ({rc})" if rc_ok else f"BLOCKED: missing approved {rc} (inspect stills before full MP4 render!)",
                })

            vs_v2 = episode_path.parent / "plan" / "visual_script.v2.json"
            if vs_v2.is_file():
                vdoc = load_json(vs_v2)
                p2b = vdoc.get("pass2bReverify") or {}
                vs_ok = bool(p2b.get("passed")) and int(p2b.get("blockerCount", 99)) == 0 and float(p2b.get("score", 0)) >= 9.0
                checks.append({
                    "gate": "GATE-07-VISUAL-SCRIPT-PASS2B",
                    "ok": vs_ok,
                    "detail": f"score={p2b.get('score')}/10 blockers={p2b.get('blockerCount')} pass={p2b.get('passed')}",
                })

    all_ok = all(c["ok"] for c in checks)
    return {"schemaVersion": "factory_gate.v1", "ok": all_ok, "checks": checks}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Unbypassable doc-engine-v9 Factory Gate.")
    ap.add_argument("--episode", type=Path, default=None)
    ap.add_argument("--mp4", type=Path, default=None)
    ap.add_argument("--require-stills-receipt", action="store_true")
    ap.add_argument("--allow-preview-fallback", action="store_true")
    ap.add_argument("--allow-template-demo", action="store_true", help="Explicitly permit raw explainer-video/cpp-3d template demos (R&D only)")
    ap.add_argument("--require-custom-sources", action="store_true", help="Also require visualData.sourceFile on episode.v9.json explainer-video/cpp-3d beats")
    ap.add_argument("--json", action="store_true")
    ns = ap.parse_args(argv)

    rep = run_factory_gate(
        episode_path=ns.episode,
        mp4_path=ns.mp4,
        require_stills_receipt=ns.require_stills_receipt,
        allow_preview_fallback=ns.allow_preview_fallback,
        allow_template_demo=ns.allow_template_demo,
        require_custom_sources=ns.require_custom_sources,
    )
    if ns.json:
        print(json.dumps(rep, indent=2))
    else:
        for c in rep["checks"]:
            print(f"[{'PASS' if c['ok'] else 'FAIL'}] {c['gate']}: {c['detail']}")
        print(f"FACTORY GATE OVERALL: {'PASS' if rep['ok'] else 'BLOCKED'}")
    return 0 if rep["ok"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
