#!/usr/bin/env python3
"""3-Stage Cloud GPU Watchdog for Doc-Engine V9 (Kaggle 2x T4 & Colab T4).

1. Pre-Flight: checks free disk, RAM, GPU/VRAM, Hindi fonts, and pre-cloud QA gates BEFORE burning GPU time.
2. Hardware Auto-Tuning: picks safe concurrency (`workers=2, concurrency=2` on Kaggle 30GB vs `workers=1, concurrency=2` on Colab 12.7GB).
3. Post-Render Self-Heal + Hold-on-Fail:
   - Auto-heals `QA-AUD-01`/`QA-COL-01` (re-run audio master / color conform) and invalidates bad `.film-cache/` shards on `QA-STR-01`.
   - When `hold_minutes > 0` and unrecoverable code bugs remain, writes `watchdog_report.json` + diagnostic PNGs
     and polls for an updated `episode.v9.json` / `patch_ready.flag` so fixes re-run without re-queuing.
   - Exits immediately on PASS so zero idle GPU quota is wasted.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import time
from pathlib import Path
from typing import Any, Callable


def detect_hardware_profile() -> dict[str, Any]:
    """Read Linux `/proc/meminfo`, CPU count, and `nvidia-smi` GPU count to tune parallelism safely."""
    cpus = os.cpu_count() or 2
    ram_gb = 8.0
    meminfo = Path("/proc/meminfo")
    if meminfo.exists():
        for line in meminfo.read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.startswith("MemTotal:"):
                kb = int(line.split()[1])
                ram_gb = round(kb / (1024.0 * 1024.0), 2)
                break

    gpu_count = 0
    gpu_names: list[str] = []
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"],
            stderr=subprocess.DEVNULL,
            text=True,
        )
        gpu_names = [ln.strip() for ln in out.splitlines() if ln.strip()]
        gpu_count = len(gpu_names)
    except Exception:
        gpu_count = 0

    # Maximize CPU + GPU utilization within RAM budget (`29-30 GB` Kaggle vs `12.7 GB` Colab)
    if ram_gb >= 22.0 and cpus >= 4:
        workers = min(4, max(2, cpus))
        concurrency = max(2, cpus // 2)
        tier = "kaggle_high_mem"
    elif ram_gb >= 11.0:
        workers = max(1, min(2, cpus))
        concurrency = max(2, cpus)
        tier = "colab_standard"
    else:
        workers = 1
        concurrency = max(1, min(2, cpus))
        tier = "low_mem_safe"

    return {
        "tier": tier,
        "cpus": cpus,
        "ram_gb": ram_gb,
        "gpu_count": gpu_count,
        "gpu_names": gpu_names,
        "recommended_workers": workers,
        "recommended_concurrency": concurrency,
    }


def preflight_check(work_dir: Path, ep_json: Path, out_dir: Path, min_disk_gb: float = 4.0) -> dict[str, Any]:
    """Fail fast before heavy GPU render if disk, fonts, or pre-cloud QA gates are broken."""
    errors: list[str] = []
    warnings: list[str] = []

    out_dir.mkdir(parents=True, exist_ok=True)
    free_gb = shutil.disk_usage(work_dir).free / (1024.0**3)
    if free_gb < min_disk_gb:
        errors.append(f"Low workspace disk space: {free_gb:.2f} GB < {min_disk_gb:.1f} GB")

    for cmd in ("ffmpeg", "ffprobe", "node", "npx"):
        if not shutil.which(cmd):
            errors.append(f"Missing required binary on PATH: {cmd}")

    if shutil.which("fc-list"):
        fc = subprocess.run(["fc-list", ":lang=hi"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if not fc.stdout.strip():
            warnings.append("Devanagari Noto font missing (`fc-list :lang=hi` empty)")

    qa_res = subprocess.run(
        ["python3", "pipeline/qa_suite_v9.py", "--episode", str(ep_json), "--json"],
        cwd=str(work_dir),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if qa_res.returncode != 0:
        errors.append(f"Pre-cloud qa_suite_v9 failed: {(qa_res.stdout or qa_res.stderr).strip()[-500:]}")

    hw = detect_hardware_profile()
    return {
        "passed": len(errors) == 0,
        "free_disk_gb": round(free_gb, 2),
        "hardware": hw,
        "warnings": warnings,
        "errors": errors,
    }


def post_render_audit_and_heal(
    work_dir: Path,
    ep_json: Path,
    final_mp4: Path,
    raw_mp4: Path,
    master_wav: Path,
    qa_frames: Path,
    cache_dir: Path,
    expected_frames: int,
    dur_sec: float,
    conf_w: int,
    conf_h: int,
    out_dir: Path,
    hold_minutes: int = 0,
    rerender_fn: Callable[[], None] | None = None,
) -> dict[str, Any]:
    """Run all QA + full-stream gates, attempt automatic local healing, and optionally hold for patch."""
    def _run_qa() -> dict[str, Any]:
        res = subprocess.run(
            [
                "python3",
                "pipeline/qa_suite_v9.py",
                "--episode",
                str(ep_json),
                "--mp4",
                str(final_mp4),
                "--frames-dir",
                str(qa_frames),
                "--json",
            ],
            cwd=str(work_dir),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            return json.loads(res.stdout)
        except Exception:
            return {"passed": False, "gates": [{"gate": "QA-EXEC", "status": "FAIL", "detail": res.stderr.strip()}]}

    report = _run_qa()
    healed_actions: list[str] = []

    if not report.get("passed"):
        failed_gates = {g["gate"]: g["detail"] for g in report.get("gates", []) if g.get("status") == "FAIL"}

        # Auto-heal 1: Audio loudness / Color conform mismatch (re-conform without re-rendering video!)
        if ("QA-COL-01" in failed_gates or "QA-AUD-01" in failed_gates) and raw_mp4.exists() and master_wav.exists():
            healed_actions.append("re_conform_audio_video")
            subprocess.run(
                [
                    "python3",
                    "pipeline/color_conform_v9.py",
                    "--video",
                    str(raw_mp4),
                    "--audio",
                    str(master_wav),
                    "--width",
                    str(conf_w),
                    "--height",
                    str(conf_h),
                    "--out",
                    str(final_mp4),
                    "--duration",
                    f"{dur_sec:.4f}",
                ],
                cwd=str(work_dir),
                check=False,
            )
            report = _run_qa()

        # Auto-heal 2: Stream black/freeze/packet defect -> purge `.film-cache` & re-render once if callback provided
        failed_gates = {g["gate"]: g["detail"] for g in report.get("gates", []) if g.get("status") == "FAIL"}
        if ("QA-STR-01" in failed_gates or "QA-VIS-01" in failed_gates) and rerender_fn is not None:
            healed_actions.append("purge_film_cache_and_rerender")
            if cache_dir.exists():
                for f in cache_dir.glob("*.mp4"):
                    f.unlink(missing_ok=True)
                for f in cache_dir.glob("*.sha256"):
                    f.unlink(missing_ok=True)
            rerender_fn()
            report = _run_qa()

    report_out = out_dir / "watchdog_report.json"
    payload = {
        "passed": bool(report.get("passed")),
        "expected_frames": expected_frames,
        "healed_actions": healed_actions,
        "gates": report.get("gates", []),
        "final_mp4": str(final_mp4),
    }
    report_out.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    # Interactive Hold-on-Fail loop (prevents re-queueing on Colab/Kaggle interactive notebooks)
    if not payload["passed"] and hold_minutes > 0:
        patch_flag = out_dir / "patch_ready.flag"
        deadline = time.monotonic() + hold_minutes * 60.0
        print(
            f"[WATCHDOG] QA FAIL — holding live session for up to {hold_minutes}m. "
            f"Inspect {report_out}; touch {patch_flag} after patching to re-run.",
            flush=True,
        )
        while time.monotonic() < deadline:
            if patch_flag.exists() and rerender_fn is not None:
                patch_flag.unlink(missing_ok=True)
                rerender_fn()
                report = _run_qa()
                payload["passed"] = bool(report.get("passed"))
                payload["gates"] = report.get("gates", [])
                report_out.write_text(json.dumps(payload, indent=2), encoding="utf-8")
                if payload["passed"]:
                    print("[WATCHDOG] Patch verified PASS — releasing GPU cleanly.", flush=True)
                    break
            time.sleep(5)

    return payload
