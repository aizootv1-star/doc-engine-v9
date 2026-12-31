#!/usr/bin/env python3
"""Quota-guarded Gemini 3.8 Flash TTS (`Enceladus`) + Faster-Whisper word-timestamp aligner."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request
import wave
from pathlib import Path
from typing import Any

from quota_guard import QuotaGuard
from v9_common import PROJECT_ROOT, atomic_write_json, load_json, load_models_config
from v9_dag import V9DagRunner

VOICE_STYLE_PROMPT = (
    "Speak as an adult Indian male documentary narrator reading Hindi written in Devanagari. "
    "Use a neutral urban Indian accent— Hindi.Keep pitch low and grounded in the chest, with close-mic intimacy and zero shouting.\n"
    "Pace is deliberate and unhurried, slightly slower on dates, percentages, and contradictions."
    "End declarative sentences with a clean downward drop; never lift the final word like a promo, reel, or news bulletin."
    "Ask questions flat and dry, as if noting a discrepancy in a file, not acting surprised."
    "Take a short breath at commas, a clear beat at full stops and em-dashes, and a longer pause between paragraphs.\n"
    "Say spaced letter groups smoothly as acronyms without chopping syllables.\n"
    "Keep volume steady so quiet lines stay clear without pushing into whisper-acting.\n"
    "Hold the exact same speaker, room feel, and restraint from the first word to the last."
)


_LAST_GOOD_KEY_IDX = 0


def _load_gemini_keys() -> list[str]:
    keys: list[str] = []
    env_single = os.environ.get("GEMINI_API_KEY", "").strip()
    env_multi = os.environ.get("GEMINI_API_KEYS", "").strip()
    for raw in ([env_single] if env_single else []) + ([v.strip() for v in env_multi.split(",")] if env_multi else []):
        if raw and raw not in keys:
            keys.append(raw)
    env_file = PROJECT_ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            if line.startswith("GEMINI_API_KEY="):
                val = line.split("=", 1)[1].strip().strip('"').strip("'")
                if val and val not in keys:
                    keys.append(val)
            if line.startswith("GEMINI_API_KEYS="):
                for v in line.split("=", 1)[1].split(","):
                    clean = v.strip().strip('"').strip("'")
                    if clean and clean not in keys:
                        keys.append(clean)
    if not keys:
        raise RuntimeError("GEMINI_API_KEY / GEMINI_API_KEYS not found in environment or .env")
    return keys


def _load_gemini_key() -> str:
    return _load_gemini_keys()[0]


def _load_gemini_voice(default_voice: str = "Enceladus") -> str:
    v = os.environ.get("GEMINI_TTS_VOICE", "").strip()
    if v:
        return v
    env_file = PROJECT_ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            if line.startswith("GEMINI_TTS_VOICE="):
                val = line.split("=", 1)[1].strip().strip('"').strip("'")
                if val:
                    return val
    return default_voice


def call_gemini_tts(
    text: str,
    out_wav: Path,
    model_id: str = "gemini-3.8-flash-tts",
    voice_name: str | None = None,
) -> dict[str, Any]:
    """Call Gemini 3.8 TTS `/v1beta/interactions` API (`speech_metadata.style`) with multi-key failover."""
    global _LAST_GOOD_KEY_IDX
    keys = _load_gemini_keys()
    resolved_voice = voice_name or _load_gemini_voice("Enceladus")
    guard = QuotaGuard()
    guard.check_and_consume("gemini_tts_calls", 1, dry_run=True)

    url = "https://generativelanguage.googleapis.com/v1beta/interactions"
    payload = {
        "model": model_id,
        "input": [
            {
                "type": "user_input",
                "content": [
                    {
                        "type": "text",
                        "text": text,
                        "annotations": [
                            {
                                "type": "speech_metadata",
                                "style": VOICE_STYLE_PROMPT,
                            }
                        ],
                    }
                ],
            }
        ],
        "response_format": {
            "type": "audio",
            "mime_type": "audio/wav",
            "sample_rate": 24000,
        },
        "generation_config": {
            "speech_config": [{"voice": resolved_voice}],
        },
    }
    raw_data = json.dumps(payload).encode("utf-8")
    body: dict[str, Any] | None = None
    last_err: Exception | None = None
    n_keys = len(keys)
    start_idx = _LAST_GOOD_KEY_IDX % n_keys
    used_slot = start_idx
    for offset in range(n_keys):
        idx = (start_idx + offset) % n_keys
        api_key = keys[idx]
        req = urllib.request.Request(
            url,
            data=raw_data,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                body = json.loads(resp.read().decode("utf-8"))
            _LAST_GOOD_KEY_IDX = idx
            used_slot = idx
            if offset > 0:
                print(f"[Gemini TTS] rotated cleanly -> key slot #{idx + 1}/{n_keys}", file=sys.stderr)
            break
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            dl = detail.lower()
            last_err = RuntimeError(f"Gemini TTS HTTP {exc.code} (slot #{idx + 1}/{n_keys}): {detail[:400]}")
            retryable = (
                exc.code in {429, 500, 502, 503, 504}
                or (exc.code == 403 and any(k in dl for k in ("quota", "rate", "resource_exhausted")))
            )
            if retryable and offset + 1 < n_keys:
                print(f"[Gemini TTS] slot #{idx + 1}/{n_keys} HTTP {exc.code} -> rotating to next key", file=sys.stderr)
                continue
            raise last_err from exc
    assert body is not None
    guard.check_and_consume("gemini_tts_calls", 1)

    b64_audio = ""
    if isinstance(body.get("steps"), list):
        for step in reversed(body["steps"]):
            if isinstance(step, dict) and step.get("type") == "model_output":
                for c_item in step.get("content") or []:
                    if isinstance(c_item, dict) and c_item.get("type") == "audio" and c_item.get("data"):
                        b64_audio = c_item["data"]
                        break
            if b64_audio:
                break
    if not b64_audio and isinstance(body.get("output_audio"), dict):
        b64_audio = body["output_audio"].get("data", "")
    if not b64_audio and isinstance(body.get("outputs"), list):
        for item in body["outputs"]:
            if isinstance(item, dict) and item.get("type") == "audio" and item.get("data"):
                b64_audio = item["data"]
                break
    if not b64_audio:
        raise RuntimeError(f"Gemini TTS response missing steps[].content[].data: {json.dumps(body)[:400]}")

    wav_bytes = base64.b64decode(b64_audio)
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    if wav_bytes[:4] == b"RIFF":
        out_wav.write_bytes(wav_bytes)
    else:
        with wave.open(str(out_wav), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(24000)
            wf.writeframes(wav_bytes)

    with wave.open(str(out_wav), "rb") as wf:
        dur = wf.getnframes() / float(wf.getframerate())
    return {"wavPath": str(out_wav), "model": model_id, "voice": resolved_voice, "keySlot": f"{used_slot + 1}/{n_keys}", "durationSec": round(dur, 3)}


def extract_word_timestamps(wav_path: Path, out_json: Path, model_size: str = "small") -> dict[str, Any]:
    """Run local faster-whisper word alignment via 16kHz float32 NumPy array (bypasses PyAV quirks)."""
    import subprocess
    import numpy as np
    from faster_whisper import WhisperModel  # type: ignore

    # Decode directly to 16kHz mono float32 PCM via ffmpeg so PyAV `metadata_errors` never fails
    raw_16k = subprocess.check_output(
        ["ffmpeg", "-v", "error", "-i", str(wav_path), "-ar", "16000", "-ac", "1", "-f", "f32le", "-"]
    )
    audio_f32 = np.frombuffer(raw_16k, dtype=np.float32)

    try:
        import ctranslate2  # type: ignore

        has_cuda = ctranslate2.get_cuda_device_count() > 0
    except Exception:
        has_cuda = False

    if has_cuda:
        try:
            model = WhisperModel(model_size, device="cuda", compute_type="float16")
            segments, info = model.transcribe(audio_f32, word_timestamps=True, beam_size=3)
            seg_list = list(segments)
        except Exception as exc:
            print(f"WARN: CUDA Whisper failed ({exc}); falling back cleanly to CPU int8")
            has_cuda = False

    if not has_cuda:
        try:
            model = WhisperModel(model_size, device="cpu", compute_type="int8")
        except ValueError:
            model = WhisperModel(model_size, device="cpu", compute_type="float32")
        segments, info = model.transcribe(audio_f32, word_timestamps=True, beam_size=3)
        seg_list = list(segments)

    words: list[dict[str, Any]] = []
    segs_out: list[dict[str, Any]] = []
    for seg in seg_list:
        segs_out.append({"start": round(seg.start, 3), "end": round(seg.end, 3), "text": seg.text.strip()})
        for w in seg.words or []:
            words.append(
                {
                    "word": w.word.strip(),
                    "start": round(float(w.start), 3),
                    "end": round(float(w.end), 3),
                }
            )
    payload = {
        "language": getattr(info, "language", "en"),
        "durationSec": round(float(getattr(info, "duration", 0.0)), 3),
        "segments": segs_out,
        "words": words,
    }
    atomic_write_json(out_json, payload)
    return payload


def fast_duration_align(wav_path: Path, episode: dict[str, Any], out_json: Path) -> dict[str, Any]:
    """Word-count-weighted zero-CPU alignment fallback on Android phone (never cuts long spoken beats!)."""
    import re

    with wave.open(str(wav_path), "rb") as wf:
        audio_dur = wf.getnframes() / float(wf.getframerate())
    beats = episode.get("beats", [])
    clean_toks = [
        [t for t in re.sub(r"\[CLAIM:[A-Za-z0-9_-]+\]", "", str(b.get("displayText") or b.get("narration") or "")).strip().split() if t]
        for b in beats
    ]
    # Weight primarily by actual spoken word count (+ small visual pause floor) so long beats match narration naturally
    weights = [max(2.0, float(len(toks)) * 0.42 + 0.65) for toks in clean_toks]
    total_w = max(0.1, sum(weights))
    cursor = 0.0
    words: list[dict[str, Any]] = []
    segs: list[dict[str, Any]] = []
    for idx, b in enumerate(beats):
        dur = max(1.5, audio_dur - cursor) if idx == len(beats) - 1 else max(1.2, audio_dur * (weights[idx] / total_w))
        toks = clean_toks[idx]
        txt = " ".join(toks)
        segs.append({"start": round(cursor, 3), "end": round(cursor + dur, 3), "text": txt})
        if toks:
            step = dur / len(toks)
            for wi, tok in enumerate(toks):
                words.append({"word": tok, "start": round(cursor + wi * step, 3), "end": round(cursor + (wi + 1) * step, 3)})
        cursor += dur
    payload = {"language": "hi", "durationSec": round(audio_dur, 3), "segments": segs, "words": words, "mode": "fast_phone_align_weighted"}
    atomic_write_json(out_json, payload)
    return payload


def align_episode_beats_to_audio(episode_json: Path, timestamps_json: Path, min_total_sec: float | None = None) -> dict[str, Any]:
    """Adjust beat durationSec tightly to exact real spoken audio (`1`-frame lock, zero premature 5.4s chop!)."""
    ep = load_json(episode_json)
    ts = load_json(timestamps_json)
    audio_dur = float(ts.get("durationSec", 0.0))
    if min_total_sec and audio_dur < min_total_sec:
        audio_dur = min_total_sec
    if audio_dur <= 1.0:
        return ep

    beats = ep.get("beats", [])
    segs = ts.get("segments", [])
    raw_durs: list[float] = []
    if len(segs) == len(beats) and len(beats) > 0:
        # Prefer exact measured segment lengths from Whisper or word-count-weighted aligner!
        raw_durs = [round(max(1.2, float(s.get("end", 0.0)) - float(s.get("start", 0.0))), 3) for s in segs]
    else:
        old_total = max(0.1, sum(float(b.get("durationSec", 1.0)) for b in beats))
        scale = audio_dur / old_total
        raw_durs = [round(max(1.2, float(b.get("durationSec", 3.5)) * scale), 3) for b in beats]

    # Soft pacing cap protects spoken narration: only clamp extreme dead pauses (> 9.5s on non-anchor beats)
    is_anchor = [
        (b.get("hostMode") in {"DESK_HERO", "SPLIT_EVIDENCE"} or b.get("visualModule") in {"DetectiveDeskHost", "SubSecondMontage"})
        for b in beats
    ]
    excess = 0.0
    for idx, anchor in enumerate(is_anchor):
        spoken_words = len(str(beats[idx].get("narration") or "").split())
        soft_cap = 12.0 if anchor else max(5.45, min(9.5, spoken_words * 0.48 + 0.8))
        if raw_durs[idx] > soft_cap:
            excess += raw_durs[idx] - soft_cap
            raw_durs[idx] = round(soft_cap, 3)
    if excess > 0.0:
        absorbers = [i for i, a in enumerate(is_anchor) if a] or list(range(len(raw_durs)))
        share = excess / max(1, len(absorbers))
        for i in absorbers:
            raw_durs[i] = round(raw_durs[i] + share, 3)
    if len(raw_durs) > 0:
        diff = round(audio_dur - sum(raw_durs), 3)
        raw_durs[-1] = round(max(1.5, raw_durs[-1] + diff), 3)

    running = 0.0
    words = ts.get("words", [])
    for idx, b in enumerate(beats):
        dur = raw_durs[idx]
        b_start = round(running, 3)
        b_end = round(running + dur, 3)
        b["durationSec"] = dur
        b["wordTimings"] = [
            {
                "word": w["word"],
                "startSec": round(max(0.0, w["start"] - b_start), 3),
                "endSec": round(max(0.0, w["end"] - b_start), 3),
            }
            for w in words
            if w["end"] >= b_start and w["start"] <= b_end
        ]
        running = b_end
    atomic_write_json(episode_json, ep)
    return ep


def _normalize_preserve_vocal_tags(text: str) -> str:
    """Run Stage #01 TTS normalization while preserving Gemini 3.8 native vocal tags (`<short pause>`, `<breath>`, `<sigh>`)."""
    import re

    tags: list[str] = []

    def _stash(m: re.Match[str]) -> str:
        tags.append(m.group(0))
        return f"ZXQVOCALTAG{len(tags) - 1}ZXQ"

    stashed = re.sub(r"<(?:short pause|breath|sigh|long pause)>", _stash, text, flags=re.I)
    try:
        from script_audit_v9 import normalize_tts_spoken_text  # type: ignore

        norm = normalize_tts_spoken_text(stashed, lang="hinglish")
    except Exception:
        norm = re.sub(r"\[CLAIM:[A-Za-z0-9_-]+\]", "", stashed).strip()
    for i, tag in enumerate(tags):
        norm = norm.replace(f"ZXQVOCALTAG{i}ZXQ", tag)
    return re.sub(r"\s{2,}", " ", norm).strip()


def compute_style_hash(model_id: str = "gemini-3.8-flash-tts", voice_id: str = "Enceladus") -> str:
    """Deterministic style+model+voice fingerprint so prompt edits invalidate cached TTS audio."""
    return hashlib.sha256(f"{model_id}|{voice_id}|{VOICE_STYLE_PROMPT}".encode("utf-8")).hexdigest()[:12]


def plan_tts_chunks(beats: list[dict[str, Any]], max_words_per_chunk: int = 360, *, normalize: bool = True) -> list[dict[str, Any]]:
    """Group beats cleanly on chapterReset / natural boundaries for reliable 15-20 min chunked TTS."""
    import re

    chunks: list[dict[str, Any]] = []
    cur_indices: list[int] = []
    cur_lines: list[str] = []
    cur_words = 0

    for idx, b in enumerate(beats):
        raw_txt = str(b.get("ttsSpokenText") or b.get("ttsPhoneticText") or b.get("narration") or "").strip()
        if not raw_txt:
            continue
        clean = _normalize_preserve_vocal_tags(raw_txt) if normalize else re.sub(r"\[CLAIM:[A-Za-z0-9_-]+\]", "", raw_txt).strip()
        if not clean:
            continue
        w_cnt = len(clean.split())
        if cur_lines and (cur_words + w_cnt > max_words_per_chunk or (bool(b.get("chapterReset")) and cur_words >= 180)):
            chunks.append({"beatIndices": cur_indices, "text": " ".join(cur_lines), "words": cur_words})
            cur_indices = []
            cur_lines = []
            cur_words = 0
        cur_indices.append(idx)
        cur_lines.append(clean)
        cur_words += w_cnt

    if cur_lines:
        chunks.append({"beatIndices": cur_indices, "text": " ".join(cur_lines), "words": cur_words})
    return chunks


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Synthesize Gemini 3.8 Flash TTS + align word timestamps.")
    parser.add_argument("--episode", required=True, type=Path)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--align-only", action="store_true", help="Skip TTS if audio/vo_raw.wav already exists.")
    parser.add_argument("--whisper-model", default=None, help="Override faster-whisper model size (e.g. tiny, small).")
    parser.add_argument("--fast-align", action="store_true", help="Zero-CPU instant proportional alignment (default on Android phone).")
    parser.add_argument("--whisper", action="store_true", help="Force Whisper neural alignment even on Android phone.")
    parser.add_argument(
        "--aligner",
        choices=("auto", "omniasr", "whisper", "fast"),
        default="auto",
        help="Word-alignment backend: auto (Termux=fast, Cloud=omniasr->whisper->fast), omniasr, whisper, or fast.",
    )
    parser.add_argument("--raw-tts", action="store_true", help="Skip Stage #01 normalize_tts_spoken_text preprocessing.")
    parser.add_argument("--max-words-per-chunk", type=int, default=360, help="Chapter-chunk size for 15-20 min episodes.")
    parser.add_argument("-q", "--compact", action="store_true", help="Low-token compact summary output.")
    args = parser.parse_args(argv)

    ep_dir = args.episode.parent
    ep = load_json(args.episode)
    cfg = load_models_config()
    model_id = cfg["tts"]["production"]
    voice_id = _load_gemini_voice(cfg["tts"]["voice_id"])
    style_hash = compute_style_hash(model_id=model_id, voice_id=voice_id)
    whisper_model = args.whisper_model or cfg["whisper"]["model"].replace("faster-whisper-", "")

    raw_wav = ep_dir / "audio" / "vo_raw.wav"
    ts_json = ep_dir / "audio" / "word_timestamps.json"
    chunks = plan_tts_chunks(ep.get("beats", []), max_words_per_chunk=max(120, args.max_words_per_chunk), normalize=not args.raw_tts)
    full_script = " ".join(c["text"] for c in chunks)

    dag = V9DagRunner(ep_dir)
    if not args.align_only:
        def _synth_and_trim() -> dict[str, Any]:
            import subprocess
            audio_dir = ep_dir / "audio"
            audio_dir.mkdir(parents=True, exist_ok=True)
            # Preserves intentional documentary pauses while trimming dead trailing silence
            trim_af = "silenceremove=stop_periods=-1:stop_duration=0.32:stop_threshold=-42dB:stop_silence=0.20"

            if len(chunks) <= 1:
                raw_tmp = audio_dir / "vo_raw_untrimmed.wav"
                res = call_gemini_tts(full_script, raw_tmp, model_id=model_id, voice_name=voice_id)
                subprocess.run(
                    ["ffmpeg", "-y", "-v", "error", "-i", str(raw_tmp), "-af", trim_af, "-c:a", "pcm_s16le", "-ar", "24000", str(raw_wav)],
                    check=True,
                )
                if raw_tmp.exists():
                    raw_tmp.unlink()
                return res

            # Multi-chunk 15-20 min synthesis (resumable per chunk, zero lost quota on interruption)
            chunk_files: list[Path] = []
            chunk_meta: list[dict[str, Any]] = []
            pad_wav = audio_dir / "_pause_500ms.wav"
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", "0.50", "-c:a", "pcm_s16le", str(pad_wav)],
                check=True,
            )
            chunk_hashes_path = audio_dir / ".chunk_hashes.json"
            chunk_hashes: dict[str, str] = (
                load_json(chunk_hashes_path) if chunk_hashes_path.is_file() else {}
            )
            for idx, ch in enumerate(chunks):
                ch_raw = audio_dir / f"vo_chunk_{idx:02d}_raw.wav"
                ch_clean = audio_dir / f"vo_chunk_{idx:02d}.wav"
                ch_hash = hashlib.sha256(f"{model_id}|{voice_id}|{style_hash}|{ch['text']}".encode("utf-8")).hexdigest()[:12]
                if args.force or not ch_clean.exists() or chunk_hashes.get(ch_clean.name) != ch_hash:
                    call_gemini_tts(ch["text"], ch_raw, model_id=model_id, voice_name=voice_id)
                    subprocess.run(
                        ["ffmpeg", "-y", "-v", "error", "-i", str(ch_raw), "-af", f"{trim_af},afade=t=in:d=0.012", "-c:a", "pcm_s16le", "-ar", "24000", str(ch_clean)],
                        check=True,
                    )
                    if ch_raw.exists():
                        ch_raw.unlink()
                    chunk_hashes[ch_clean.name] = ch_hash
                    atomic_write_json(chunk_hashes_path, chunk_hashes)
                with wave.open(str(ch_clean), "rb") as wf:
                    ch_dur = wf.getnframes() / float(wf.getframerate())
                chunk_meta.append({"chunk": idx, "beats": ch["beatIndices"], "durationSec": round(ch_dur, 3), "wav": ch_clean.name})
                chunk_files.append(ch_clean)
                if idx < len(chunks) - 1:
                    chunk_files.append(pad_wav)

            concat_txt = audio_dir / "_vo_concat.txt"
            concat_txt.write_text("".join(f"file '{p.resolve()}'\n" for p in chunk_files), encoding="utf-8")
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c:a", "pcm_s16le", "-ar", "24000", str(raw_wav)],
                check=True,
            )
            concat_txt.unlink(missing_ok=True)
            pad_wav.unlink(missing_ok=True)
            atomic_write_json(audio_dir / "tts_chunks.json", {"chunks": chunk_meta})
            with wave.open(str(raw_wav), "rb") as wf:
                tot_dur = wf.getnframes() / float(wf.getframerate())
            return {"wavPath": str(raw_wav), "model": model_id, "voice": voice_id, "chunks": len(chunks), "durationSec": round(tot_dur, 3)}

        res_tts = dag.run_stage(
            "tts_synthesize",
            inputs=[full_script],
            outputs=[raw_wav],
            fn=_synth_and_trim,
            params={"model": model_id, "voice": voice_id, "styleHash": style_hash},
            force=args.force,
        )
        if not args.compact:
            print("TTS stage:", res_tts)

    is_android = "ANDROID_ROOT" in os.environ or "com.termux" in os.environ.get("PREFIX", "")
    if args.fast_align:
        selected_aligner = "fast"
    elif args.whisper:
        selected_aligner = "whisper"
    elif args.aligner != "auto":
        selected_aligner = args.aligner
    elif is_android:
        selected_aligner = "fast"
    else:
        from hindi_align_bridge import probe_aligners

        probe = probe_aligners()
        if probe.get("ctc_forced_aligner_cli"):
            selected_aligner = "omniasr"
        elif probe.get("faster_whisper_py"):
            selected_aligner = "whisper"
        else:
            selected_aligner = "fast"

    def _run_align() -> dict[str, Any]:
        if selected_aligner == "fast":
            return fast_duration_align(raw_wav, ep, ts_json)
        if selected_aligner == "omniasr":
            from hindi_align_bridge import align_audio_words

            tx_path = ep_dir / "audio" / "_vo_transcript.txt"
            tx_path.parent.mkdir(parents=True, exist_ok=True)
            tx_path.write_text(full_script, encoding="utf-8")
            ep_lang = str(ep.get("language") or "hin").lower()
            ctc_lang = "eng" if ep_lang.startswith("en") else "hin"
            chunks_p = ep_dir / "audio" / "tts_chunks.json"
            return align_audio_words(
                raw_wav,
                transcript_txt=tx_path,
                lang=ctc_lang,
                out_json=ts_json,
                whisper_model=whisper_model,
                chunks_manifest=chunks_p if chunks_p.is_file() else None,
            )
        return extract_word_timestamps(raw_wav, ts_json, model_size=whisper_model)

    res_align = dag.run_stage(
        "whisper_align",
        inputs=[raw_wav, full_script, selected_aligner],
        outputs=[ts_json],
        fn=_run_align,
        params={"aligner": selected_aligner, "whisper_model": "fast_phone" if selected_aligner == "fast" else whisper_model},
        force=args.force,
    )
    if not args.compact:
        print("Align stage:", res_align)
    needs_ep_sync = args.force or res_align["status"] == "executed" or any(
        "wordTimings" not in b for b in ep.get("beats", [])
    )
    if needs_ep_sync:
        align_episode_beats_to_audio(args.episode, ts_json)
        if args.compact:
            print(f"TTS_ALIGN_OK: ep={args.episode.name} status={res_align['status']}")
        else:
            print(f"Aligned {args.episode} beats cleanly to audio duration.")
    elif args.compact:
        print(f"TTS_ALIGN_OK: ep={args.episode.name} status=cached")
    else:
        print(f"Alignment cached ({args.episode} unchanged).")

    # Always emit real audio-driven vo_rig_track.json so ArticulatedCharacter never falls back to fake loops
    vo_rig_json = ep_dir / "audio" / "vo_rig_track.json"
    if raw_wav.is_file() and (args.force or not vo_rig_json.is_file() or res_align["status"] == "executed"):
        from vo_rig_builder import build_vo_rig_track

        ep_fps = int(ep.get("fps") or 30)
        build_vo_rig_track(raw_wav, vo_rig_json, fps=ep_fps)
        if not args.compact:
            print(f"Built real vo_rig_track.json ({vo_rig_json}, fps={ep_fps})")

    # Emit single-clock plan/audio_timeline.json when timestamps exist
    if raw_wav.is_file() and ts_json.is_file():
        ep_sync = load_json(args.episode)
        ts_data = load_json(ts_json)
        tl_p = ep_dir / "plan" / "audio_timeline.json"
        tl_p.parent.mkdir(parents=True, exist_ok=True)
        atomic_write_json(tl_p, {
            "schemaVersion": "audio_timeline.v2",
            "episodeId": str(ep_sync.get("slug") or ep_dir.name),
            "fps": int(ep_sync.get("fps") or 30),
            "sampleRate": 48000,
            "aligner": str(ts_data.get("engine") or ts_data.get("mode") or selected_aligner),
            "exactTimestamps": bool(ts_data.get("exactTimestamps", selected_aligner != "fast")),
            "duration_sec": round(float(ts_data.get("durationSec") or 0.0), 3),
            "voSha256": hashlib.sha256(raw_wav.read_bytes()).hexdigest(),
            "styleHash": style_hash,
        })
    return 0


if __name__ == "__main__":
    sys.exit(main())
