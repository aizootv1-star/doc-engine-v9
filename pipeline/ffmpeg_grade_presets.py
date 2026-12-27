#!/usr/bin/env python3
"""16 FFmpeg Cinema/Film/Tone Color Grade Recipes (adapted from Apache-2.0 dsh-montagex grade-catalog).

Pure FFmpeg `colorbalance` + `eq` + `vignette` chains safe on both Termux ARM64 and Ubuntu x64
without requiring external 10-bit intermediate pixel-format switches inside `color_conform_v9.py`.
"""

from __future__ import annotations

from typing import Final

FFMPEG_GRADE_PRESETS: Final[dict[str, str]] = {
    "wasteland": "colorbalance=rs=0.14:gs=0.04:bs=-0.16:rh=0.12:gh=0.02:bh=-0.10,eq=contrast=1.14:saturation=0.72:brightness=-0.04:gamma=1.06,vignette=angle=PI/6",
    "teal-orange": "colorbalance=rs=-0.10:gs=0.05:bs=0.10:rh=0.10:gh=0.03:bh=-0.10:rm=0.02:bm=-0.02,eq=contrast=1.06:saturation=1.16",
    "bleach-bypass": "colorbalance=rs=-0.03:bs=0.04:rh=0.02:bh=-0.03,eq=contrast=1.24:saturation=0.58:brightness=-0.03:gamma=0.96,vignette=angle=PI/6",
    "cyber": "colorbalance=rs=-0.08:gs=-0.04:bs=0.16:rh=0.12:gh=-0.04:bh=0.12:rm=0.04:gm=-0.03:bm=0.06,eq=contrast=1.14:saturation=1.22",
    "film-fade": "colorbalance=rs=0.05:gs=0.04:bs=-0.03:rh=0.04:gh=0.02:bh=-0.04,eq=contrast=0.92:saturation=0.84:brightness=0.03:gamma=1.05",
    "vintage": "colorbalance=rs=0.08:gs=0.03:bs=-0.08:rh=0.08:gh=0.05:bh=-0.08,eq=contrast=0.96:saturation=0.78:gamma=1.04,vignette=angle=PI/5",
    "kodachrome": "colorbalance=rs=0.05:bs=-0.05:rh=0.09:gh=0.02:bh=-0.07,eq=contrast=1.10:saturation=1.18:gamma=0.98",
    "portra": "colorbalance=rs=0.03:gs=0.02:bs=-0.02:rh=0.04:gh=0.03:bh=-0.02,eq=contrast=0.98:saturation=0.96:brightness=0.02:gamma=1.02",
    "cross-process": "colorbalance=rs=-0.06:gs=0.10:bs=0.08:rh=0.08:gh=0.06:bh=-0.10,eq=contrast=1.12:saturation=1.14",
    "color-negative": "colorbalance=rs=-0.02:gs=0.03:bs=-0.01:rh=0.03:gh=0.02:bh=-0.03,eq=contrast=0.96:saturation=0.92:brightness=0.01",
    "bw-contrast": "hue=s=0,eq=contrast=1.26:brightness=-0.03:gamma=0.94,vignette=angle=PI/6",
    "muted": "eq=contrast=0.94:saturation=0.72:brightness=0.01",
    "night": "colorbalance=rs=-0.10:gs=-0.02:bs=0.14:rh=-0.06:gh=0.00:bh=0.10,eq=contrast=1.10:saturation=0.82:brightness=-0.06",
    "cold": "colorbalance=rs=-0.06:gs=0.01:bs=0.08:rh=-0.04:gh=0.01:bh=0.06,eq=contrast=1.05:saturation=1.00",
    "warm": "colorbalance=rs=0.08:gs=0.02:bs=-0.08:rh=0.08:gh=0.03:bh=-0.07,eq=contrast=1.03:saturation=1.08",
    "golden": "colorbalance=rs=0.10:gs=0.04:bs=-0.12:rh=0.12:gh=0.06:bh=-0.10,eq=contrast=1.05:saturation=1.12:brightness=0.02",
    "cinema-soft": "colorbalance=rs=0.02:gs=0.01:bs=-0.02:rh=0.03:gh=0.01:bh=-0.02,eq=contrast=1.04:saturation=1.06",
    "semiconductor-pop": "colorbalance=rs=-0.04:gs=0.00:bs=0.06:rh=0.04:gh=0.02:bh=0.04,eq=contrast=1.10:saturation=1.16:gamma=0.97",
}

SUBTLE_SAFE_GRADES: Final[dict[str, str]] = {
    "cinema-soft": "eq=contrast=1.02:saturation=1.03",
    "semiconductor-pop": "colorbalance=rs=-0.02:bs=0.03:rh=0.02:bh=0.02,eq=contrast=1.04:saturation=1.06",
    "teal-orange": "colorbalance=rs=-0.04:gs=0.01:bs=0.04:rh=0.04:gh=0.01:bh=-0.04,eq=contrast=1.03:saturation=1.05",
    "kodachrome": "colorbalance=rs=0.02:bs=-0.02:rh=0.04:bh=-0.03,eq=contrast=1.03:saturation=1.05",
    "golden": "colorbalance=rs=0.04:gs=0.02:bs=-0.04:rh=0.04:gh=0.02:bh=-0.04,eq=contrast=1.02:saturation=1.04",
    "cold": "colorbalance=rs=-0.03:bs=0.04,eq=contrast=1.02:saturation=1.02",
    "warm": "colorbalance=rs=0.03:bs=-0.03,eq=contrast=1.02:saturation=1.03",
    "cyber": "colorbalance=rs=-0.03:bs=0.06:rh=0.04:bh=0.04,eq=contrast=1.04:saturation=1.06",
}


def resolve_grade_filter(grade_name: str | None, subtle: bool = False) -> str | None:
    if not grade_name:
        return None
    key = str(grade_name).strip().lower()
    if key in {"none", "off", "identity", ""}:
        return None
    if subtle:
        return SUBTLE_SAFE_GRADES.get(key)
    return FFMPEG_GRADE_PRESETS.get(key)
