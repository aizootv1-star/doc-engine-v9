#!/usr/bin/env python3
"""Quota-guarded Gemini 3.8 Flash TTS (`Enceladus`) + Faster-Whisper word-timestamp aligner."""

from __future__ import annotations

import argparse
import base64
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


def _load_gemini_key() -> str:
    env_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if env_key:
        return env_key
    env_file = PROJECT_ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            if line.startswith("GEMINI_API_KEY="):
                val = line.split("=", 1)[1].strip().strip('"').strip("'")
                if val:
                    return val
            if line.startswith("GEMINI_API_KEYS="):
                vals = [v.strip().strip('"').strip("'") for v in line.split("=", 1)[1].split(",") if v.strip()]
                if vals:
                    return vals[0]
    raise RuntimeError("GEMINI_API_KEY / GEMINI_API_KEYS not found in environment or .env")


def call_gemini_tts(
    text: str,
    out_wav: Path,
    model_id: str = "gemini-3.8-flash-tts",
    voice_name: str = "Enceladus",
) -> dict[str, Any]:
    """Call Gemini 3.8 TTS `/v1beta/interactions` API (`speech_metadata.style`) and save 24kHz WAV."""
    api_key = _load_gemini_key()
    QuotaGuard().check_and_consume("gemini_tts_calls", 1)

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
            "speech_config": [{"voice": voice_name}],
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Gemini TTS HTTP {exc.code}: {detail[:400]}") from exc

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
    return {"wavPath": str(out_wav), "model": model_id, "voice": voice_name, "durationSec": round(dur, 3)}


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
        model = WhisperModel(model_size, device="cpu", compute_type="int8")
    except ValueError:
        model = WhisperModel(model_size, device="cpu", compute_type="float32")
    segments, info = model.transcribe(audio_f32, word_timestamps=True, beam_size=3)
    words: list[dict[str, Any]] = []
    segs_out: list[dict[str, Any]] = []
    for seg in segments:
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


def align_episode_beats_to_audio(episode_json: Path, timestamps_json: Path, min_total_sec: float | None = None) -> dict[str, Any]:
    """Adjust beat durationSec proportionally to match exact real audio duration (`1`-frame lock)."""
    ep = load_json(episode_json)
    ts = load_json(timestamps_json)
    audio_dur = float(ts.get("durationSec", 0.0))
    if min_total_sec and audio_dur < min_total_sec:
        audio_dur = min_total_sec
    if audio_dur <= 1.0:
        return ep

    beats = ep.get("beats", [])
    old_total = sum(float(b.get("durationSec", 1.0)) for b in beats)
    if old_total <= 0:
        return ep
    scale = audio_dur / old_total
    running = 0.0
    words = ts.get("words", [])
    for idx, b in enumerate(beats):
        if idx == len(beats) - 1:
            dur = round(max(1.5, audio_dur - running), 3)
        else:
            dur = round(max(1.2, float(b.get("durationSec", 3.5)) * scale), 3)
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


def main(argv: list[str] | None = None) -> int:
    import re

    parser = argparse.ArgumentParser(description="Synthesize Gemini 3.8 Flash TTS + align word timestamps.")
    parser.add_argument("--episode", required=True, type=Path)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--align-only", action="store_true", help="Skip TTS if audio/vo_raw.wav already exists.")
    parser.add_argument("--whisper-model", default=None, help="Override faster-whisper model size (e.g. tiny, small).")
    args = parser.parse_args(argv)

    ep_dir = args.episode.parent
    ep = load_json(args.episode)
    cfg = load_models_config()
    model_id = cfg["tts"]["production"]
    voice_id = cfg["tts"]["voice_id"]
    whisper_model = args.whisper_model or cfg["whisper"]["model"].replace("faster-whisper-", "")

    raw_wav = ep_dir / "audio" / "vo_raw.wav"
    ts_json = ep_dir / "audio" / "word_timestamps.json"

    clean_lines = [re.sub(r"\[CLAIM:[A-Za-z0-9_-]+\]", "", b.get("narration", "")).strip() for b in ep.get("beats", [])]
    full_script = " ".join(x for x in clean_lines if x)

    dag = V9DagRunner(ep_dir)
    if not args.align_only:
        res_tts = dag.run_stage(
            "tts_synthesize",
            inputs=[full_script],
            outputs=[raw_wav],
            fn=lambda: call_gemini_tts(full_script, raw_wav, model_id=model_id, voice_name=voice_id),
            params={"model": model_id, "voice": voice_id},
            force=args.force,
        )
        print("TTS stage:", res_tts)

    res_align = dag.run_stage(
        "whisper_align",
        inputs=[raw_wav],
        outputs=[ts_json],
        fn=lambda: extract_word_timestamps(raw_wav, ts_json, model_size=whisper_model),
        params={"whisper_model": whisper_model},
        force=args.force,
    )
    print("Whisper align stage:", res_align)
    align_episode_beats_to_audio(args.episode, ts_json)
    print(f"Aligned {args.episode} beats cleanly to audio duration.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
