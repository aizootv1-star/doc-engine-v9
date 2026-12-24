#!/usr/bin/env python3
"""Canonical YouTube URL parser for videos, Shorts, live/embed links, channels, and @handles.

Adapted from sergebulaev/youtube-skills (MIT License).
"""
from __future__ import annotations

import json
import re
import sys
from typing import Any, Optional

_VIDEO_ID = r"[A-Za-z0-9_-]{11}"
_SHORTS_RE = re.compile(r"(?:https?://)?(?:[\w.]+\.)?youtube\.com/shorts/(?P<id>" + _VIDEO_ID + r")", re.I)
_WATCH_RE = re.compile(r"(?:https?://)?(?:[\w.]+\.)?youtube\.com/watch\?(?:[^ ]*&)?v=(?P<id>" + _VIDEO_ID + r")", re.I)
_SHORTLINK_RE = re.compile(r"(?:https?://)?youtu\.be/(?P<id>" + _VIDEO_ID + r")", re.I)
_EMBED_RE = re.compile(r"(?:https?://)?(?:[\w.]+\.)?youtube\.com/(?:embed|live|v)/(?P<id>" + _VIDEO_ID + r")", re.I)
_CHANNEL_RE = re.compile(r"(?:https?://)?(?:[\w.]+\.)?youtube\.com/channel/(?P<cid>UC[A-Za-z0-9_-]{22})", re.I)
_HANDLE_RE = re.compile(r"(?:https?://)?(?:[\w.]+\.)?youtube\.com/@(?P<handle>[A-Za-z0-9._-]+)", re.I)
_CUSTOM_RE = re.compile(r"(?:https?://)?(?:[\w.]+\.)?youtube\.com/(?:c|user)/(?P<name>[A-Za-z0-9._-]+)", re.I)


def parse_youtube_url(url: str) -> dict[str, Any]:
    out: dict[str, Any] = {
        "video_id": None,
        "handle": None,
        "channel_id": None,
        "is_short": False,
        "url_type": "unknown",
        "canonical_url": None,
    }
    text = (url or "").strip()
    if not text:
        return out

    m = _SHORTS_RE.search(text)
    if m:
        vid = m.group("id")
        out.update(video_id=vid, is_short=True, url_type="short", canonical_url=f"https://www.youtube.com/shorts/{vid}")
        return out

    for rx in (_WATCH_RE, _SHORTLINK_RE, _EMBED_RE):
        m = rx.search(text)
        if m:
            vid = m.group("id")
            out.update(video_id=vid, url_type="video", canonical_url=f"https://www.youtube.com/watch?v={vid}")
            return out

    m = _CHANNEL_RE.search(text)
    if m:
        cid = m.group("cid")
        out.update(channel_id=cid, url_type="channel", canonical_url=f"https://www.youtube.com/channel/{cid}")
        return out

    m = _HANDLE_RE.search(text)
    if m:
        handle = m.group("handle")
        out.update(handle=handle, url_type="channel", canonical_url=f"https://www.youtube.com/@{handle}")
        return out

    m = _CUSTOM_RE.search(text)
    if m:
        name = m.group("name")
        out.update(handle=name, url_type="channel", canonical_url=f"https://www.youtube.com/c/{name}")
        return out

    if re.fullmatch(_VIDEO_ID, text):
        out.update(video_id=text, url_type="video", canonical_url=f"https://www.youtube.com/watch?v={text}")
    elif re.fullmatch(r"UC[A-Za-z0-9_-]{22}", text):
        out.update(channel_id=text, url_type="channel", canonical_url=f"https://www.youtube.com/channel/{text}")

    return out


if __name__ == "__main__":
    arg = sys.argv[1] if len(sys.argv) > 1 else ""
    print(json.dumps(parse_youtube_url(arg), indent=2))
