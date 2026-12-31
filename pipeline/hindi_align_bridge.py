#!/usr/bin/env python3
"""Hindi/Multilingual Exact Word-Alignment Bridge (`pipeline/hindi_align_bridge.py`).

Unifies commercially cleared word-level forced alignment for Devanagari Hindi & Hinglish:
  1. Primary (Colab T4 / Cloud): `ctc-forced-aligner` (BSD-2) backed by Apache-2.0 canonical
     `SajayR/omniasr-ctc-300m-forced-aligner` (alias `Cis-Labs/omniasr-ctc-300m-forced-aligner`).
     CRITICAL Devanagari rules:
       - NEVER pass `--romanize` on Devanagari with omniasr (causes 100s ms to multi-second drift!).
       - ALWAYS pass `--star_frequency edges` (segment mode lands ~55ms late).
       - Chunk long-form audio into 10-min windows (10,288-char vocab uses ~2 MB/s RAM).
  2. Secondary (Already installed on Termux!): `faster-whisper` (`int8` word_timestamps=True).
  3. Auxiliary (Optional CPU 2D mouth poses): `DanielSWolf/rhubarb-lip-sync` (MIT).

Never fakes availability — `--probe` reports exact installed state on the current machine.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import re
import shutil
import subprocess
import unicodedata
from pathlib import Path
from typing import Any

from v9_common import atomic_write_json

_DEVA_COMBINING_RE = re.compile(r"^[\u0900-\u0903\u093A-\u094F\u0951-\u0957\u0962-\u0963]+$")
_ALIGN_TAG_RE = re.compile(r"\[(?:CLAIM|ACT|CHEKHOV_|BGM_DROP_MS)[^\]]*\]|<(?:short pause|long pause|breath|sigh)>", re.I)


def _sanitize_align_text(text: str) -> str:
    """Strip editorial/vocal tags & NFC-normalize Devanagari nukta/matra before forced alignment."""
    cleaned = _ALIGN_TAG_RE.sub(" ", text)
    return re.sub(r"\s{2,}", " ", unicodedata.normalize("NFC", cleaned)).strip()


def sanitize_word_timestamps(words: list[dict[str, Any]], audio_dur: float | None = None) -> list[dict[str, Any]]:
    """Merge stray Devanagari combining marks & enforce strict monotonic non-overlapping spans."""
    out: list[dict[str, Any]] = []
    max_t = float(audio_dur) if (audio_dur is not None and audio_dur > 0) else 1e9
    prev_end = 0.0
    # Preserve transcript word order so stray Devanagari combining marks attach to their true preceding word!
    for item in words:
        tok = unicodedata.normalize("NFC", str(item.get("word") or item.get("text") or "").strip())
        if not tok:
            continue
        if _DEVA_COMBINING_RE.match(tok) and out:
            out[-1]["word"] = unicodedata.normalize("NFC", out[-1]["word"] + tok)
            out[-1]["end"] = round(min(max_t, max(float(out[-1]["end"]), float(item.get("end", 0.0)))), 3)
            prev_end = float(out[-1]["end"])
            continue
        if _DEVA_COMBINING_RE.match(tok):
            continue
        start = max(prev_end, max(0.0, float(item.get("start", 0.0))))
        if audio_dur is not None and start >= max_t:
            start = max(0.0, max_t - 0.04)
        end = max(start + 0.04, float(item.get("end", start + 0.04)))
        if audio_dur is not None:
            end = min(max_t, max(start + 0.001, end))
        out.append({"word": tok, "start": round(start, 3), "end": round(end, 3)})
        prev_end = round(end, 3)
    return out

DEFAULT_OMNIASR_MODEL = "SajayR/omniasr-ctc-300m-forced-aligner"
MAX_CHUNK_SEC = 600.0  # 10-min chunks limit emission matrix memory (~1.2 GB worst case)


def build_ctc_command(
    ctc_bin: str,
    audio_path: Path,
    transcript_txt: Path,
    lang: str = "hin",
    alignment_model: str = DEFAULT_OMNIASR_MODEL,
) -> list[str]:
    """Construct verified Apache-2.0 native-Devanagari ctc-forced-aligner CLI command."""
    cmd = [
        ctc_bin,
        "--audio_path", str(audio_path),
        "--text_path", str(transcript_txt),
        "--language", lang,
        "--alignment_model", alignment_model,
        "--star_frequency", "edges",
        "--split_size", "word",
    ]
    # Native Devanagari directly — NEVER pass --romanize with omniasr-ctc-300m!
    return cmd


def _probe_audio_duration(audio_path: Path) -> float:
    try:
        out = subprocess.check_output(
            [
                "ffprobe", "-v", "error", "-select_streams", "a:0",
                "-show_entries", "stream=duration", "-of", "default=nw=1:nk=1",
                str(audio_path),
            ],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
        return float(out) if out and out != "N/A" else 0.0
    except Exception:
        return 0.0


def _to_16k_mono_wav(audio_path: Path, dst_wav: Path) -> Path:
    """Normalize input audio to 16 kHz mono PCM WAV required by ctc-forced-aligner / omniasr."""
    dst_wav.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error", "-i", str(audio_path),
            "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(dst_wav),
        ],
        check=True,
    )
    return dst_wav


def parse_ctc_word_segments(data: dict[str, Any], offset_sec: float = 0.0) -> list[dict[str, Any]]:
    """Parse BOTH nested `seg['words']` AND flat `segments: [{start,end,text}]` emitted by `--split_size word`."""
    segs = data.get("segments") or []
    words: list[dict[str, Any]] = []
    for seg in segs:
        nested = seg.get("words") or []
        if nested:
            for w in nested:
                txt = str(w.get("text", "")).strip()
                if txt:
                    words.append({
                        "word": txt,
                        "start": round(float(w.get("start", 0.0)) + offset_sec, 3),
                        "end": round(float(w.get("end", 0.0)) + offset_sec, 3),
                    })
        else:
            txt = str(seg.get("text", "")).strip()
            if txt:
                words.append({
                    "word": txt,
                    "start": round(float(seg.get("start", 0.0)) + offset_sec, 3),
                    "end": round(float(seg.get("end", 0.0)) + offset_sec, 3),
                })
    return words


def plan_audio_chunks(duration_sec: float, max_chunk_sec: float = MAX_CHUNK_SEC) -> list[tuple[float, float]]:
    """Split long-form audio into contiguous <=10-min windows to cap RAM during forced alignment."""
    dur = max(0.0, float(duration_sec))
    if dur <= max_chunk_sec:
        return [(0.0, dur)]
    windows: list[tuple[float, float]] = []
    t = 0.0
    while t < dur:
        end = min(dur, t + max_chunk_sec)
        windows.append((round(t, 3), round(end, 3)))
        t = end
    return windows


def probe_aligners() -> dict[str, Any]:
    has_ctc = bool(shutil.which("ctc-forced-aligner")) or (importlib.util.find_spec("ctc_forced_aligner") is not None)
    return {
        "ctc_forced_aligner_cli": bool(shutil.which("ctc-forced-aligner")),
        "ctc_forced_aligner_py": importlib.util.find_spec("ctc_forced_aligner") is not None,
        "default_alignment_model": DEFAULT_OMNIASR_MODEL,
        "alignment_model_license": "apache-2.0",
        "romanize_enabled": False,
        "star_frequency": "edges",
        "faster_whisper_py": importlib.util.find_spec("faster_whisper") is not None,
        "rhubarb_lip_sync_cli": bool(shutil.which("rhubarb")),
        "onnxruntime_py": importlib.util.find_spec("onnxruntime") is not None,
        "recommendedHindiBackend": (
            "ctc_forced_aligner_omniasr_hin"
            if has_ctc
            else ("faster_whisper_int8" if importlib.util.find_spec("faster_whisper") is not None else "none_available")
        ),
    }


def align_audio_words(
    audio_path: Path,
    *,
    transcript_txt: Path | None = None,
    lang: str = "hin",
    out_json: Path | None = None,
    whisper_model: str = "small",
    alignment_model: str = DEFAULT_OMNIASR_MODEL,
    chunks_manifest: Path | None = None,
) -> dict[str, Any]:
    """Extract word-level timestamps using Apache-2.0 `omniasr-ctc-300m` or `faster-whisper`."""
    import tempfile

    ctc_bin = shutil.which("ctc-forced-aligner")
    if ctc_bin and transcript_txt and transcript_txt.is_file():
        tmp_dir = out_json.parent if out_json else audio_path.parent
        dur_sec = _probe_audio_duration(audio_path)
        all_words: list[dict[str, Any]] = []
        chunk_count = 0

        with tempfile.TemporaryDirectory(prefix="omniasr_") as td:
            tdp = Path(td)
            manifest_chunks: list[dict[str, Any]] = []
            if chunks_manifest and chunks_manifest.is_file():
                try:
                    manifest_chunks = list(json.loads(chunks_manifest.read_text(encoding="utf-8")).get("chunks") or [])
                except Exception:
                    manifest_chunks = []

            if manifest_chunks and all((audio_path.parent / str(c.get("wav", ""))).is_file() for c in manifest_chunks):
                full_words_list = transcript_txt.read_text(encoding="utf-8").split()
                total_w = max(1, len(full_words_list))
                total_d = max(0.1, sum(float(c.get("durationSec", 0.0)) for c in manifest_chunks))
                t_off = 0.0
                w_cursor = 0
                for idx, ch in enumerate(manifest_chunks):
                    c_dur = float(ch.get("durationSec", 0.0))
                    c_wav = _to_16k_mono_wav(audio_path.parent / str(ch["wav"]), tdp / f"ch_{idx:02d}_16k.wav")
                    w_end = total_w if idx == len(manifest_chunks) - 1 else min(total_w, w_cursor + max(1, round(total_w * c_dur / total_d)))
                    c_txt = tdp / f"ch_{idx:02d}.txt"
                    c_txt.write_text(" ".join(full_words_list[w_cursor:w_end]), encoding="utf-8")
                    subprocess.run(build_ctc_command(ctc_bin, c_wav, c_txt, lang=lang, alignment_model=alignment_model), check=True)
                    raw_out = c_wav.with_suffix(".json")
                    if raw_out.is_file():
                        all_words.extend(parse_ctc_word_segments(json.loads(raw_out.read_text(encoding="utf-8")), offset_sec=t_off))
                    t_off += c_dur + (0.5 if idx < len(manifest_chunks) - 1 else 0.0)
                    w_cursor = w_end
                    chunk_count += 1
            else:
                windows = plan_audio_chunks(dur_sec if dur_sec > 0.0 else 0.0, MAX_CHUNK_SEC)
                raw_text = transcript_txt.read_text(encoding="utf-8").strip()
                text_words = raw_text.split()
                if len(windows) <= 1:
                    wav_16k = _to_16k_mono_wav(audio_path, tdp / "audio_16k.wav")
                    subprocess.run(build_ctc_command(ctc_bin, wav_16k, transcript_txt, lang=lang, alignment_model=alignment_model), check=True)
                    raw_out = wav_16k.with_suffix(".json")
                    if raw_out.is_file():
                        all_words = parse_ctc_word_segments(json.loads(raw_out.read_text(encoding="utf-8")), offset_sec=0.0)
                    chunk_count = 1
                else:
                    total_d = max(0.1, dur_sec)
                    w_cursor = 0
                    for idx, (t0, t1) in enumerate(windows):
                        w_dur = max(0.1, t1 - t0)
                        c_wav = tdp / f"win_{idx:02d}_16k.wav"
                        subprocess.run(
                            [
                                "ffmpeg", "-y", "-v", "error",
                                "-ss", f"{t0:.3f}", "-t", f"{w_dur:.3f}",
                                "-i", str(audio_path), "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(c_wav),
                            ],
                            check=True,
                        )
                        w_end = len(text_words) if idx == len(windows) - 1 else min(len(text_words), w_cursor + max(1, round(len(text_words) * w_dur / total_d)))
                        c_txt = tdp / f"win_{idx:02d}.txt"
                        c_txt.write_text(" ".join(text_words[w_cursor:w_end]), encoding="utf-8")
                        subprocess.run(build_ctc_command(ctc_bin, c_wav, c_txt, lang=lang, alignment_model=alignment_model), check=True)
                        raw_out = c_wav.with_suffix(".json")
                        if raw_out.is_file():
                            all_words.extend(parse_ctc_word_segments(json.loads(raw_out.read_text(encoding="utf-8")), offset_sec=t0))
                        w_cursor = w_end
                        chunk_count += 1

        rep: dict[str, Any] = {
            "engine": "ctc_forced_aligner_omniasr",
            "alignmentModel": alignment_model,
            "license": "apache-2.0",
            "romanized": False,
            "exactTimestamps": True,
            "starFrequency": "edges",
            "splitSize": "word",
            "chunksAligned": chunk_count,
            "lang": lang,
            "words": sanitize_word_timestamps(all_words, audio_dur=dur_sec if dur_sec > 0 else None),
            "outHint": str(tmp_dir),
        }
        if out_json is not None:
            atomic_write_json(out_json, rep)
        return rep

    if importlib.util.find_spec("faster_whisper") is None:
        raise RuntimeError("Neither ctc-forced-aligner nor faster_whisper is installed on this host.")

    from faster_whisper import WhisperModel  # type: ignore

    model = WhisperModel(whisper_model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        str(audio_path),
        language="hi" if lang.startswith("hi") else lang[:2],
        word_timestamps=True,
    )
    words_out: list[dict[str, Any]] = []
    segs_out: list[dict[str, Any]] = []
    for seg in segments:
        segs_out.append({"start": round(seg.start, 3), "end": round(seg.end, 3), "text": seg.text.strip()})
        for w in (seg.words or []):
            words_out.append({"word": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3)})
    rep = {
        "engine": f"faster_whisper_{whisper_model}_int8",
        "lang": info.language,
        "durationSec": round(float(info.duration), 3),
        "segments": segs_out,
        "words": words_out,
    }
    if out_json is not None:
        atomic_write_json(out_json, rep)
    return rep


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Hindi/Hinglish word forced-alignment bridge (Apache-2.0 omniasr).")
    ap.add_argument("audio", nargs="?", type=Path)
    ap.add_argument("--probe", action="store_true")
    ap.add_argument("--transcript", type=Path, default=None)
    ap.add_argument("--lang", default="hin")
    ap.add_argument("--alignment-model", default=DEFAULT_OMNIASR_MODEL)
    ap.add_argument("--model", default="small")
    ap.add_argument("--out", type=Path, default=None)
    ns = ap.parse_args(argv)
    if ns.probe or ns.audio is None:
        print(json.dumps(probe_aligners(), indent=2))
        return 0
    rep = align_audio_words(
        ns.audio,
        transcript_txt=ns.transcript,
        lang=ns.lang,
        out_json=ns.out,
        whisper_model=ns.model,
        alignment_model=ns.alignment_model,
    )
    print(json.dumps({"ok": True, "engine": rep["engine"], "words": len(rep["words"])}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
