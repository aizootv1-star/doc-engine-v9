#!/usr/bin/env python3
"""Unbypassable Unified Factory Gate (`pipeline/factory_gate.py`).

Every stills check, MP4 cloud render, and CI verify passes through this single gate:
  1. `LESSONS_LEDGER` — ALL 15+ permanent anti-amnesia regression guards
  2. `NO_SCRATCH_BYPASS` — blocks unavailable engines (`ltx-video`, `vork`, etc.) & lone scratch plans
  3. `SCHEMA` + `CLAIMS` + `AD_SAFETY` (when `--episode` is passed)
  4. `DIRECTOR_4PASS_STRICT` (`>= 8/10` with real camera diversity & >=50% 3-layer depth)
  5. `QA_WALL_10GATE` (`vendor/`-backed: OpenMontage, director, readcheck, layout-check, film_gate, verify_film, screenmotion, seam-gate, lemo-rhythm-flicker, look-drift-flat)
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
from bug_hunter_v9 import run_bug_hunt
from lessons_ledger import run_lessons_checks
from qa_wall_v9 import run_qa_wall
from v9_common import PROJECT_ROOT, load_json
from validate_schema import validate_episode_schema

BANNED_SILENT_ENGINES = frozenset({"ltx-video", "vork", "sculta-bonedry", "jolteon", "effectcraft", "filmcraft", "earshot-cli", "claude-draw"})
TEMPLATE_DEMO_RISK_ENGINES = frozenset({"explainer-video", "cpp-3d", "webgpu-vrooom", "banana3-25d", "hyperframes", "prisma-cpu"})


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


def _check_realism_constitution() -> dict[str, Any]:
    """GATE-08: Unbypassable 8-Law PBR/Optics Realism Constitution check across Termux/Colab/Cloud."""
    import re

    issues: list[str] = []
    req_files = [
        "config/REALISM_CONSTITUTION.json",
        "config/LOOK_PROFILES.json",
        "src/core/proceduralPbrKit.ts",
        "src/core/cameraPhysics.ts",
        "cloud/headers/v9_realism_laws.hpp",
        "cloud/headers/v9_realism.wgsl",
    ]
    for rel in req_files:
        if not (PROJECT_ROOT / rel).is_file():
            issues.append(f"Missing required realism file: {rel}")

    # Verify all 12 channel JSON ffmpegGrade values resolve cleanly (catches silent None like missing cinema-soft!)
    sys.path.insert(0, str(PROJECT_ROOT / "pipeline"))
    from ffmpeg_grade_presets import FFMPEG_GRADE_PRESETS  # type: ignore
    for ch_p in sorted((PROJECT_ROOT / "config" / "channels").glob("*.json")):
        gr = str(load_json(ch_p).get("ffmpegGrade") or "").strip().lower()
        if gr and gr not in {"none", "off", "identity"} and gr not in FFMPEG_GRADE_PRESETS:
            issues.append(f"{ch_p.relative_to(PROJECT_ROOT)}: unknown ffmpegGrade '{gr}'")

    # Verify LOOK_PROFILES enforces zero fog/dust on vacuum, cleanroom & macro environments
    lp_p = PROJECT_ROOT / "config" / "LOOK_PROFILES.json"
    if lp_p.is_file():
        lp = load_json(lp_p)
        for pid, pcfg in (lp.get("lookProfiles") or {}).items():
            ec = str(pcfg.get("environmentClass") or "")
            if ec in {"vacuum_space", "cleanroom_iso1", "macro_tabletop"}:
                if float(pcfg.get("fogDensity", 0.0)) > 0.0:
                    issues.append(f"LOOK_PROFILES.{pid}: non-zero fogDensity inside {ec}")
                if str(pcfg.get("dustMode") or "none") != "none":
                    issues.append(f"LOOK_PROFILES.{pid}: dustMode must be 'none' inside {ec}")

    # Verify cloud runners do not hardcode dense FogExp2(0x..., 0.022)
    for runner_rel in ("cloud/gpu_pathtrace_runner.mjs", "cloud/webgpu_three_runner.mjs"):
        rp = PROJECT_ROOT / runner_rel
        if rp.is_file():
            rt = rp.read_text(encoding="utf-8", errors="ignore")
            if re.search(r"new\s+THREE\.FogExp2\([^)]*0\.02\d", rt):
                issues.append(f"{runner_rel}: hardcoded dense FogExp2(0.02x) forbidden on studio/macro runners")

    src_root = PROJECT_ROOT / "src"
    if src_root.is_dir():
        for p in sorted(src_root.rglob("*")):
            if p.suffix not in {".ts", ".tsx"}:
                continue
            txt = p.read_text(encoding="utf-8", errors="ignore")
            rel = p.relative_to(PROJECT_ROOT).as_posix()
            for ln in txt.splitlines():
                stripped = ln.strip()
                if stripped.startswith(("//", "/*", "*")):
                    continue
                if re.search(r"\b(?:MeshLambertMaterial|MeshPhongMaterial|meshLambertMaterial|meshPhongMaterial)\b", stripped):
                    issues.append(f"{rel}: banned Lambert/Phong material")
                    break
                if re.search(r"\bPCFSoftShadowMap\b", stripped):
                    issues.append(f"{rel}: deprecated PCFSoftShadowMap (use PCFShadowMap on Three.js r187)")
                    break
                if re.search(r"\bDate\.now\s*\(|\bMath\.random\s*\(", stripped):
                    issues.append(f"{rel}: non-deterministic Date.now()/Math.random()")
                    break
                if rel != "src/core/img2threejsMaterials.ts" and re.search(r"\btransmission\s*[:=]\s*\{?\s*0?\.[1-9]|\btransmission\s*[:=]\s*\{?\s*1", stripped):
                    issues.append(f"{rel}: raw transmission outside backend-aware createOpticalGlassMaterial()")
                    break

    # Verify composer runners never double tone-map & lock n8ao.gammaCorrection = false
    for runner_rel in ("cloud/gpu_pathtrace_runner.mjs", "cloud/webgpu_three_runner.mjs"):
        rp = PROJECT_ROOT / runner_rel
        if rp.is_file():
            rt = rp.read_text(encoding="utf-8", errors="ignore")
            if "THREE.NoToneMapping" not in rt:
                issues.append(f"{runner_rel}: missing THREE.NoToneMapping (double tone-mapping risk!)")
            if "gammaCorrection = false" not in rt:
                issues.append(f"{runner_rel}: missing explicit n8ao gammaCorrection = false")

    # Verify Tesla T4 EGL unlock present in Colab/Kaggle GPU scripts
    for gpu_rel in ("cloud/colab_v9_gpu.ipynb", "cloud/kaggle_v9_gpu.py"):
        gp = PROJECT_ROOT / gpu_rel
        if gp.is_file() and "10_nvidia.json" not in gp.read_text(encoding="utf-8", errors="ignore"):
            issues.append(f"{gpu_rel}: missing NVIDIA Tesla T4 EGL unlock (10_nvidia.json)")

    # Verify 2-pass composer enforces bloom > 1.0 & CA < 0.0012
    bp = PROJECT_ROOT / "src/core/blenderPostFx.ts"
    if bp.is_file():
        bt = bp.read_text(encoding="utf-8", errors="ignore")
        if "gammaCorrection = false" not in bt or "1.02" not in bt or "0.0011" not in bt:
            issues.append("src/core/blenderPostFx.ts: missing Law 7 locks (gammaCorrection=false, bloom>=1.02, CA<0.0012)")

    return {
        "ok": len(issues) == 0,
        "issues": issues,
        "detail": "8-law realism OK (Termux/Colab/Cloud)" if not issues else "; ".join(issues[:4]),
    }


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


def _check_channel_and_license_lock() -> dict[str, Any]:
    """GATE-11: Lock channel policies, unified TP ceiling, and non-commercial quarantine."""
    issues: list[str] = []
    ch_dir = PROJECT_ROOT / "config" / "channels"
    for ch_p in sorted(ch_dir.glob("*.json")):
        cfg = load_json(ch_p)
        rel = ch_p.relative_to(PROJECT_ROOT).as_posix()
        if not cfg.get("policyBannedPatterns"):
            issues.append(f"{rel}: missing non-empty policyBannedPatterns")
        if cfg.get("captionPreset") == "hormozi_pop":
            issues.append(f"{rel}: banned hormozi_pop captionPreset")
        if cfg.get("id") in {"business", "geopolitics", "postmortem"} and cfg.get("defaultFallbackModule") == "TornStripUnroll":
            issues.append(f"{rel}: legacy TornStripUnroll defaultFallbackModule")
    dna_p = PROJECT_ROOT / "config" / "VIRAL_REEL_DNA.json"
    if dna_p.is_file():
        dna = load_json(dna_p)
        for m_name, m_cfg in (dna.get("modes") or {}).items():
            if float(m_cfg.get("maxPeakDb", 0.0)) > -1.0:
                issues.append(f"VIRAL_REEL_DNA.modes.{m_name}: maxPeakDb {m_cfg.get('maxPeakDb')} > -1.0")
    mt_p = PROJECT_ROOT / "config" / "models.toml"
    if mt_p.is_file() and "allow_ai_video_diffusion = true" in mt_p.read_text(encoding="utf-8", errors="ignore").lower():
        issues.append("config/models.toml: allow_ai_video_diffusion must stay false")
    return {
        "ok": len(issues) == 0,
        "issues": issues,
        "detail": "channels+TP+licenses locked" if not issues else "; ".join(issues[:4]),
    }


def run_factory_gate(
    episode_path: Path | None = None,
    mp4_path: Path | None = None,
    require_stills_receipt: bool = False,
    require_render_ticket: bool = False,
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

    # 2b. Universal 8-Law Realism Constitution (Termux + Antigravity + Colab T4 + GitHub Cloud)
    rc_chk = _check_realism_constitution()
    checks.append({
        "gate": "GATE-08-REALISM-CONSTITUTION",
        "ok": rc_chk["ok"],
        "detail": rc_chk["detail"],
    })

    # 2c. Closed-Loop Static Bug Hunter (living BUG_HUNTER_RULES.json + ruff + oxlint)
    bh = run_bug_hunt(PROJECT_ROOT, include_ruff=True, include_oxlint=True)
    bh_detail = (
        f"rules={bh['rules']['rulesChecked']}({len(bh['rules']['findings'])}) "
        f"ruff={bh['ruff']['status']} oxlint={bh['oxlint']['status']}"
    )
    if not bh["ok"] and bh["rules"]["findings"]:
        top_ids = sorted({str(f.get("id")) for f in bh["rules"]["findings"]})[:5]
        bh_detail += f" hits={top_ids}"
    checks.append({
        "gate": "GATE-09-BUG-HUNTER",
        "ok": bool(bh["ok"]),
        "detail": bh_detail,
    })

    # 2d. Channel Policy, Unified True-Peak & Commercial License Lock
    ch_lock = _check_channel_and_license_lock()
    checks.append({
        "gate": "GATE-11-CHANNEL-AND-LICENSE-LOCK",
        "ok": ch_lock["ok"],
        "detail": ch_lock["detail"],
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
                "gate": "GATE-05-QA-WALL-10GATE",
                "ok": bool(wall["passed"]),
                "detail": ", ".join(f"{g['gate']}={g['status']}" for g in wall["gates"]),
            })

            if require_stills_receipt:
                import hashlib

                rc = episode_path.parent / "plan" / "stills_approved.json"
                rc_doc = load_json(rc) if rc.is_file() else {}
                rc_approved = bool(rc_doc.get("approved", False))
                rec_sha = str(rc_doc.get("episodeSha256") or "")
                cur_sha = hashlib.sha256(episode_path.read_bytes()).hexdigest() if rec_sha else ""
                stale = bool(rec_sha and rec_sha != cur_sha)
                rc_ok = rc.is_file() and rc_approved and not stale
                checks.append({
                    "gate": "GATE-06-STILLS-STALE" if stale else "GATE-06-STILLS-APPROVAL-RECEIPT",
                    "ok": rc_ok,
                    "detail": (
                        f"ok ({rc})"
                        if rc_ok
                        else (
                            f"BLOCKED: episode.v9.json changed after approve-stills ({rec_sha[:10]} != {cur_sha[:10]})"
                            if stale
                            else f"BLOCKED: missing approved {rc} (inspect stills before full MP4 render!)"
                        )
                    ),
                })

            if require_render_ticket:
                tp = episode_path.parent / "plan" / "render_ticket.json"
                try:
                    sys.path.insert(0, str(PROJECT_ROOT / "pipeline"))
                    from ticket_mint import verify_ticket  # type: ignore

                    verify_ticket(tp, episode_path.parent)
                    checks.append({"gate": "GATE-10-RENDER-TICKET", "ok": True, "detail": f"HMAC verified ({tp})"})
                except SystemExit as exc:
                    checks.append({"gate": "GATE-10-RENDER-TICKET", "ok": False, "detail": f"BLOCKED (exit {exc.code}): {tp}"})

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
    ap.add_argument("--require-ticket", action="store_true", help="Enforce v10 HMAC plan/render_ticket.json verification (GATE-10)")
    ap.add_argument("--allow-preview-fallback", action="store_true")
    ap.add_argument("--allow-template-demo", action="store_true", help="Explicitly permit raw explainer-video/cpp-3d template demos (R&D only)")
    ap.add_argument("--require-custom-sources", action="store_true", help="Also require visualData.sourceFile on episode.v9.json explainer-video/cpp-3d beats")
    ap.add_argument("--json", action="store_true")
    ns = ap.parse_args(argv)

    rep = run_factory_gate(
        episode_path=ns.episode,
        mp4_path=ns.mp4,
        require_stills_receipt=ns.require_stills_receipt,
        require_render_ticket=ns.require_ticket,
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
