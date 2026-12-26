#!/usr/bin/env python3
"""Unified Zero-Blender Visual Fidelity & Safe-Media Bridge (`pipeline/visual_fidelity_bridge.py`).

Wires our clean MIT cherry-picks with honest host-capability probing (zero fake greens!):
  1. `vendor/creator_generalist_mit/ground-share.py` (PIL + stdlib — runs on Termux & Cloud x64)
  2. `vendor/creator_generalist_mit/compare_look.py` (numpy + ffmpeg — runs on Termux & Cloud x64)
  3. `vendor/blendclone_mit/fidelity.py` (worst-tile 6xN SSIM + CIEDE2000 delta-E + DIS flow EPE + best_lag;
     requires `cv2` -> runs natively on GitHub Cloud x64, reports `SKIP_HOST_DEP` honestly on Termux!)
  4. `safe-probe` / `validate-url` (SSRF-safe HTTPS + global-IP DNS check & ffmpeg `-protocol_whitelist file,pipe`
     adapted cleanly from `vendor/blendclone_mit/media.py` without importing `cv2`!)
"""

from __future__ import annotations

import argparse
import importlib.util
import ipaddress
import json
import math
import socket
import subprocess
import sys
from fractions import Fraction
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
VENDOR_BC = ROOT / "vendor" / "blendclone_mit"
VENDOR_CG = ROOT / "vendor" / "creator_generalist_mit"
VENDOR_CR = ROOT / "vendor" / "crucible_linter_mit"

ALLOWED_VIDEO_HOSTS = ("youtube.com", "youtu.be", "vimeo.com", "x.com", "twitter.com")
SAFE_FFMPEG_FORMATS = "mov,matroska,webm,avi,mpegts,mpeg,ogg,flv"


def probe_fidelity_backends() -> dict[str, Any]:
    return {
        "blendclone_mit_ready": (VENDOR_BC / "fidelity.py").is_file() and (VENDOR_BC / "LICENSE").is_file(),
        "creator_gen_mit_ready": (VENDOR_CG / "compare_look.py").is_file() and (VENDOR_CG / "ground-share.py").is_file(),
        "crucible_linter_mit_ready": (VENDOR_CR / "rules.js").is_file() and (VENDOR_CR / "floating.js").is_file() and (VENDOR_CR / "stability.js").is_file(),
        "cv2_available": importlib.util.find_spec("cv2") is not None,
    }


def validate_public_video_url(url: str) -> dict[str, Any]:
    """SSRF-hardened HTTPS video link check (MIT pattern from `blixvip/BlendClone/app/media.py`)."""
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.port not in (None, 443):
        raise ValueError("Use a public HTTPS YouTube, Vimeo, or X video link.")
    if not any(parsed.hostname == h or parsed.hostname.endswith("." + h) for h in ALLOWED_VIDEO_HOSTS):
        raise ValueError("Host not in allowed list (youtube.com, youtu.be, vimeo.com, x.com, twitter.com).")
    try:
        addresses = socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve host: {parsed.hostname}") from exc
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise ValueError("Private/non-global network address blocked (SSRF guard).")
    return {"ok": True, "hostname": parsed.hostname, "resolvedCount": len(addresses)}


def safe_ffprobe(media_path: Path) -> dict[str, Any]:
    """Whitelist-locked ffprobe wrapper (no arbitrary playlist/network protocols)."""
    if not media_path.is_file():
        raise FileNotFoundError(f"Missing media file: {media_path}")
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-protocol_whitelist",
        "file,pipe",
        "-format_whitelist",
        SAFE_FFMPEG_FORMATS,
        "-show_streams",
        "-show_format",
        "-of",
        "json",
        str(media_path),
    ]
    raw = subprocess.check_output(cmd, text=True, timeout=30)
    data = json.loads(raw)
    v = next((s for s in data.get("streams") or [] if s.get("codec_type") == "video"), None)
    if not v:
        raise ValueError(f"No video stream in {media_path}")
    dur = float(v.get("duration") or (data.get("format") or {}).get("duration") or 0.0)
    w, h = int(v.get("width") or 0), int(v.get("height") or 0)
    rate = float(Fraction(v.get("avg_frame_rate") or "24"))
    if not math.isfinite(dur) or dur <= 0 or min(w, h) < 2 or max(w, h) > 8192 or not (1 <= rate <= 240):
        raise ValueError(f"Invalid video metrics: {w}x{h} {dur}s @{rate}fps")
    return {
        "ok": True,
        "duration": round(dur, 4),
        "width": w,
        "height": h,
        "fps": round(rate, 4),
        "hasAudio": any(s.get("codec_type") == "audio" for s in data.get("streams") or []),
    }


def run_ground_share(image_path: Path, levels: int = 24, ignore_hex: list[str] | None = None) -> dict[str, Any]:
    script = VENDOR_CG / "ground-share.py"
    if not script.is_file():
        return {"status": "SKIP_HOST_DEP", "detail": "creator_generalist_mit/ground-share.py missing"}
    if not image_path.is_file():
        return {"status": "FAIL", "detail": f"Image missing: {image_path}"}
    cmd = [sys.executable, str(script), str(image_path), "--levels", str(levels)]
    for hx in ignore_hex or []:
        cmd.extend(["--ignore", hx])
    res = subprocess.run(cmd, capture_output=True, text=True)
    out = (res.stdout + res.stderr).strip()
    status = "PASS" if (res.returncode == 0 and out.startswith("PASS")) else "FAIL"
    return {"status": status, "detail": out[:300]}


def run_compare_look(
    style_path: Path,
    inputs: list[Path],
    fps: float = 1.0,
    luma_band: float = 20.0,
    sat_band: float = 0.08,
    hue_shift: float = 20.0,
) -> dict[str, Any]:
    script = VENDOR_CG / "compare_look.py"
    if not script.is_file():
        return {"status": "SKIP_HOST_DEP", "detail": "creator_generalist_mit/compare_look.py missing"}
    if not style_path.is_file() or not inputs:
        return {"status": "SKIP", "detail": "No style frame or input media provided"}
    cmd = [
        sys.executable,
        str(script),
        "--style",
        str(style_path),
        "--fps",
        str(fps),
        "--luma-band",
        str(luma_band),
        "--saturation-band",
        str(sat_band),
        "--hue-shift",
        str(hue_shift),
        *[str(p) for p in inputs],
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    out = (res.stdout + res.stderr).strip()
    if res.returncode == 0:
        return {"status": "PASS", "detail": out.splitlines()[-1][:300] if out else "ok", "output": out}
    return {"status": "FAIL", "detail": out[:360], "output": out}


def run_blendclone_fidelity(reference_mp4: Path, candidate_mp4: Path) -> dict[str, Any]:
    """Run BlendClone worst-tile SSIM + CIEDE2000 delta-E + DIS flow EPE + best_lag (cv2 required)."""
    if importlib.util.find_spec("cv2") is None:
        return {
            "status": "SKIP_HOST_DEP",
            "detail": "cv2 not installed on this host (BlendClone fidelity.py runs natively on GitHub Cloud x64)",
        }
    if not (VENDOR_BC / "fidelity.py").is_file():
        return {"status": "SKIP_HOST_DEP", "detail": "vendor/blendclone_mit/fidelity.py missing"}
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    from vendor.blendclone_mit import fidelity as bc_fid  # type: ignore

    gates_p = VENDOR_BC / "fidelity_gates.json"
    gates_obj = json.loads(gates_p.read_text(encoding="utf-8")) if gates_p.is_file() else None
    rep = bc_fid.compare(reference_mp4, candidate_mp4, gates=gates_obj)
    ok = str(rep.get("verdict") or "").startswith("metrics-pass")
    return {"status": "PASS" if ok else "FAIL", "report": rep}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Zero-Blender Visual Fidelity & Safe-Media Bridge.")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("probe")

    p_gs = sub.add_parser("ground-share")
    p_gs.add_argument("image", type=Path)
    p_gs.add_argument("--levels", type=int, default=24)
    p_gs.add_argument("--ignore", action="append", default=[])

    p_cl = sub.add_parser("compare-look")
    p_cl.add_argument("--style", type=Path, required=True)
    p_cl.add_argument("inputs", nargs="+", type=Path)
    p_cl.add_argument("--fps", type=float, default=1.0)
    p_cl.add_argument("--luma-band", type=float, default=20.0)
    p_cl.add_argument("--saturation-band", type=float, default=0.08)
    p_cl.add_argument("--hue-shift", type=float, default=20.0)

    p_fd = sub.add_parser("fidelity")
    p_fd.add_argument("--ref", type=Path, required=True)
    p_fd.add_argument("--cand", type=Path, required=True)

    p_sp = sub.add_parser("safe-probe")
    p_sp.add_argument("media", type=Path)

    p_url = sub.add_parser("validate-url")
    p_url.add_argument("url")

    args = ap.parse_args(argv)
    if args.cmd == "probe":
        print(json.dumps(probe_fidelity_backends(), indent=2))
        return 0
    if args.cmd == "ground-share":
        rep = run_ground_share(args.image, levels=args.levels, ignore_hex=args.ignore)
        print(json.dumps(rep, indent=2))
        return 0 if rep["status"] in {"PASS", "SKIP", "SKIP_HOST_DEP"} else 1
    if args.cmd == "compare-look":
        rep = run_compare_look(args.style, args.inputs, args.fps, args.luma_band, args.saturation_band, args.hue_shift)
        print(json.dumps(rep, indent=2))
        return 0 if rep["status"] in {"PASS", "SKIP", "SKIP_HOST_DEP"} else 1
    if args.cmd == "fidelity":
        rep = run_blendclone_fidelity(args.ref, args.cand)
        print(json.dumps(rep, indent=2))
        return 0 if rep["status"] in {"PASS", "SKIP", "SKIP_HOST_DEP"} else 1
    if args.cmd == "safe-probe":
        print(json.dumps(safe_ffprobe(args.media), indent=2))
        return 0
    if args.cmd == "validate-url":
        print(json.dumps(validate_public_video_url(args.url), indent=2))
        return 0
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
