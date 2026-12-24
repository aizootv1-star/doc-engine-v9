#!/usr/bin/env python3
"""
YouTube Automation - Local Video Analyzer, Whisper Transcriber & Keyframe Extractor.

Inspects any video with ffprobe, extracts keyframes with ffmpeg, transcribes audio with
timestamped segments via local Whisper (openai-whisper or faster-whisper fallback),
writes YouTube-ready .srt/.vtt/.txt files and auto-derived chapters, and outputs JSON.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


def _resolve_path(raw: str) -> Path:
    s = str(raw or "").strip()
    if s.startswith("file://"):
        from urllib.parse import unquote
        s = unquote(s[7:])
    return Path(os.path.expanduser(s)).resolve()


def _fmt_ts_youtube(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    hrs, rem = divmod(total, 3600)
    mins, secs = divmod(rem, 60)
    if hrs > 0:
        return f"{hrs}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def _fmt_ts_srt(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hrs, rem = divmod(ms_total, 3600_000)
    mins, rem = divmod(rem, 60_000)
    secs, ms = divmod(rem, 1000)
    return f"{hrs:02d}:{mins:02d}:{secs:02d},{ms:03d}"


def _fmt_ts_vtt(seconds: float) -> str:
    return _fmt_ts_srt(seconds).replace(",", ".")


def _run_ffprobe(video_path: Path) -> Dict[str, Any]:
    ffprobe = shutil.which("ffprobe") or os.path.expanduser("~/.local/bin/ffprobe")
    if not ffprobe or not os.path.exists(ffprobe):
        raise RuntimeError("ffprobe binary not found in PATH or ~/.local/bin")

    cmd = [
        ffprobe,
        "-v", "quiet",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        str(video_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if res.returncode != 0 or not res.stdout.strip():
        raise RuntimeError(f"ffprobe failed on {video_path}: {res.stderr.strip()}")

    data = json.loads(res.stdout)
    fmt = data.get("format", {})
    streams = data.get("streams", [])

    duration = float(fmt.get("duration") or 0.0)
    video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    if duration <= 0.0 and video_stream and video_stream.get("duration"):
        duration = float(video_stream["duration"])

    width = int(video_stream.get("width") or 1920) if video_stream else 1920
    height = int(video_stream.get("height") or 1080) if video_stream else 1080

    # Respect rotation metadata if portrait video was stored rotated
    rotation = 0
    if video_stream:
        for sd in video_stream.get("side_data_list", []):
            if "rotation" in sd and sd["rotation"] is not None:
                try:
                    rotation = int(round(float(sd["rotation"]))) % 360
                    break
                except (ValueError, TypeError):
                    pass
        if not rotation and video_stream.get("tags", {}).get("rotate") is not None:
            try:
                rotation = int(round(float(video_stream["tags"]["rotate"]))) % 360
            except (ValueError, TypeError):
                pass
    if rotation in (90, 270):
        width, height = height, width

    # Account for anamorphic sample_aspect_ratio when pixels are non-square (e.g. 1440x1080 SAR 4:3 -> 16:9)
    display_width, display_height = width, height
    if video_stream:
        sar = str(video_stream.get("sample_aspect_ratio") or "")
        if ":" in sar:
            try:
                sn, sd_val = [float(x) for x in sar.split(":", 1)]
                if sn > 0 and sd_val > 0 and abs(sn - sd_val) > 0.01:
                    if rotation in (90, 270):
                        display_height = int(round(height * (sn / sd_val)))
                    else:
                        display_width = int(round(width * (sn / sd_val)))
            except (ValueError, TypeError, ZeroDivisionError):
                pass

    fps = 30.0
    if video_stream:
        r_fps = str(video_stream.get("r_frame_rate") or "30/1")
        if "/" in r_fps:
            num, den = r_fps.split("/", 1)
            if float(den) > 0:
                fps = round(float(num) / float(den), 2)

    ratio = display_width / max(1, display_height)
    if abs(ratio - 21 / 9) < 0.16:
        aspect_ratio = "21:9"
    elif abs(ratio - 16 / 9) < 0.12:
        aspect_ratio = "16:9"
    elif abs(ratio - 3 / 2) < 0.08:
        aspect_ratio = "3:2"
    elif abs(ratio - 4 / 3) < 0.09:
        aspect_ratio = "4:3"
    elif abs(ratio - 1.0) < 0.08:
        aspect_ratio = "1:1"
    elif abs(ratio - 4 / 5) < 0.09:
        aspect_ratio = "4:5"
    elif abs(ratio - 2 / 3) < 0.08:
        aspect_ratio = "2:3"
    elif abs(ratio - 9 / 16) < 0.12:
        aspect_ratio = "9:16"
    else:
        aspect_ratio = f"{display_width}:{display_height}"

    is_vertical = display_height > display_width
    is_square = abs(ratio - 1.0) < 0.08
    # YouTube Shorts accepts vertical/square videos up to 3 min (180s); <= 60s is classic Shorts
    is_short = (is_vertical or is_square) and duration <= 180.5
    is_classic_short = (is_vertical or is_square) and duration <= 60.5
    is_extended_short = (is_vertical or is_square) and (60.5 < duration <= 180.5)
    recommended_thumbnail_aspect = "9:16" if is_short else "16:9"

    file_size_bytes = video_path.stat().st_size
    hrs, rem = divmod(int(duration), 3600)
    mins, secs = divmod(rem, 60)
    duration_iso = f"PT{hrs}H{mins}M{secs}S" if hrs else (f"PT{mins}M{secs}S" if mins else f"PT{secs}S")

    return {
        "media_path": str(video_path),
        "filename": video_path.name,
        "stem": video_path.stem,
        "container": video_path.suffix.lstrip(".").lower(),
        "file_size_bytes": file_size_bytes,
        "file_size_mb": round(file_size_bytes / (1024 * 1024), 2),
        "duration": round(duration, 2),
        "duration_formatted": _fmt_ts_youtube(duration),
        "duration_iso": duration_iso,
        "width": display_width,
        "height": display_height,
        "rotation": rotation,
        "aspect_ratio": aspect_ratio,
        "orientation": "vertical" if is_vertical else ("square" if is_square else "landscape"),
        "is_vertical": is_vertical,
        "is_short": is_short,
        "is_classic_short": is_classic_short,
        "is_extended_short": is_extended_short,
        "youtube_format": "short" if is_short else "long_video",
        "recommended_thumbnail_aspect": recommended_thumbnail_aspect,
        "fps": fps,
        "video_codec": video_stream.get("codec_name", "unknown") if video_stream else "none",
        "audio_codec": audio_stream.get("codec_name", "none") if audio_stream else "none",
        "has_audio": audio_stream is not None,
    }


def _extract_keyframes(video_path: Path, out_dir: Path, duration: float) -> List[Dict[str, Any]]:
    ffmpeg = shutil.which("ffmpeg") or os.path.expanduser("~/.local/bin/ffmpeg")
    if not ffmpeg or not os.path.exists(ffmpeg) or duration <= 0:
        return []

    marks = [
        ("hook", min(max(0.5, duration * 0.12), max(0.5, duration - 0.3))),
        ("mid", duration * 0.50),
        ("climax", max(0.5, duration * 0.85)),
    ]
    frames: List[Dict[str, Any]] = []
    seen_ts = set()
    for label, ts in marks:
        ts_round = round(ts, 2)
        if ts_round in seen_ts and len(marks) > 1:
            continue
        seen_ts.add(ts_round)
        out_jpg = out_dir / f"frame_{label}.jpg"
        cmd = [
            ffmpeg,
            "-y",
            "-ss", f"{ts_round:.2f}",
            "-i", str(video_path),
            "-frames:v", "1",
            "-q:v", "2",
            str(out_jpg),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=25)
        if res.returncode == 0 and out_jpg.exists() and out_jpg.stat().st_size > 0:
            frames.append({
                "label": label,
                "at_seconds": ts_round,
                "timestamp": _fmt_ts_youtube(ts_round),
                "path": str(out_jpg),
            })
    return frames


def _extract_audio_wav(video_path: Path, wav_path: Path) -> bool:
    ffmpeg = shutil.which("ffmpeg") or os.path.expanduser("~/.local/bin/ffmpeg")
    if not ffmpeg or not os.path.exists(ffmpeg):
        return False
    cmd = [
        ffmpeg,
        "-y",
        "-i", str(video_path),
        "-vn",
        "-acodec", "pcm_s16le",
        "-ar", "16000",
        "-ac", "1",
        str(wav_path),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    return res.returncode == 0 and wav_path.exists() and wav_path.stat().st_size > 100


def _has_devanagari(text: str) -> bool:
    return any("\u0900" <= ch <= "\u097F" for ch in (text or ""))


def _has_perso_arabic(text: str) -> bool:
    return any("\u0600" <= ch <= "\u06FF" for ch in (text or ""))


def _parse_srt_or_vtt(sub_path: Path) -> List[Dict[str, Any]]:
    raw = sub_path.read_text(encoding="utf-8", errors="ignore").lstrip("\ufeff")
    blocks = re.split(r"\r?\n\s*\r?\n", raw.strip())
    segments: List[Dict[str, Any]] = []

    def _to_sec(ts: str) -> float:
        ts = ts.strip().replace(",", ".")
        parts = ts.split(":")
        if len(parts) == 3:
            return float(parts[0]) * 3600 + float(parts[1]) * 60 + float(parts[2])
        if len(parts) == 2:
            return float(parts[0]) * 60 + float(parts[1])
        return 0.0

    for blk in blocks:
        lines = [ln.strip() for ln in blk.splitlines() if ln.strip()]
        if not lines or lines[0].upper().startswith(("WEBVTT", "NOTE", "KIND:", "LANGUAGE:")):
            continue
        ts_idx = next((i for i, ln in enumerate(lines) if "-->" in ln), -1)
        if ts_idx == -1:
            continue
        m = re.search(r"(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{2,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{2,3})", lines[ts_idx])
        if not m:
            continue
        start = _to_sec(m.group(1))
        end = max(start + 0.1, _to_sec(m.group(2)))
        txt = " ".join(re.sub(r"<[^>]+>", "", ln) for ln in lines[ts_idx + 1:]).strip()
        if not txt:
            continue
        segments.append({
            "id": len(segments) + 1,
            "start": round(start, 2),
            "end": round(end, 2),
            "start_ts": _fmt_ts_youtube(start),
            "end_ts": _fmt_ts_youtube(end),
            "text": txt,
        })
    return segments


def _discover_sibling_transcript(video_path: Path, out_dir: Path) -> Optional[Tuple[str, str, List[Dict[str, Any]], str, Optional[str], Optional[str]]]:
    """Reuse clean project subtitles/scripts adjacent to the rendered video when available (instant, zero Whisper distortion)."""
    search_roots = [video_path.parent]
    if video_path.parent.parent != video_path.parent:
        search_roots.append(video_path.parent.parent)
        for sub in ("output", "plans"):
            p = video_path.parent.parent / sub
            if p.exists() and p not in search_roots:
                search_roots.append(p)

    srt_candidates: List[Path] = []
    vtt_candidates: List[Path] = []
    for root in search_roots:
        for name in (f"{video_path.stem}.srt", "subtitles.srt", "captions.srt"):
            cand = root / name
            if cand.exists() and cand.is_file() and cand not in srt_candidates:
                srt_candidates.append(cand)
        for name in (f"{video_path.stem}.vtt", "subtitles.vtt", "captions.vtt"):
            cand = root / name
            if cand.exists() and cand.is_file() and cand not in vtt_candidates:
                vtt_candidates.append(cand)

    segments: List[Dict[str, Any]] = []
    src_sub: Optional[Path] = None
    for cand in srt_candidates + vtt_candidates:
        parsed = _parse_srt_or_vtt(cand)
        if parsed:
            segments = parsed
            src_sub = cand
            break

    script_text = ""
    script_src: Optional[Path] = None
    for root in search_roots:
        for name in ("script.txt", "aistudio_script.txt", "transcript.txt", "LINES.tsv"):
            cand = root / name
            if cand.exists() and cand.is_file():
                raw = cand.read_text(encoding="utf-8", errors="ignore").strip()
                if not raw:
                    continue
                if cand.name == "LINES.tsv":
                    spoken = []
                    for ln in raw.splitlines():
                        cols = ln.split("\t")
                        if cols and cols[0].lower() not in ("id", "line", "line_id"):
                            spoken.append(cols[-1].strip())
                    raw = " ".join(s for s in spoken if s)
                if raw:
                    script_text = re.sub(r"\[[^\]]+\]", " ", raw)
                    script_text = re.sub(r"\s+", " ", script_text).strip()
                    script_src = cand
                    break
        if script_text:
            break

    if not segments and not script_text:
        return None

    full_text = script_text or " ".join(s["text"] for s in segments).strip()
    detected_lang = "hi" if _has_devanagari(full_text) else ("ur" if _has_perso_arabic(full_text) else "en")

    srt_out = str(src_sub) if src_sub and src_sub.suffix.lower() == ".srt" else None
    vtt_out = str(src_sub) if src_sub and src_sub.suffix.lower() == ".vtt" else None
    if segments and not srt_out:
        srt_out, vtt_out = _write_subtitles(segments, out_dir)
    elif segments and not vtt_out:
        _, vtt_out = _write_subtitles(segments, out_dir)

    src_label = f"project_files:{(src_sub or script_src).name}"
    return full_text, detected_lang, segments, src_label, srt_out, vtt_out


def _transcribe_whisper(
    wav_path: Path,
    model_name: str = "base",
    language: Optional[str] = None,
) -> Tuple[str, str, List[Dict[str, Any]], str]:
    """
    Transcribes 16kHz WAV audio using openai-whisper first, then faster-whisper fallback.
    Automatically guards Hindi audio against Whisper outputting Perso-Arabic script when small model is cached.
    Returns: (full_text, detected_language, segments, engine_used)
    """
    try:
        import contextlib
        import io
        import whisper  # type: ignore

        def _run_openai(m_name: str, lang_arg: Optional[str], prompt: Optional[str] = None) -> Dict[str, Any]:
            with contextlib.redirect_stdout(io.StringIO()):
                model = whisper.load_model(m_name)
                kwargs: Dict[str, Any] = {"fp16": False, "verbose": None}
                if lang_arg:
                    kwargs["language"] = lang_arg
                if prompt:
                    kwargs["initial_prompt"] = prompt
                return model.transcribe(str(wav_path), **kwargs)

        active_model = model_name
        result = _run_openai(active_model, language)
        detected_lang = str(result.get("language") or language or "en")
        full_text = str(result.get("text") or "").strip()

        # If Whisper detected Hindi/Urdu and printed Perso-Arabic script when user didn't ask for Urdu,
        # retry with cached 'small' model in Hindi to preserve Devanagari instead of Arabic script.
        small_cached = (Path.home() / ".cache" / "whisper" / "small.pt").exists()
        if (language or "").lower() != "ur" and detected_lang in ("hi", "ur") and _has_perso_arabic(full_text) and not _has_devanagari(full_text):
            if active_model in ("tiny", "base") and small_cached:
                retry = _run_openai("small", "hi")
                retry_text = str(retry.get("text") or "").strip()
                if _has_devanagari(retry_text):
                    result = retry
                    full_text = retry_text
                    detected_lang = "hi"
                    active_model = "small"

        segments: List[Dict[str, Any]] = []
        for idx, seg in enumerate(result.get("segments") or [], start=1):
            text = str(seg.get("text") or "").strip()
            if not text:
                continue
            start = float(seg.get("start") or 0.0)
            end = float(seg.get("end") or start)
            segments.append({
                "id": idx,
                "start": round(start, 2),
                "end": round(end, 2),
                "start_ts": _fmt_ts_youtube(start),
                "end_ts": _fmt_ts_youtube(end),
                "text": text,
            })
        if not full_text and segments:
            full_text = " ".join(s["text"] for s in segments)
        return full_text, detected_lang, segments, f"openai-whisper:{active_model}"
    except ImportError:
        pass

    try:
        from faster_whisper import WhisperModel  # type: ignore

        fw = WhisperModel(model_name, device="cpu", compute_type="int8")
        seg_iter, info = fw.transcribe(str(wav_path), language=language or None)
        detected_lang = str(getattr(info, "language", None) or language or "en")
        segments = []
        parts = []
        for idx, seg in enumerate(seg_iter, start=1):
            text = str(seg.text or "").strip()
            if not text:
                continue
            parts.append(text)
            segments.append({
                "id": idx,
                "start": round(float(seg.start), 2),
                "end": round(float(seg.end), 2),
                "start_ts": _fmt_ts_youtube(float(seg.start)),
                "end_ts": _fmt_ts_youtube(float(seg.end)),
                "text": text,
            })
        return " ".join(parts).strip(), detected_lang, segments, f"faster-whisper:{model_name}"
    except ImportError as exc:
        raise RuntimeError(
            "Neither openai-whisper nor faster-whisper is installed. "
            "Install with: pip3 install openai-whisper"
        ) from exc


def _clean_chapter_heading(text: str, fallback: str) -> str:
    cleaned = re.sub(r"[\r\n]+", " ", str(text or "")).strip()
    cleaned = re.sub(r"^[\-\*\d\.\:\s]+", "", cleaned)
    words = [w for w in cleaned.split() if w]
    if not words:
        return fallback
    heading = " ".join(words[:7]).rstrip(".,;:!?-")
    if len(heading) > 58:
        heading = heading[:55].rsplit(" ", 1)[0]
    return heading[:1].upper() + heading[1:] if heading else fallback


def _build_chapters(segments: List[Dict[str, Any]], duration: float) -> List[Dict[str, Any]]:
    """
    YouTube requires:
    - First chapter at 00:00
    - At least 3 chapters
    - Each chapter >= 10 seconds long
    """
    if not segments or duration < 35:
        return []

    target_count = 3 if duration < 90 else (4 if duration < 240 else (5 if duration < 600 else 6))
    min_gap = max(12.0, duration / (target_count + 0.5))

    chapters: List[Dict[str, Any]] = [{
        "time": "00:00",
        "seconds": 0.0,
        "title": _clean_chapter_heading(segments[0]["text"], "Introduction & Hook"),
    }]

    last_sec = 0.0
    for seg in segments[1:]:
        sec = float(seg["start"])
        if sec - last_sec >= min_gap and (duration - sec) >= 10.0:
            chapters.append({
                "time": _fmt_ts_youtube(sec),
                "seconds": round(sec, 2),
                "title": _clean_chapter_heading(seg["text"], f"Part {len(chapters) + 1}"),
            })
            last_sec = sec
            if len(chapters) >= target_count:
                break

    if len(chapters) < 3:
        return []
    return chapters


def _write_subtitles(segments: List[Dict[str, Any]], out_dir: Path) -> Tuple[Optional[str], Optional[str]]:
    if not segments:
        return None, None

    srt_lines = []
    vtt_lines = ["WEBVTT", ""]
    for i, seg in enumerate(segments, start=1):
        s_srt = _fmt_ts_srt(seg["start"])
        e_srt = _fmt_ts_srt(max(seg["end"], seg["start"] + 0.4))
        srt_lines.extend([str(i), f"{s_srt} --> {e_srt}", seg["text"], ""])

        s_vtt = _fmt_ts_vtt(seg["start"])
        e_vtt = _fmt_ts_vtt(max(seg["end"], seg["start"] + 0.4))
        vtt_lines.extend([f"{s_vtt} --> {e_vtt}", seg["text"], ""])

    srt_path = out_dir / "subtitles.srt"
    vtt_path = out_dir / "subtitles.vtt"
    srt_path.write_text("\n".join(srt_lines), encoding="utf-8")
    vtt_path.write_text("\n".join(vtt_lines), encoding="utf-8")
    return str(srt_path), str(vtt_path)


def analyze_video(
    video_path: Path,
    out_dir: Optional[Path] = None,
    model_name: str = "base",
    language: Optional[str] = None,
    use_whisper: bool = True,
    use_cache: bool = True,
) -> Dict[str, Any]:
    if not video_path.exists() or not video_path.is_file():
        raise FileNotFoundError(f"Video file not found: {video_path}")

    st = video_path.stat()
    sig_raw = f"v2:{video_path}:{st.st_size}:{int(st.st_mtime)}:{model_name}:{language or ''}:{use_whisper}"
    sig = hashlib.sha256(sig_raw.encode("utf-8")).hexdigest()[:10]
    safe_stem = re.sub(r"[^A-Za-z0-9._-]+", "_", video_path.stem).strip("_")[:40] or "video"

    if out_dir is None:
        out_dir = Path.home() / "yt-analysis" / f"{safe_stem}_{sig}"
    out_dir.mkdir(parents=True, exist_ok=True)
    analysis_json = out_dir / "analysis.json"

    if use_cache and analysis_json.exists():
        try:
            cached = json.loads(analysis_json.read_text(encoding="utf-8"))
            if cached.get("cache_signature") == sig:
                cached["from_cache"] = True
                return cached
        except Exception:
            pass

    video_info = _run_ffprobe(video_path)
    keyframes = _extract_keyframes(video_path, out_dir, video_info["duration"])

    transcript_text = ""
    detected_language = language or "en"
    segments: List[Dict[str, Any]] = []
    whisper_engine = "disabled"
    transcript_error: Optional[str] = None
    srt_path: Optional[str] = None
    vtt_path: Optional[str] = None

    sibling = _discover_sibling_transcript(video_path, out_dir)
    if sibling is not None:
        transcript_text, detected_language, segments, whisper_engine, srt_path, vtt_path = sibling
        if language:
            detected_language = language
    elif use_whisper and video_info["has_audio"]:
        with tempfile.TemporaryDirectory(prefix="yt_whisper_") as tmpdir:
            wav_path = Path(tmpdir) / "audio.wav"
            if _extract_audio_wav(video_path, wav_path):
                try:
                    transcript_text, detected_language, segments, whisper_engine = _transcribe_whisper(
                        wav_path, model_name=model_name, language=language
                    )
                except Exception as exc:
                    transcript_error = str(exc)
            else:
                transcript_error = "Failed to extract audio stream with ffmpeg."
    elif use_whisper and not video_info["has_audio"]:
        whisper_engine = "no_audio_stream"

    if not srt_path and segments:
        srt_path, vtt_path = _write_subtitles(segments, out_dir)
    txt_path = out_dir / "transcript.txt"
    txt_path.write_text(transcript_text, encoding="utf-8")

    chapters = [] if video_info.get("is_short") or video_info.get("duration", 0) < 60 else _build_chapters(segments, video_info["duration"])
    script_warning = None
    if detected_language == "hi" and _has_perso_arabic(transcript_text) and not _has_devanagari(transcript_text):
        script_warning = "Whisper output Perso-Arabic script for Hindi audio; inspect keyframes or provide script.txt / SRT for clean Devanagari SEO."

    result: Dict[str, Any] = {
        "success": True,
        "cache_signature": sig,
        "from_cache": False,
        "analysis_dir": str(out_dir),
        "analysis_json_path": str(analysis_json),
        "video": video_info,
        "keyframes": keyframes,
        "transcript": {
            "engine": whisper_engine,
            "language": detected_language,
            "text": transcript_text,
            "word_count": len(transcript_text.split()) if transcript_text else 0,
            "segment_count": len(segments),
            "segments": segments,
            "chapters": chapters,
            "txt_path": str(txt_path),
            "srt_path": srt_path,
            "vtt_path": vtt_path,
            "script_warning": script_warning,
            "error": transcript_error,
        },
    }

    analysis_json.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="Analyze video, extract keyframes, and generate Whisper transcript + SRT")
    parser.add_argument("video_path", help="Path to local video file")
    parser.add_argument("--out-dir", default=None, help="Output directory (defaults to ~/yt-analysis/<stem>_<hash>)")
    parser.add_argument("--model", default="base", help="Whisper model size (tiny, base, small, medium)")
    parser.add_argument("--language", default=None, help="Optional language code (e.g. en, hi)")
    parser.add_argument("--no-whisper", action="store_true", help="Skip Whisper transcription (metadata + keyframes only)")
    parser.add_argument("--no-cache", action="store_true", help="Force fresh analysis even if cached")
    parser.add_argument("--json", action="store_true", help="Print JSON output")
    args = parser.parse_args()

    try:
        res = analyze_video(
            video_path=_resolve_path(args.video_path),
            out_dir=_resolve_path(args.out_dir) if args.out_dir else None,
            model_name=args.model,
            language=args.language,
            use_whisper=not args.no_whisper,
            use_cache=not args.no_cache,
        )
    except Exception as exc:
        err = {"success": False, "error": str(exc)}
        print(json.dumps(err, indent=2))
        return 1

    if args.json:
        print(json.dumps(res, indent=2, ensure_ascii=False))
    else:
        v = res["video"]
        t = res["transcript"]
        print(f"Video: {v['filename']} ({v['duration_formatted']}, {v['aspect_ratio']}, {v['youtube_format']})")
        print(f"Keyframes: {len(res['keyframes'])} saved in {res['analysis_dir']}")
        print(f"Transcript ({t['engine']}, lang={t['language']}): {t['word_count']} words, {t['segment_count']} segments")
        if t["srt_path"]:
            print(f"SRT Subtitles: {t['srt_path']}")
        if t["chapters"]:
            print("Auto Chapters:")
            for ch in t["chapters"]:
                print(f"  {ch['time']} {ch['title']}")
        print(f"Analysis JSON: {res['analysis_json_path']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
