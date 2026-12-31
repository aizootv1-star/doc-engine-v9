#!/usr/bin/env python3
"""Render clean, agency-grade YouTube thumbnails from clean artwork or video frames.

Composites crisp condensed editorial display typography (DIN Condensed / Impact /
Helvetica / Baloo 2) with natural directional contrast shading onto clean
text-free artwork (from Google Flow `text_mode: "clean_artwork"`) or video frames,
preserving YouTube's bottom-right timestamp corner and compressing under 2 MB.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple


TARGET_DIMS: Dict[str, Tuple[int, int]] = {
    "16:9": (1280, 720),
    "9:16": (1080, 1920),
}

ACCENT_COLORS: Dict[str, Tuple[int, int, int]] = {
    "yellow": (250, 204, 21),
    "amber": (245, 158, 11),
    "red": (239, 68, 68),
    "emerald": (16, 185, 129),
    "cyan": (56, 189, 248),
    "white": (248, 250, 252),
}


def _find_display_font(prefer_devanagari: bool = False) -> Optional[Tuple[str, int]]:
    here = Path(__file__).resolve().parent.parent
    v9_fonts = here.parent.parent / "assets" / "fonts"
    repo_fonts = here.parent / "2d-video-editing-studio" / "fonts"
    candidates: List[Tuple[Path, int]] = []
    if prefer_devanagari:
        candidates.extend([
            (v9_fonts / "NotoSansDevanagari-Bold.ttf", 0),
            (v9_fonts / "Baloo2-ExtraBold.ttf", 0),
            (repo_fonts / "hindi" / "Baloo2-ExtraBold.ttf", 0),
            (repo_fonts / "hindi" / "Baloo2-Bold.ttf", 0),
            (repo_fonts / "hindi" / "Poppins-Black.ttf", 0),
            (repo_fonts / "Baloo2-ExtraBold.ttf", 0),
            (Path("/System/Library/Fonts/Kohinoor.ttc"), 3),
            (Path("/System/Library/Fonts/Supplemental/DevanagariMT.ttc"), 1),
            (Path("/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf"), 0),
        ])
    candidates.extend([
        (v9_fonts / "Inter-Bold.ttf", 0),
        (repo_fonts / "english" / "Montserrat-ExtraBold.ttf", 0),
        (repo_fonts / "english" / "Montserrat-Black.ttf", 0),
        (repo_fonts / "english" / "Montserrat-Bold.ttf", 0),
        (repo_fonts / "english" / "Anton-Regular.ttf", 0),
        (repo_fonts / "english" / "Aquawax-Black.ttf", 0),
        (repo_fonts / "english" / "LiberationSans-Bold.ttf", 0),
        (repo_fonts / "english" / "BebasNeue-Regular.ttf", 0),
        (Path("/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf"), 0),
        (Path("/System/Library/Fonts/Supplemental/Impact.ttf"), 0),
        (Path("/System/Library/Fonts/Supplemental/Arial Black.ttf"), 0),
        (Path("/System/Library/Fonts/Supplemental/DIN Alternate Bold.ttf"), 0),
        (Path("/System/Library/Fonts/HelveticaNeue.ttc"), 9),
        (Path("/System/Library/Fonts/Helvetica.ttc"), 1),
        (Path("/data/data/com.termux/files/usr/share/fonts/TTF/DejaVuSans-Bold.ttf"), 0),
        (Path("/data/data/com.termux/files/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"), 0),
        (Path("/usr/share/fonts/truetype/montserrat/Montserrat-ExtraBold.ttf"), 0),
        (Path("/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-Black.ttf"), 0),
        (Path("/usr/share/fonts/truetype/roboto/Roboto-Bold.ttf"), 0),
        (Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"), 0),
        (Path("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"), 0),
        (Path("/system/fonts/Roboto-Black.ttf"), 0),
        (Path("/system/fonts/Roboto-Bold.ttf"), 0),
    ])
    for cand, idx in candidates:
        if cand.exists() and cand.is_file():
            return str(cand), idx
    # Broad fallback scan inside common font directories so we never fall back to tiny bitmap default font
    for font_dir in (
        here / "assets" / "fonts",
        repo_fonts,
        Path("/System/Library/Fonts/Supplemental"),
        Path("/usr/share/fonts"),
        Path("/system/fonts"),
    ):
        if not font_dir.exists():
            continue
        for pat in ("*Bold*.ttf", "*Black*.ttf", "*Heavy*.ttf", "*Condensed*.ttf", "*.ttf"):
            hits = sorted(font_dir.rglob(pat))
            if hits:
                return str(hits[0]), 0
    return None


def _probe_video_duration(video_path: Path) -> float:
    ffprobe = shutil.which("ffprobe") or os.path.expanduser("~/.local/bin/ffprobe")
    if not ffprobe or not os.path.exists(ffprobe):
        return 0.0
    try:
        res = subprocess.run(
            [ffprobe, "-v", "quiet", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(video_path)],
            capture_output=True, text=True, timeout=15,
        )
        return max(0.0, float((res.stdout or "0").strip()))
    except Exception:
        return 0.0


def _score_frame_sharpness(img_path: Path) -> float:
    try:
        from PIL import Image, ImageFilter, ImageStat
        im = Image.open(img_path).convert("L").resize((320, 180))
        luma_stat = ImageStat.Stat(im)
        mean_luma = luma_stat.mean[0]
        contrast = luma_stat.stddev[0]
        edge_energy = ImageStat.Stat(im.filter(ImageFilter.FIND_EDGES)).mean[0]
        # Penalize near-black or washed-out white frames heavily
        exposure_ok = 1.0 if 28.0 <= mean_luma <= 228.0 else 0.25
        return (edge_energy * 1.4 + contrast * 0.9) * exposure_ok
    except Exception:
        return 0.0


def _extract_video_frame(video_path: Path, out_img: Path, at_seconds: Optional[float]) -> Path:
    ffmpeg = shutil.which("ffmpeg") or os.path.expanduser("~/.local/bin/ffmpeg")
    if not ffmpeg or not os.path.exists(ffmpeg):
        raise RuntimeError("ffmpeg binary not found in PATH or ~/.local/bin")

    if at_seconds is not None:
        timestamps = [max(0.1, float(at_seconds))]
    else:
        dur = _probe_video_duration(video_path)
        if dur >= 3.0:
            timestamps = [round(dur * 0.18, 2), round(dur * 0.48, 2), round(dur * 0.76, 2)]
        elif dur > 0.4:
            timestamps = [round(dur * 0.35, 2), round(dur * 0.65, 2)]
        else:
            timestamps = [1.0, 0.2]

    best_path: Optional[Path] = None
    best_score = -1.0
    cand_paths: List[Path] = []
    for idx, sec in enumerate(timestamps):
        cand = out_img if len(timestamps) == 1 else out_img.with_name(f"{out_img.stem}_c{idx}{out_img.suffix}")
        cmd = [
            ffmpeg, "-y",
            "-ss", f"{sec:.2f}",
            "-i", str(video_path),
            "-vframes", "1",
            "-q:v", "2",
            str(cand),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if res.returncode == 0 and cand.exists() and cand.stat().st_size > 0:
            cand_paths.append(cand)
            sc = _score_frame_sharpness(cand) if len(timestamps) > 1 else 1.0
            if sc > best_score:
                best_score = sc
                best_path = cand

    if best_path is None:
        raise RuntimeError(f"Failed to extract video frame from {video_path}")
    if best_path != out_img:
        shutil.copyfile(str(best_path), str(out_img))
    for p in cand_paths:
        if p != out_img and p.exists():
            try:
                p.unlink()
            except Exception:
                pass
    return out_img


def _generate_styled_gradient_bg(w: int, h: int, accent_color: str = "yellow"):
    from PIL import Image, ImageDraw, ImageFilter

    accent = ACCENT_COLORS.get(accent_color.lower(), ACCENT_COLORS["yellow"])
    gw, gh = 64, 64
    small = Image.new("RGB", (gw, gh), (10, 14, 24))
    pix = small.load()
    for y in range(gh):
        ty = y / max(1, gh - 1)
        for x in range(gw):
            tx = x / max(1, gw - 1)
            r = int(10 + 18 * tx + 8 * (1.0 - ty))
            g = int(14 + 22 * tx + 14 * (1.0 - ty))
            b = int(28 + 38 * tx + 24 * (1.0 - ty))
            pix[x, y] = (min(255, r), min(255, g), min(255, b))
    bg = small.resize((w, h), resample=Image.Resampling.BILINEAR)

    rgba = bg.convert("RGBA")
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    cx, cy = int(w * 0.78), int(h * 0.44)
    rx, ry = int(w * 0.34), int(h * 0.48)
    gd.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(*accent, 88))
    gd.ellipse((int(w * 0.08), int(h * 0.62), int(w * 0.46), int(h * 1.08)), fill=(56, 189, 248, 52))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=int(min(w, h) * 0.14)))
    rgba = Image.alpha_composite(rgba, glow)
    return rgba.convert("RGB")


def _derive_hook_from_title(title: str) -> str:
    import re
    stop = {"the", "a", "an", "in", "on", "of", "to", "for", "with", "and", "or", "is", "are", "how", "why", "this", "that", "your", "our", "my", "by", "from", "at", "into", "full", "complete", "tutorial", "guide", "video"}
    clean = re.sub(r"#[A-Za-z0-9_]+", " ", str(title or ""))
    tokens = re.findall(r"[A-Za-z0-9%$+'-]+", clean)
    picked = [t for t in tokens if t.lower() not in stop][:4]
    if len(picked) < 2:
        picked = tokens[:3]
    return " ".join(picked[:3]).upper() if picked else "WATCH THIS"


def _wrap_headline(words: List[str], max_lines: int = 2) -> List[str]:
    if not words:
        return []
    if len(words) == 1 or max_lines <= 1:
        return [" ".join(words)]
    if len(words) == 2 and max(len(words[0]), len(words[1])) <= 7 and len(" ".join(words)) <= 12:
        return [" ".join(words)]
    best_split = 1
    best_diff = 10**6
    for i in range(1, len(words)):
        a = " ".join(words[:i])
        b = " ".join(words[i:])
        diff = abs(len(a) - len(b))
        if diff < best_diff:
            best_diff = diff
            best_split = i
    return [" ".join(words[:best_split]), " ".join(words[best_split:])]


def _apply_directional_scrim(base_rgba, position: str):
    from PIL import Image

    w, h = base_rgba.size
    gw, gh = 64, 64
    small = Image.new("RGBA", (gw, gh), (0, 0, 0, 0))
    pix = small.load()

    if position == "left":
        max_x = int(gw * 0.65)
        for x in range(max_x):
            tx = 1.0 - (x / max(1, max_x - 1))
            alpha = int(175 * (tx ** 1.65))
            for y in range(gh):
                pix[x, y] = (8, 10, 14, alpha)
    elif position == "bottom_left":
        start_y = int(gh * 0.34)
        max_x = int(gw * 0.78)
        for y in range(start_y, gh):
            ty = (y - start_y) / max(1, gh - 1 - start_y)
            for x in range(max_x):
                tx = 1.0 - (x / max(1, max_x - 1))
                alpha = int(185 * (ty ** 1.35) * (tx ** 1.5))
                pix[x, y] = (8, 10, 14, alpha)
    elif position == "top_center":
        end_y = int(gh * 0.46)
        for y in range(end_y):
            ty = 1.0 - (y / max(1, end_y - 1))
            alpha = int(165 * (ty ** 1.55))
            for x in range(gw):
                pix[x, y] = (8, 10, 14, alpha)
    else:  # top_left default (fades to exact 0.0 at both edges — zero visible seam)
        end_y = int(gh * 0.64)
        max_x = int(gw * 0.78)
        for y in range(end_y):
            ty = 1.0 - (y / max(1, end_y - 1))
            for x in range(max_x):
                tx = 1.0 - (x / max(1, max_x - 1))
                alpha = int(175 * (ty ** 1.45) * (tx ** 1.55))
                pix[x, y] = (8, 10, 14, alpha)

    # Subtle bottom-right protective vignette for YouTube's duration badge
    br_x0 = int(gw * 0.68)
    br_y0 = int(gh * 0.72)
    for y in range(br_y0, gh):
        ty = (y - br_y0) / max(1, gh - 1 - br_y0)
        for x in range(br_x0, gw):
            tx = (x - br_x0) / max(1, gw - 1 - br_x0)
            a_br = int(125 * (tx ** 1.5) * (ty ** 1.5))
            cur = pix[x, y]
            if a_br > cur[3]:
                pix[x, y] = (6, 8, 12, a_br)

    overlay = small.resize((w, h), resample=Image.Resampling.BILINEAR)
    return Image.alpha_composite(base_rgba, overlay)


def render_thumbnail(
    image_path: Optional[Path] = None,
    video_path: Optional[Path] = None,
    at_seconds: Optional[float] = None,
    gradient_bg: bool = False,
    text: str = "",
    title: str = "",
    aspect_ratio: str = "16:9",
    position: str = "top_left",
    accent_color: str = "yellow",
    accent_last: bool = True,
    accent_word: str = "",
    contrast_boost: float = 1.10,
    out_path: Optional[Path] = None,
) -> dict:
    try:
        from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps
    except ImportError as exc:
        raise RuntimeError(f"Pillow (PIL) required — install via `pip3 install pillow` (or `pkg install python-pillow` on Termux): {exc}")

    ar = "9:16" if str(aspect_ratio).strip() == "9:16" else "16:9"
    target_w, target_h = TARGET_DIMS[ar]

    tmp_frame: Optional[Path] = None
    src_img_path = image_path
    source_kind = "image"
    if src_img_path is None and video_path is not None:
        out_dir = Path.home() / "yt-thumbs"
        out_dir.mkdir(parents=True, exist_ok=True)
        tmp_frame = out_dir / f".frame_{video_path.stem}.jpg"
        src_img_path = _extract_video_frame(video_path, tmp_frame, at_seconds)
        source_kind = "video_keyframe"

    if src_img_path is not None and src_img_path.exists():
        img = Image.open(src_img_path)
        img = ImageOps.exif_transpose(img).convert("RGB")
        src_ar = img.width / max(1, img.height)
        tgt_ar = target_w / max(1, target_h)
        center = (0.5, 0.34) if (tgt_ar > 1.2 and src_ar < 0.9) else (0.5, 0.5)
        img = ImageOps.fit(img, (target_w, target_h), method=Image.Resampling.LANCZOS, centering=center)
    elif gradient_bg:
        img = _generate_styled_gradient_bg(target_w, target_h, accent_color=accent_color)
        source_kind = "gradient"
    else:
        raise FileNotFoundError(f"Source image/video not found: {src_img_path or video_path}")

    if contrast_boost and abs(contrast_boost - 1.0) > 0.01:
        img = ImageEnhance.Contrast(img).enhance(contrast_boost)

    rgba = img.convert("RGBA")
    raw_text = str(text or "").strip()
    if not raw_text and title:
        raw_text = _derive_hook_from_title(title)
    headline = " ".join(raw_text.split())

    font_used = None
    stroke_w = 0
    if headline:
        has_devanagari = any("\u0900" <= ch <= "\u097f" for ch in headline)
        if not has_devanagari:
            headline = headline.upper()

        font_spec = _find_display_font(prefer_devanagari=has_devanagari)
        font_path, font_idx = font_spec if font_spec else (None, 0)
        if not font_path:
            raise RuntimeError("No bold scalable TrueType (.ttf/.ttc) display font found — refusing to render tiny default bitmap font.")
        font_used = Path(font_path).name

        pos = position if position in ("top_left", "left", "bottom_left", "top_center") else (
            "top_center" if ar == "9:16" else "top_left"
        )
        rgba = _apply_directional_scrim(rgba, pos)

        words = headline.split()
        if len(words) > 4:
            words = words[:4]
        lines = _wrap_headline(words, max_lines=2)

        max_text_w = int(target_w * (0.84 if pos == "top_center" else 0.58))
        font_size = int(target_h * (0.10 if ar == "9:16" else 0.175))
        min_size = 44

        def _load_font(sz: int):
            try:
                return ImageFont.truetype(font_path, sz, index=font_idx)
            except Exception:
                return ImageFont.truetype(font_path, sz)

        probe_draw = ImageDraw.Draw(rgba)
        font = _load_font(font_size)
        stroke_w = max(5, int(round(font_size * 0.068)))
        while font_size > min_size:
            stroke_w = max(5, int(round(font_size * 0.068)))
            longest = max(
                (probe_draw.textbbox((0, 0), line, font=font, stroke_width=stroke_w)[2] -
                 probe_draw.textbbox((0, 0), line, font=font, stroke_width=stroke_w)[0])
                for line in lines
            ) if lines else 0
            if longest <= max_text_w:
                break
            font_size -= 4
            font = _load_font(font_size)

        stroke_w = max(5, int(round(font_size * 0.068)))
        line_bboxes: List[Tuple[int, int, int, int]] = []
        line_heights: List[int] = []
        line_widths: List[float] = []
        for line in lines:
            bb = probe_draw.textbbox((0, 0), line, font=font, stroke_width=stroke_w)
            line_bboxes.append(bb)
            line_widths.append(float(bb[2] - bb[0]))
            line_heights.append(int(bb[3] - bb[1]))

        line_gap = max(12, int(font_size * 0.16))
        total_h = sum(line_heights) + line_gap * max(0, len(lines) - 1)

        pad_x = int(target_w * 0.055)
        pad_y = int(target_h * (0.14 if ar == "9:16" else 0.095))
        if pos == "left":
            y0 = max(pad_y, (target_h - total_h) // 2)
        elif pos == "bottom_left":
            y0 = max(pad_y, target_h - total_h - int(target_h * 0.11))
        else:
            y0 = pad_y

        shadow_layer = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
        shadow_draw = ImageDraw.Draw(shadow_layer)
        text_layer = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
        text_draw = ImageDraw.Draw(text_layer)

        accent_rgb = ACCENT_COLORS.get(accent_color.lower(), ACCENT_COLORS["yellow"])
        accent_target = accent_word.upper().strip() if accent_word else ""

        # Identify which line/word receives emphasis accent
        accent_word_idx: Optional[int] = None
        if accent_target:
            for idx, w_tok in enumerate(words):
                if w_tok.strip(".,!?:\"'") == accent_target.strip(".,!?:\"'"):
                    accent_word_idx = idx
                    break
        elif accent_last and len(words) >= 2:
            accent_word_idx = len(words) - 1

        word_cursor = 0
        cur_y = y0
        space_w = float(probe_draw.textlength(" ", font=font))
        for line_idx, line in enumerate(lines):
            lw = line_widths[line_idx]
            y_offset = -line_bboxes[line_idx][1]
            cur_x = ((target_w - lw) / 2.0) if pos == "top_center" else float(pad_x)
            for tok in line.split():
                is_acc = (accent_word_idx is not None and word_cursor == accent_word_idx)
                fill_rgb = accent_rgb if is_acc else (248, 250, 252)
                draw_y = cur_y + y_offset
                shadow_draw.text(
                    (cur_x + 5, draw_y + 7),
                    tok,
                    font=font,
                    fill=(0, 0, 0, 225),
                    stroke_width=stroke_w + 2,
                    stroke_fill=(0, 0, 0, 225),
                )
                text_draw.text(
                    (cur_x, draw_y),
                    tok,
                    font=font,
                    fill=(*fill_rgb, 255),
                    stroke_width=stroke_w,
                    stroke_fill=(8, 10, 16, 255),
                )
                cur_x += float(probe_draw.textlength(tok, font=font)) + space_w
                word_cursor += 1
            cur_y += line_heights[line_idx] + line_gap

        shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=11))
        rgba = Image.alpha_composite(rgba, shadow_layer)
        rgba = Image.alpha_composite(rgba, text_layer)

    if out_path is None:
        out_dir = Path.home() / "yt-thumbs"
        out_dir.mkdir(parents=True, exist_ok=True)
        stem = (src_img_path.stem if src_img_path else (video_path.stem if video_path else "thumb")).replace(" ", "_")
        out_path = out_dir / f"{stem}_final.jpg"
    else:
        out_path.parent.mkdir(parents=True, exist_ok=True)

    final_rgb = rgba.convert("RGB")
    max_bytes = int(1.85 * 1024 * 1024)
    quality = 94
    while quality >= 60:
        final_rgb.save(str(out_path), format="JPEG", quality=quality, optimize=True, progressive=True)
        if out_path.stat().st_size <= max_bytes:
            break
        quality -= 6

    if tmp_frame and tmp_frame.exists():
        try:
            tmp_frame.unlink()
        except Exception:
            pass

    size_bytes = out_path.stat().st_size
    has_deva = any("\u0900" <= ch <= "\u097F" for ch in (headline or ""))
    raqm_warn = None
    if has_deva:
        try:
            from PIL import features as _pil_features

            if not _pil_features.check("raqm"):
                raqm_warn = "Termux PIL lacks libraqm; render Devanagari thumbnails via Remotion ThumbnailStudioV9.tsx (Chromium HarfBuzz)."
        except Exception:
            pass
    return {
        "success": True,
        "path": str(out_path),
        "source_kind": source_kind,
        "width": target_w,
        "height": target_h,
        "aspect_ratio": ar,
        "bytes": size_bytes,
        "under_2mb": size_bytes < 2 * 1024 * 1024,
        "under_50mb": size_bytes < 50 * 1024 * 1024,
        "devanagariShapingWarning": raqm_warn,
        "quality": quality,
        "text": headline or None,
        "text_rendered": bool(headline),
        "stroke_width": stroke_w,
        "font_used": font_used,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Agency-grade YouTube thumbnail compositor")
    parser.add_argument("--image", help="Clean background image path")
    parser.add_argument("--video", help="Extract a sharp high-contrast keyframe from video file")
    parser.add_argument("--gradient", action="store_true", help="Generate a clean styled studio gradient background when no image/video is given")
    parser.add_argument("--at", type=float, default=None, help="Timestamp in seconds for --video frame (omit to auto-pick sharpest frame)")
    parser.add_argument("--text", default="", help="Short punchy 2-4 word overlay headline")
    parser.add_argument("--title", default="", help="Optional full video title (auto-derives a 2-4 word hook if --text is omitted)")
    parser.add_argument("--aspect", default="16:9", choices=["16:9", "9:16"])
    parser.add_argument("--position", default="top_left", choices=["top_left", "left", "bottom_left", "top_center"])
    parser.add_argument("--accent-color", default="yellow", choices=list(ACCENT_COLORS.keys()))
    parser.add_argument("--accent-word", default="", help="Specific word to highlight in accent color")
    parser.add_argument("--no-accent-last", action="store_true", help="Disable auto-accent on last word")
    parser.add_argument("--contrast", type=float, default=1.10)
    parser.add_argument("--out", help="Output JPEG path")
    args = parser.parse_args()

    if not args.image and not args.video and not args.gradient:
        parser.error("Provide --image, --video, or --gradient")

    res = render_thumbnail(
        image_path=Path(args.image).expanduser() if args.image else None,
        video_path=Path(args.video).expanduser() if args.video else None,
        at_seconds=args.at,
        gradient_bg=args.gradient,
        text=args.text,
        title=args.title,
        aspect_ratio=args.aspect,
        position=args.position,
        accent_color=args.accent_color,
        accent_last=not args.no_accent_last,
        accent_word=args.accent_word,
        contrast_boost=args.contrast,
        out_path=Path(args.out).expanduser() if args.out else None,
    )
    print(json.dumps(res, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
