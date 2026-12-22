#!/usr/bin/env python3
"""Resumable SHA-256 Sharded Remotion Renderer & Full-Stream Verifier (`cpp-3d-styles` print_film pattern).

Splits `MasterV9-16x9` / `ShortsV9-9x16` renders into deterministic `--frames=START-END` shards,
caches verified shard MP4s in `.film-cache/<slug>/` (on Google Drive or Kaggle working dir),
supports parallel workers on Dual-T4 machines, assembles via cumulative microsecond `ffconcat`,
and runs full-stream `blackdetect` + `freezedetect` + PTS monotonicity checks.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def plan_shards(total_frames: int, shard_frames: int = 180) -> list[tuple[int, int]]:
    """Partition `0 .. total_frames - 1` into inclusive `(start, end)` shards without gaps or overlap."""
    if total_frames <= 0:
        raise ValueError(f"total_frames must be positive, got {total_frames}")
    step = max(15, int(shard_frames))
    shards: list[tuple[int, int]] = []
    start = 0
    while start < total_frames:
        end = min(total_frames - 1, start + step - 1)
        shards.append((start, end))
        start = end + 1
    return shards


def compute_source_digest(work_dir: Path) -> str:
    """Compute stable SHA-256 across Remotion source, config, and package manifests."""
    h = hashlib.sha256()
    candidates: list[Path] = []
    for rel in ("package.json", "remotion.config.ts", "tsconfig.json"):
        p = work_dir / rel
        if p.is_file():
            candidates.append(p)
    for folder in ("src", "config"):
        base = work_dir / folder
        if base.is_dir():
            candidates.extend(sorted(p for p in base.rglob("*") if p.is_file()))
    for p in candidates:
        h.update(p.relative_to(work_dir).as_posix().encode("utf-8"))
        h.update(b"\0")
        h.update(sha256_file(p).encode("ascii"))
        h.update(b"\n")
    return h.hexdigest()


def compute_shard_key(
    comp_id: str,
    start_frame: int,
    end_frame: int,
    props_digest: str,
    src_digest: str,
    gl_flag: str,
    crf: int = 14,
) -> str:
    payload = json.dumps(
        {
            "comp_id": comp_id,
            "start": start_frame,
            "end": end_frame,
            "props": props_digest,
            "src": src_digest,
            "gl": gl_flag,
            "crf": crf,
            "v": 2,
        },
        sort_keys=True,
    ).encode("utf-8")
    return sha256_bytes(payload)


def probe_shard_frames(mp4_path: Path) -> int:
    data = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=nb_frames",
                "-of",
                "json",
                str(mp4_path),
            ],
            text=True,
        )
    )
    streams = data.get("streams", [])
    if not streams:
        return 0
    return int(streams[0].get("nb_frames", 0) or 0)


def probe_gl_renderer(
    work_dir: Path,
    comp_id: str,
    props_path: Path,
    probe_out: Path,
    probe_frame: int = 0,
) -> tuple[str, str]:
    """Return `(gl_flag, remotion_gl_env)` preferring hardware `--gl=angle` before `--gl=swangle`."""
    explicit = os.environ.get("V9_GL_RENDERER", "").strip()
    if explicit:
        gl_env = "angle" if ("angle" in explicit and "swangle" not in explicit) else "swangle"
        return explicit, gl_env

    candidates = [("--gl=angle", "angle"), ("--gl=swangle", "swangle")]
    for gl_flag, gl_env in candidates:
        probe_out.parent.mkdir(parents=True, exist_ok=True)
        env = dict(os.environ, REMOTION_GL=gl_env)
        cmd = [
            "npx",
            "remotion",
            "still",
            "src/index.ts",
            comp_id,
            str(probe_out),
            f"--props={props_path}",
            f"--frame={probe_frame}",
            gl_flag,
        ]
        res = subprocess.run(cmd, cwd=str(work_dir), env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if res.returncode == 0 and probe_out.exists() and probe_out.stat().st_size > 1024:
            print(f"[GL_PROBE] Using {gl_flag} (REMOTION_GL={gl_env})", flush=True)
            return gl_flag, gl_env
        print(f"[GL_PROBE] {gl_flag} unavailable ({res.stderr.strip().splitlines()[-1] if res.stderr else res.returncode})", flush=True)

    return "--gl=swangle", "swangle"


def render_sharded_remotion(
    work_dir: Path,
    comp_id: str,
    props_path: Path,
    raw_mp4: Path,
    total_frames: int,
    fps: int,
    cache_dir: Path,
    gl_flag: str = "--gl=swangle",
    gl_env: str = "swangle",
    shard_frames: int = 180,
    workers: int = 1,
    concurrency: int = 3,
    crf: int = 14,
) -> dict[str, Any]:
    """Render all shards with SHA-256 caching & exact cumulative microsecond ffconcat assembly."""
    cache_dir.mkdir(parents=True, exist_ok=True)
    shards = plan_shards(total_frames, shard_frames=shard_frames)
    props_digest = sha256_file(props_path)
    src_digest = compute_source_digest(work_dir)
    env = dict(os.environ, REMOTION_GL=gl_env)

    jobs: list[tuple[int, int, int, str]] = []
    for idx, (s, e) in enumerate(shards):
        key = compute_shard_key(comp_id, s, e, props_digest, src_digest, gl_flag, crf=crf)
        jobs.append((idx, s, e, key))

    reused = 0
    rendered = 0

    def _run_shard(item: tuple[int, int, int, str]) -> tuple[str, Path]:
        idx, s, e, key = item
        expected_n = e - s + 1
        shard_mp4 = cache_dir / f"{key}.mp4"
        receipt = cache_dir / f"{key}.sha256"
        if shard_mp4.is_file() and receipt.is_file():
            if sha256_file(shard_mp4) == receipt.read_text(encoding="utf-8").strip():
                if probe_shard_frames(shard_mp4) == expected_n:
                    print(f"[SHARD {idx + 1}/{len(jobs)}] Reusing cached {s}-{e}", flush=True)
                    return "reused", shard_mp4

        print(f"[SHARD {idx + 1}/{len(jobs)}] Rendering frames {s}-{e} ({expected_n}f) [{gl_flag}]", flush=True)
        with TemporaryDirectory(dir=cache_dir) as tmp:
            tmp_mp4 = Path(tmp) / f"shard_{idx:04d}.mp4"
            cmd = [
                "npx",
                "remotion",
                "render",
                "src/index.ts",
                comp_id,
                str(tmp_mp4),
                f"--props={props_path}",
                f"--frames={s}-{e}",
                "--codec=h264",
                f"--crf={crf}",
                "--x264-preset=veryfast",
                gl_flag,
                f"--concurrency={concurrency}",
            ]
            subprocess.run(cmd, cwd=str(work_dir), env=env, check=True)
            actual_n = probe_shard_frames(tmp_mp4)
            if actual_n != expected_n:
                raise RuntimeError(f"Shard {s}-{e} produced {actual_n} frames, expected {expected_n}")
            digest = sha256_file(tmp_mp4)
            tmp_stamp = Path(tmp) / "stamp"
            tmp_stamp.write_text(digest, encoding="utf-8")
            tmp_mp4.replace(shard_mp4)
            tmp_stamp.replace(receipt)
        return "rendered", shard_mp4

    shard_paths: list[Path] = []
    if workers > 1 and len(jobs) > 1:
        with ThreadPoolExecutor(max_workers=workers) as pool:
            for status, p in pool.map(_run_shard, jobs):
                shard_paths.append(p)
                if status == "reused":
                    reused += 1
                else:
                    rendered += 1
    else:
        for job in jobs:
            status, p = _run_shard(job)
            shard_paths.append(p)
            if status == "reused":
                reused += 1
            else:
                rendered += 1

    raw_mp4.parent.mkdir(parents=True, exist_ok=True)
    if len(shard_paths) == 1:
        import shutil

        shutil.copyfile(shard_paths[0], raw_mp4)
    else:
        # Cumulative boundary duration table (`print_film.py` exact clock discipline)
        rate = Fraction(fps, 1)
        starts = [s for _, s, _, _ in jobs] + [total_frames]
        us = [round(i * 1_000_000 / rate) for i in starts]
        with TemporaryDirectory(dir=cache_dir) as tmp:
            ffconcat = Path(tmp) / "shards.ffconcat"
            lines = ["ffconcat version 1.0"]
            for p, a, b in zip(shard_paths, us, us[1:]):
                lines.append(f"file '{p.resolve().as_posix()}'")
                lines.append(f"duration {(b - a) / 1e6:.6f}")
            ffconcat.write_text("\n".join(lines) + "\n", encoding="utf-8")
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-f",
                    "concat",
                    "-safe",
                    "0",
                    "-i",
                    str(ffconcat),
                    "-c:v",
                    "copy",
                    "-movflags",
                    "+faststart",
                    str(raw_mp4),
                ],
                check=True,
            )

    return {
        "shards_total": len(jobs),
        "reused": reused,
        "rendered": rendered,
        "raw_mp4": str(raw_mp4),
        "total_frames": probe_shard_frames(raw_mp4),
    }


def verify_master_stream(mp4_path: Path, expected_frames: int | None = None) -> dict[str, Any]:
    """Full-stream `print_film.py --verify` check: PTS monotonicity + blackdetect + freezedetect."""
    pts_raw = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "frame=best_effort_timestamp",
            "-of",
            "csv=p=0",
            str(mp4_path),
        ],
        text=True,
    )
    pts = [int(line.split(",")[0]) for line in pts_raw.splitlines() if line.strip() and line.split(",")[0].lstrip("-").isdigit()]
    pts_monotonic = len(pts) > 0 and all(pts[i] < pts[i + 1] for i in range(len(pts) - 1))
    frame_match = expected_frames is None or len(pts) == expected_frames

    res = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-hide_banner",
            "-nostats",
            "-xerror",
            "-i",
            str(mp4_path),
            "-vf",
            "blackdetect=d=0:pix_th=0.03:pic_th=0.985,freezedetect=n=-58dB:d=0.5",
            "-f",
            "null",
            "-",
        ],
        stderr=subprocess.PIPE,
        text=True,
    )
    black_events = [ln.strip() for ln in res.stderr.splitlines() if "black_start:" in ln]
    freeze_events = [ln.strip() for ln in res.stderr.splitlines() if "freeze_start:" in ln]
    passed = res.returncode == 0 and pts_monotonic and frame_match and not black_events and not freeze_events
    return {
        "passed": passed,
        "packets": len(pts),
        "pts_monotonic": pts_monotonic,
        "frame_match": frame_match,
        "black_events": black_events,
        "freeze_events": freeze_events,
    }
