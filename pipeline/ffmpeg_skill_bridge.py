#!/usr/bin/env python3
"""On-Demand Bridge to `kajisho5/ffmpeg-skill` — ONLY the 14 genuinely missing tools.

Avoids duplicating `doc-engine-v9` modules (`audio_master_v9.py`, `color_conform_v9.py`,
`look_qa_v9.py`, `auto_nle_v9.py`, `HinglishTypography.tsx`). Zero pinned skill tokens (`0`).
Enforces:
  1. Explicit Android `TMPDIR` (never `/tmp`).
  2. Phone heavy-op guard blocking `stabilize`, `denoise`, and `multicam` on Android
     unless `--allow-local-heavy` is explicitly passed (run those on GitHub Cloud PC).
  3. Safe-zone & loudness template patching (`margin >= 280px` on vertical Shorts/Reels,
     `lufs: -14.2`, `tp: -1.8` to prevent AAC clipping, bundled `NotoSansDevanagari` font).
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
FFMPEG_SKILL_ROOT = Path.home() / ".cache" / "skills_hub" / "kajisho5" / "ffmpeg-skill"
FFMPEG_SKILL_SCRIPTS = FFMPEG_SKILL_ROOT / "scripts"
FFMPEG_SKILL_TEMPLATES = FFMPEG_SKILL_ROOT / "templates"
DEFAULT_DEVANAGARI_FONT = PROJECT_ROOT / "public" / "assets" / "fonts" / "NotoSansDevanagari-700.ttf"

# Exactly the missing capabilities not duplicated by doc-engine-v9
ALLOWED_TOOLS: frozenset[str] = frozenset({
    "export",
    "check",
    "sync",
    "multicam",
    "scenes",
    "stabilize",
    "denoise",
    "fit",
    "cropdetect",
    "crop",
    "pad",
    "broll",
    "overlay",
    "insert",
    "speedramp",
    "color",
    "batch",
    "proxy",
    "redact",
    "render",
    "report",
})

# Heavy CPU re-encodes blocked on Android phone by default
PHONE_HEAVY_TOOLS: frozenset[str] = frozenset({"stabilize", "denoise", "multicam"})
VERTICAL_TEMPLATES: frozenset[str] = frozenset({"youtube-shorts", "shorts", "reels", "tiktok"})


def _is_android() -> bool:
    return "ANDROID_ROOT" in os.environ or "com.termux" in os.environ.get("PREFIX", "")


def _safe_env() -> dict[str, str]:
    env = dict(os.environ)
    env.setdefault("TMPDIR", str(Path("/data/user/0/ai.antigem/files/usr/tmp")))
    return env


def probe_ffmpeg_skill() -> dict[str, Any]:
    if not (FFMPEG_SKILL_SCRIPTS / "_contract.py").is_file():
        return {"available": False, "reason": f"Missing {FFMPEG_SKILL_SCRIPTS / '_contract.py'}"}
    res = subprocess.run(
        [sys.executable, str(FFMPEG_SKILL_SCRIPTS / "_contract.py"), "doctor", "--json"],
        capture_output=True,
        text=True,
        env=_safe_env(),
    )
    if res.returncode != 0:
        return {"available": False, "exit_code": res.returncode, "stderr": res.stderr[:400]}
    doc = json.loads(res.stdout)
    templates = sorted(p.stem for p in FFMPEG_SKILL_TEMPLATES.glob("*.json")) if FFMPEG_SKILL_TEMPLATES.is_dir() else []
    return {
        "available": True,
        "ok": bool(doc.get("ok")),
        "ffmpeg": doc.get("ffmpeg"),
        "python": doc.get("python"),
        "missing_required": doc.get("missing_required", []),
        "templates": templates,
        "allowed_tools_count": len(ALLOWED_TOOLS),
        "devanagari_font_exists": DEFAULT_DEVANAGARI_FONT.is_file(),
    }


def prepare_platform_template(name: str, out_json: Path) -> dict[str, Any]:
    """Load an upstream platform template and apply V9 safe-zone, font, and -14.2/-1.8 dBTP rules."""
    src = FFMPEG_SKILL_TEMPLATES / f"{name}.json"
    if not src.is_file():
        raise FileNotFoundError(f"Template '{name}' not found at {src}")
    tpl = json.loads(src.read_text(encoding="utf-8"))
    if isinstance(tpl.get("loudness"), dict):
        tpl["loudness"]["lufs"] = -14.2
        tpl["loudness"]["tp"] = -1.8
    if isinstance(tpl.get("captions"), dict):
        if name in VERTICAL_TEMPLATES:
            tpl["captions"]["margin"] = max(int(tpl["captions"].get("margin") or 0), 280)
        if DEFAULT_DEVANAGARI_FONT.is_file():
            tpl["captions"]["font"] = str(DEFAULT_DEVANAGARI_FONT)
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(tpl, indent=2, ensure_ascii=False), encoding="utf-8")
    return tpl


def run_tool(tool: str, tool_args: list[str], allow_local_heavy: bool = False) -> int:
    if tool not in ALLOWED_TOOLS:
        raise ValueError(
            f"Tool '{tool}' is not in the non-overlapping allowlist ({sorted(ALLOWED_TOOLS)}). "
            "Use doc-engine-v9 native scripts for probe/silence/audio_master/color_conform/look_qa."
        )
    if _is_android() and tool in PHONE_HEAVY_TOOLS and not allow_local_heavy:
        raise RuntimeError(
            f"Heavy op '{tool}' blocked on Android phone to save CPU/battery. "
            "Run on GitHub Cloud PC or pass --allow-local-heavy explicitly."
        )
    script = FFMPEG_SKILL_SCRIPTS / f"{tool}.py"
    if not script.is_file():
        raise FileNotFoundError(f"Missing ffmpeg-skill script: {script}")
    res = subprocess.run([sys.executable, str(script), *tool_args], env=_safe_env())
    return res.returncode


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Non-overlapping bridge to kajisho5/ffmpeg-skill (14 missing gaps).")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--list-tools", action="store_true")
    p.add_argument("--prepare-template", default="", help="Platform template name (e.g. youtube-shorts, reels)")
    p.add_argument("--out", type=Path, default=None)
    p.add_argument("--tool", default="", help="Tool name from non-overlapping allowlist")
    p.add_argument("--allow-local-heavy", action="store_true")
    p.add_argument("tool_args", nargs=argparse.REMAINDER)
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_ffmpeg_skill(), indent=2))
        return 0
    if args.list_tools:
        print(json.dumps({"allowed": sorted(ALLOWED_TOOLS), "phone_heavy_guarded": sorted(PHONE_HEAVY_TOOLS)}, indent=2))
        return 0
    if args.prepare_template:
        if not args.out:
            p.error("--out is required with --prepare-template")
        print(json.dumps(prepare_platform_template(args.prepare_template, args.out), indent=2))
        return 0
    if args.tool:
        extra = [a for a in args.tool_args if a != "--"]
        return run_tool(args.tool, extra, allow_local_heavy=args.allow_local_heavy)
    p.error("Provide --probe, --list-tools, --prepare-template, or --tool")
    return 1


if __name__ == "__main__":
    sys.exit(main())
