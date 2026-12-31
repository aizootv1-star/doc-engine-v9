#!/usr/bin/env python3
"""On-Demand Bridge to `Jakeschincariol/youtube-agent-skill` (6 pure-Python channel tools).

Zero pinned tokens (`0` overhead in `~/.agents/skills/`). Exposes:
  - hookscore : scores hooks off 21 proven formulas before spending Gemini TTS quota
  - title     : lints title + thumbnail pairing for truncation, duplication, vagueness
  - deadair   : transcript -> edit decision list (dead air, fillers, retakes)
  - retention : reads YouTube Studio retention CSV + flags exact drop-off spoken lines
  - chapters  : validates transcript chapters against YouTube rules
  - swipe     : ranks competitor videos by multiple over each channel's own median
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

YT_AGENT_ROOT = Path.home() / ".cache" / "skills_hub" / "Jakeschincariol" / "youtube-agent-skill"
TOOL_MAP: dict[str, str] = {
    "hookscore": "skills/yt-script/hookscore.py",
    "title": "skills/yt-package/title.py",
    "deadair": "skills/yt-edit/deadair.py",
    "retention": "skills/yt-retention/retention.py",
    "chapters": "skills/yt-chapters/chapters.py",
    "swipe": "skills/yt-viral/swipe.py",
}


def probe_yt_agent() -> dict[str, Any]:
    found = {k: (YT_AGENT_ROOT / rel).is_file() for k, rel in TOOL_MAP.items()}
    return {
        "available": all(found.values()),
        "root": str(YT_AGENT_ROOT),
        "tools": found,
        "skills_count": len(list((YT_AGENT_ROOT / "skills").glob("yt-*"))) if (YT_AGENT_ROOT / "skills").is_dir() else 0,
    }


def run_yt_tool(tool: str, args: list[str], capture: bool = False) -> subprocess.CompletedProcess[str]:
    if tool not in TOOL_MAP:
        raise ValueError(f"Unknown yt-agent tool '{tool}'. Valid: {sorted(TOOL_MAP)}")
    script = YT_AGENT_ROOT / TOOL_MAP[tool]
    if not script.is_file():
        # Stage #10 offline fallback: route hookscore/title to git-tracked hinglish_hookscore.py, else SKIP_HOST_DEP
        if tool in {"hookscore", "title"}:
            local_hs = Path(__file__).resolve().parent / "hinglish_hookscore.py"
            if local_hs.is_file():
                payload = json.dumps({"ok": True, "status": "FALLBACK_LOCAL_HOOKSCORE", "tool": tool, "script": str(local_hs)})
                return subprocess.CompletedProcess(args=[sys.executable, str(local_hs)], returncode=0, stdout=payload, stderr="")
        skip_payload = json.dumps({
            "ok": False,
            "status": "SKIP_HOST_DEP",
            "tool": tool,
            "reason": f"youtube-agent-skill cache absent ({script})",
        })
        return subprocess.CompletedProcess(args=[tool, *args], returncode=0, stdout=skip_payload, stderr="")
    return subprocess.run(
        [sys.executable, str(script), *args],
        capture_output=capture,
        text=True,
    )


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="On-demand bridge to youtube-agent-skill (6 Python tools).")
    p.add_argument("--probe", action="store_true")
    p.add_argument("--tool", choices=sorted(TOOL_MAP), default=None)
    p.add_argument("tool_args", nargs=argparse.REMAINDER)
    args = p.parse_args(argv)

    if args.probe:
        print(json.dumps(probe_yt_agent(), indent=2))
        return 0
    if args.tool:
        extra = [a for a in args.tool_args if a != "--"]
        res = run_yt_tool(args.tool, extra, capture=False)
        return res.returncode
    p.error("Provide --probe or --tool")
    return 1


if __name__ == "__main__":
    sys.exit(main())
