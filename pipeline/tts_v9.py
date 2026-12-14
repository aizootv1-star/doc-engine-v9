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
    "Read this investigative documentary voiceover in a clear, grounded, high-conviction tone "
    "with crisp pacing, micro-pauses on comma/period beats, warm authority, and natural Hinglish clarity:\n\n"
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
    """Call Gemini TTS REST API and write 24kHz mono 16-bit PCM WAV."""
    api_key = _load_gemini_key()
    QuotaGuard().check_and_consume("gemini_tts_calls", 1)

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
    payload = {
        "contents": [{"parts": [{"text": f"{VOICE_STYLE_PROMPT}{text}"}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {
                        "voiceName": voice_name,
                    }
                }
            },
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            body = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Gemini TTS HTTP {exc.code}: {detail[:400]}") from exc

    parts = body.get("candidates", [{}])[0].get("content", {}).get("parts", [])
    inline = next((p.get("inlineData") for p in parts if "inlineData" in p), None)
    if not inline or not inline.get("data"):
        raise RuntimeError(f"Gemini TTS response missing audio inlineData: {json.dumps(body)[:400]}")

    pcm_bytes = base64.b64decode(inline["data"])
    out_wav.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(24000)
        wf.writeframes(pcm_bytes)

    dur = len(pcm_bytes) / (24000.0 * 2.0)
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
    args = parser.parse_args(argv)

    ep_dir = args.episode.parent
    ep = load_json(args.episode)
    cfg = load_models_config()
    model_id = cfg["tts"]["production"]
    voice_id = cfg["tts"]["voice_id"]
    whisper_model = cfg["whisper"]["model"].replace("faster-whisper-", "")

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
