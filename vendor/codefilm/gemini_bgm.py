#!/usr/bin/env python3
"""
CodeFilm Studio — Native Gemini API (Lyria) BGM Generator
Generates studio-grade, vocal-free instrumental soundtracks using only a standard
GEMINI_API_KEY and the official Google GenAI Python SDK (`pip install "google-genai>=1.52.0"`).

Supports three modes:
  - realtime (default): `models/lyria-realtime-exp`
      Locks exact BPM and musical scale via WebSocket and streams 48 kHz stereo PCM directly.
      Best for frame-accurate beat cuts and key-matched procedural foley.
  - clip: `lyria-3-clip-preview`
      Generates a ~30s studio-produced instrumental clip via the Gemini Interactions API.
  - pro: `lyria-3-pro-preview`
      Generates a full-length structured commercial track with intro/build/climax/resolve.

Usage:
  export GEMINI_API_KEY="your-api-key"
  python3 scripts/gemini_bgm.py --out project/bgm_48k.wav --style 06-codeflow-diff-ide
  python3 scripts/gemini_bgm.py --out project/bgm_48k.wav --style 25-amber-quant-terminal --mode pro --probe
  python3 scripts/gemini_bgm.py --list-styles
"""
import argparse
import asyncio
import base64
import os
import subprocess
import sys
import tempfile
import wave
import numpy as np

SR = 48000
CHANNELS = 2
BYTES_PER_FRAME = CHANNELS * 2  # 16-bit stereo PCM

# Maps standard musical key strings to Google GenAI `types.Scale` enum names
KEY_TO_SCALE = {
    "C": "C_MAJOR_A_MINOR",
    "Am": "C_MAJOR_A_MINOR",
    "Db": "D_FLAT_MAJOR_B_FLAT_MINOR",
    "C#": "D_FLAT_MAJOR_B_FLAT_MINOR",
    "Bbm": "D_FLAT_MAJOR_B_FLAT_MINOR",
    "A#m": "D_FLAT_MAJOR_B_FLAT_MINOR",
    "D": "D_MAJOR_B_MINOR",
    "Bm": "D_MAJOR_B_MINOR",
    "Eb": "E_FLAT_MAJOR_C_MINOR",
    "D#": "E_FLAT_MAJOR_C_MINOR",
    "Cm": "E_FLAT_MAJOR_C_MINOR",
    "E": "E_MAJOR_D_FLAT_MINOR",
    "C#m": "E_MAJOR_D_FLAT_MINOR",
    "Dbm": "E_MAJOR_D_FLAT_MINOR",
    "F": "F_MAJOR_D_MINOR",
    "Dm": "F_MAJOR_D_MINOR",
    "Gb": "G_FLAT_MAJOR_E_FLAT_MINOR",
    "F#": "G_FLAT_MAJOR_E_FLAT_MINOR",
    "Ebm": "G_FLAT_MAJOR_E_FLAT_MINOR",
    "D#m": "G_FLAT_MAJOR_E_FLAT_MINOR",
    "G": "G_MAJOR_E_MINOR",
    "Em": "G_MAJOR_E_MINOR",
    "Ab": "A_FLAT_MAJOR_F_MINOR",
    "G#": "A_FLAT_MAJOR_F_MINOR",
    "Fm": "A_FLAT_MAJOR_F_MINOR",
    "A": "A_MAJOR_G_FLAT_MINOR",
    "F#m": "A_MAJOR_G_FLAT_MINOR",
    "Gbm": "A_MAJOR_G_FLAT_MINOR",
    "Bb": "B_FLAT_MAJOR_G_MINOR",
    "A#": "B_FLAT_MAJOR_G_MINOR",
    "Gm": "B_FLAT_MAJOR_G_MINOR",
    "B": "B_MAJOR_A_FLAT_MINOR",
    "G#m": "B_MAJOR_A_FLAT_MINOR",
    "Abm": "B_MAJOR_A_FLAT_MINOR",
}

# Maps all 32 CodeFilm Studio Pack IDs to:
#   (bpm, key, density, brightness, trademark_safe_instrumental_prompt)
STYLE_PROFILES = {
    "01-kinetic-rsvp-launch": (
        150, "Cm", 0.78, 0.65,
        "High-velocity studio acoustic drum kit groove, crisp rimshots, tight snare cadence, dry punchy bass hits, kinetic percussion commercial soundtrack",
    ),
    "02-macro-ui-shader": (
        120, "Em", 0.64, 0.62,
        "Upbeat minimalist electronic groove, glassy analog synth plucks, warm sub bass pulse, crisp micro-percussion, sleek design-tool launch score",
    ),
    "03-monochrome-3d-dof": (
        108, "Dm", 0.34, 0.36,
        "Restrained Nordic felt piano arpeggios, intimate acoustic room air, subtle deep analog drone, delicate clockwork pulses, monochrome engineering cinema score",
    ),
    "04-3d-command-palette": (
        126, "Am", 0.62, 0.58,
        "Modern precision electronic underscore, crisp mallet synth stabs, tight four-on-the-floor pulse, dark glossy bassline, fast desktop utility reveal",
    ),
    "05-prism-edge-network": (
        124, "Cm", 0.60, 0.68,
        "Crystalline shimmering synth arpeggios, wide stereo ambient pads, tight driving electronic bass pulse, clean geometric percussion, cloud infrastructure reveal",
    ),
    "06-codeflow-diff-ide": (
        128, "Em", 0.68, 0.60,
        "Kinetic electronic tech groove, tight rhythmic synth bass, crisp hi-hat ticks, clean modular arpeggios, focused developer momentum",
    ),
    "07-elastic-zoom-demo": (
        122, "G", 0.55, 0.72,
        "Friendly upbeat modern product demo groove, warm marimba and rhodes electric piano, light acoustic shaker, bouncy clean bassline",
    ),
    "08-editorial-teal-search": (
        120, "D", 0.45, 0.54,
        "Warm modern chamber-electronic score, intimate upright piano, soft cello harmonics, subtle brushed electronic pulse, calm editorial clarity",
    ),
    "09-repo-showcase-grid": (
        120, "C", 0.56, 0.74,
        "Warm upbeat Rhodes electric piano and bright kalimba groove, crisp woodblock clicks, cozy acoustic bass, boutique open-source software showcase",
    ),
    "10-parchment-serif-editorial": (
        104, "F", 0.32, 0.48,
        "Thoughtful minimalist acoustic piano and warm nylon-string guitar, gentle muted strings, literary editorial calm, intimate natural room tone",
    ),
    "11-emotive-watercolor-point": (
        112, "G", 0.42, 0.60,
        "Poetic organic ambient electronic score, airy felt piano, swelling warm strings, gentle textured percussion, hopeful human-centric brand film",
    ),
    "12-monochrome-ink-blocks": (
        122, "C", 0.54, 0.64,
        "Playful upright jazz piano trio with light wooden percussion, walking acoustic bass, crisp brushed snare, clean modular workspace rhythm",
    ),
    "13-multiplayer-vector-canvas": (
        124, "F", 0.62, 0.72,
        "Bright energetic neo-jazz funk groove, snappy Rhodes chords, nimble electric bass, crisp acoustic drums, playful collaborative studio energy",
    ),
    "14-swiss-bauhaus-poster": (
        120, "Dm", 0.74, 0.60,
        "Tight acoustic jazz-funk drum pocket, crisp ride cymbal, syncopated snare and kick accents, dry upright bass stabs, bold modernist poster cadence",
    ),
    "15-tactile-gouache-motion": (
        120, "G", 0.56, 0.76,
        "Cheerful handcrafted indie brand score, warm wooden marimba, plucked pizzicato strings, soft brushed snare, joyful bouncy acoustic bass",
    ),
    "16-editorial-data-explainer": (
        118, "D", 0.54, 0.62,
        "Smart documentary journalism underscore, rhythmic marimba ostinato, pizzicato cello, light crisp drum groove, inquisitive editorial momentum",
    ),
    "17-cinemascope-35mm-trailer": (
        100, "Dm", 0.48, 0.34,
        "Atmospheric prestige cinema trailer score, deep cello sustain, sparse resonant piano notes, slow brooding sub-bass swell, dramatic analog tension",
    ),
    "18-liquid-glass-optics": (
        116, "C", 0.46, 0.74,
        "Luminous airy crystalline synth pads, glassy bell harmonics, soft warm sub-bass, delicate water-droplet micro-percussion, sunlit optical serenity",
    ),
    "19-crank-1bit-handheld": (
        128, "C", 0.68, 0.78,
        "Playful retro 1-bit chiptune pocket synthesizer groove, bouncy square-wave arpeggios, crisp lo-fi drum clicks, cheerful tactile arcade energy",
    ),
    "20-glyph-dot-matrix": (
        128, "Cm", 0.68, 0.58,
        "Minimalist London industrial electronic pop groove, sharp monochromatic synth stabs, crisp 1-bit click percussion, punchy sub bass",
    ),
    "21-industrial-spec-manual": (
        124, "Am", 0.60, 0.56,
        "Clean European minimal synth-percussion groove, precision analog drum machine clicks, dry modular bleeps, understated industrial design discipline",
    ),
    "22-optical-lens-monograph": (
        102, "Em", 0.30, 0.40,
        "Refined minimalist solo cello and muted grand piano, quiet studio silence, delicate mechanical precision feel, timeless luxury craft",
    ),
    "23-luminous-mesh-fintech": (
        124, "D", 0.64, 0.74,
        "Polished uplifting modern electronic groove, luminous warm synth chords, crisp driving percussion, clean glossy bassline, global commerce momentum",
    ),
    "24-splitflap-fintech-board": (
        124, "C", 0.58, 0.62,
        "Crisp sophisticated modern jazz-electronic underscore, rhythmic percussive piano stabs, tight upright bass, clean mechanical shaker groove",
    ),
    "25-amber-quant-terminal": (
        126, "Cm", 0.66, 0.48,
        "High-stakes financial thriller electronic pulse, driving 16th-note dark analog bass ostinato, crisp clockwork hi-hats, taut orchestral string stabs",
    ),
    "26-tactical-contour-sandtable": (
        120, "Dm", 0.60, 0.40,
        "Dramatic mission-briefing cinematic score, urgent low cello ostinato, sparse dark piano pulses, deep percussion impacts, escalating tension and relief",
    ),
    "27-gamified-candy-3d": (
        126, "F", 0.70, 0.84,
        "Super upbeat playful arcade-pop instrumental, bright xylophone and synth chimes, bouncy bassline, snappy claps and energetic drums",
    ),
    "28-dopamine-wrapped-data": (
        128, "G", 0.78, 0.82,
        "Vibrant energetic disco-funk electronic instrumental, punchy synth bass, bright brassy synth stabs, driving four-on-the-floor drums, celebratory party pulse",
    ),
    "29-elastic-pastel-browser": (
        122, "D", 0.58, 0.78,
        "Fresh dreamy indie-electronic pop instrumental, warm bouncy synth chords, crisp snappy drums, sparkling pastel arpeggios, joyful momentum",
    ),
    "30-cosmos-starfield-chronicle": (
        114, "Cm", 0.52, 0.44,
        "Expansive deep-space sci-fi cinema score, vast shimmering analog synth pads, slow pulsing sub bass, resonant brass swells, cosmic awe",
    ),
    "31-phosphor-crt-arcade": (
        126, "Am", 0.70, 0.64,
        "Authentic 1989 retro synthwave and arcade soundtrack, punchy analog drum machine, warm FM synth bass, glowing nostalgic arpeggios",
    ),
    "32-high-contrast-mincho-teaser": (
        136, "Dm", 0.82, 0.58,
        "Intense dramatic orchestral-percussion teaser score, thunderous timpani and snare marches, sharp staccato brass and strings, high-contrast urgency",
    ),
    "33-inflatable-ceramic-3d": (
        120, "F", 0.56, 0.72,
        "Warm boutique Rhodes electric piano and bright wooden marimba groove, pillowy soft studio kick, gentle brushed shaker, playful tactile 3D consumer product showcase",
    ),
}


def resolve_scale(types_mod, key_str: str):
    scale_name = KEY_TO_SCALE.get(key_str.strip(), "SCALE_UNSPECIFIED")
    return getattr(types_mod.Scale, scale_name, types_mod.Scale.SCALE_UNSPECIFIED), scale_name


def postprocess_pcm(raw_pcm: bytes, target_duration: float) -> np.ndarray:
    """Trim leading silence, shape exact duration with smooth fades, normalize to -17.4 dB RMS."""
    if not raw_pcm:
        raise RuntimeError("No PCM audio received from Lyria RealTime session.")
    valid_len = (len(raw_pcm) // BYTES_PER_FRAME) * BYTES_PER_FRAME
    arr = np.frombuffer(raw_pcm[:valid_len], dtype=np.int16).reshape(-1, CHANNELS).astype(np.float64) / 32768.0

    # Trim dead leading silence (> -42 dB threshold) so Bar 0 aligns crisply near t=0
    mono_abs = np.abs(arr.mean(axis=1))
    nonzero = np.where(mono_abs > 0.008)[0]
    if len(nonzero) > 0 and nonzero[0] < int(2.0 * SR):
        start_idx = max(0, int(nonzero[0]) - int(0.01 * SR))
        arr = arr[start_idx:]

    target_samples = int(round(target_duration * SR))
    if len(arr) >= target_samples:
        arr = arr[:target_samples]
    else:
        pad = np.zeros((target_samples - len(arr), CHANNELS), dtype=np.float64)
        arr = np.vstack([arr, pad])

    # Smooth 15ms fade-in and 0.85s tail fade-out
    fi = min(int(0.015 * SR), len(arr))
    fo = min(int(0.85 * SR), len(arr))
    arr[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
    arr[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]

    # Normalize to broadcast target RMS (-17.4 dB) with gentle tanh headroom ceiling
    rms = float(np.sqrt(np.mean(arr ** 2) + 1e-12))
    target_rms = 10.0 ** (-17.4 / 20.0)
    arr *= target_rms / rms
    arr = 0.89 * np.tanh(arr / 0.89)
    return arr


def save_wav(path: str, buf: np.ndarray):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    pcm = np.clip(buf * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(CHANNELS)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


async def generate_realtime(api_key: str, prompt: str, bpm: int, key_str: str,
                            density: float, brightness: float, duration: float,
                            out_path: str):
    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key, http_options={"api_version": "v1alpha"})
    scale_enum, scale_name = resolve_scale(types, key_str)

    # Capture +1.5s buffer so leading-silence trim & clean tail fade preserve full target duration
    target_bytes = int(round((duration + 1.5) * SR * BYTES_PER_FRAME))
    pcm_chunks = bytearray()
    done_evt = asyncio.Event()

    async def receiver(session):
        try:
            async for msg in session.receive():
                sc = getattr(msg, "server_content", None)
                chunks = getattr(sc, "audio_chunks", None) if sc else None
                if chunks:
                    for ch in chunks:
                        data = getattr(ch, "data", None)
                        if isinstance(data, str):
                            data = base64.b64decode(data)
                        if data:
                            pcm_chunks.extend(data)
                            if len(pcm_chunks) >= target_bytes:
                                done_evt.set()
                                return
        except asyncio.CancelledError:
            pass

    cfg_kwargs = {
        "bpm": int(np.clip(round(bpm), 60, 200)),
        "scale": scale_enum,
        "density": float(np.clip(density, 0.0, 1.0)),
        "brightness": float(np.clip(brightness, 0.0, 1.0)),
        "temperature": 1.0,
    }
    if hasattr(types, "MusicGenerationMode"):
        cfg_kwargs["music_generation_mode"] = types.MusicGenerationMode.QUALITY

    print(f"Connecting to models/lyria-realtime-exp (BPM={cfg_kwargs['bpm']}, Scale={scale_name}, Target={duration:.1f}s)...")
    async with client.aio.live.music.connect(model="models/lyria-realtime-exp") as session:
        recv_task = asyncio.create_task(receiver(session))
        try:
            await session.set_weighted_prompts(
                prompts=[
                    types.WeightedPrompt(text=prompt, weight=1.0),
                    types.WeightedPrompt(text="strictly instrumental soundtrack, no vocals, no singing, clean studio master", weight=0.6),
                ]
            )
            await session.set_music_generation_config(config=types.LiveMusicGenerationConfig(**cfg_kwargs))
            await session.play()

            timeout_s = max(45.0, duration * 2.5)
            try:
                await asyncio.wait_for(done_evt.wait(), timeout=timeout_s)
            except asyncio.TimeoutError:
                print(f"Warning: stream timed out after {timeout_s:.0f}s with {len(pcm_chunks) / (SR * BYTES_PER_FRAME):.1f}s captured.")

            await session.stop()
        finally:
            recv_task.cancel()
            try:
                await recv_task
            except asyncio.CancelledError:
                pass

    buf = postprocess_pcm(bytes(pcm_chunks), duration)
    save_wav(out_path, buf)
    rms_db = 20.0 * np.log10(float(np.sqrt(np.mean(buf ** 2) + 1e-12)))
    peak_db = 20.0 * np.log10(float(np.max(np.abs(buf)) + 1e-12))
    print(f"Saved Lyria RealTime BGM: {out_path}")
    print(f"Model: models/lyria-realtime-exp | BPM: {cfg_kwargs['bpm']} | Scale: {scale_name} | Duration: {duration:.2f}s | RMS: {rms_db:.2f} dB | Peak: {peak_db:.2f} dBFS")


def extract_interaction_audio(interaction) -> bytes:
    """Extract raw audio bytes from Gemini Interactions API response across SDK versions."""
    out_audio = getattr(interaction, "output_audio", None)
    if out_audio is not None and getattr(out_audio, "data", None):
        data = out_audio.data
        return base64.b64decode(data) if isinstance(data, str) else bytes(data)

    outputs = getattr(interaction, "outputs", None) or []
    for item in outputs:
        if getattr(item, "type", "") == "audio" and getattr(item, "data", None):
            data = item.data
            return base64.b64decode(data) if isinstance(data, str) else bytes(data)
        nested = getattr(item, "audio", None)
        if nested is not None and getattr(nested, "data", None):
            data = nested.data
            return base64.b64decode(data) if isinstance(data, str) else bytes(data)

    raise RuntimeError("Gemini Interactions API returned no audio payload.")


def generate_lyria3(api_key: str, mode: str, prompt: str, bpm: int, key_str: str,
                    duration: float, out_path: str, trim: bool):
    from google import genai

    model_id = "lyria-3-clip-preview" if mode == "clip" else "lyria-3-pro-preview"
    full_prompt = (
        f"{prompt}. Strictly pure instrumental soundtrack, no vocals, no singing, no speech, no lyrics. "
        f"Tempo around {int(round(bpm))} BPM, key of {key_str}. "
        f"Clear 4-bar studio arrangement with crisp intro, building groove, confident climax, and clean tonic resolve."
    )

    print(f"Generating with Gemini {model_id} (BPM~{int(round(bpm))}, Key={key_str})...")
    client = genai.Client(api_key=api_key)
    interaction = client.interactions.create(model=model_id, input=full_prompt)

    audio_bytes = extract_interaction_audio(interaction)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)

    if out_path.lower().endswith(".mp3") and not trim:
        with open(out_path, "wb") as f:
            f.write(audio_bytes)
        print(f"Saved Lyria 3 MP3: {out_path} ({len(audio_bytes) / 1024:.1f} KB)")
        return

    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
        tf.write(audio_bytes)
        tmp_mp3 = tf.name

    try:
        cmd = ["ffmpeg", "-y", "-i", tmp_mp3, "-ar", str(SR), "-ac", str(CHANNELS), "-c:a", "pcm_s16le"]
        if trim and duration > 0:
            fade_start = max(0.0, duration - 0.85)
            cmd += ["-t", f"{duration:.3f}", "-af", f"afade=t=out:st={fade_start:.3f}:d=0.85"]
        cmd.append(out_path)
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    finally:
        if os.path.exists(tmp_mp3):
            os.unlink(tmp_mp3)

    # Broadcast-normalize WAV output to -17.4 dB RMS so downstream foley mixes match seamlessly
    if out_path.lower().endswith(".wav"):
        with wave.open(out_path, "rb") as w:
            raw = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, CHANNELS).astype(np.float64) / 32768.0
        rms = float(np.sqrt(np.mean(raw ** 2) + 1e-12))
        raw *= (10.0 ** (-17.4 / 20.0)) / rms
        raw = 0.89 * np.tanh(raw / 0.89)
        save_wav(out_path, raw)
        rms_db = 20.0 * np.log10(float(np.sqrt(np.mean(raw ** 2) + 1e-12)))
        peak_db = 20.0 * np.log10(float(np.max(np.abs(raw)) + 1e-12))
        dur_s = len(raw) / SR
        print(f"Saved Lyria 3 WAV: {out_path}")
        print(f"Model: {model_id} | Duration: {dur_s:.2f}s | RMS: {rms_db:.2f} dB | Peak: {peak_db:.2f} dBFS")
    else:
        print(f"Saved Lyria 3 audio: {out_path}")


def run_fallback_synth(style: str, bpm: float, key_str: str, duration: float, out_path: str):
    script_dir = os.path.dirname(os.path.abspath(__file__))
    synth_py = os.path.join(script_dir, "synth_bgm.py")
    cmd = [sys.executable, synth_py, "--out", out_path, "--duration", str(duration)]
    if style:
        cmd += ["--style", style]
    if bpm > 0:
        cmd += ["--bpm", str(bpm)]
    if key_str:
        cmd += ["--key", key_str]
    print("Falling back to built-in zero-dependency synthesizer (scripts/synth_bgm.py)...")
    subprocess.run(cmd, check=True)


def run_beat_probe(audio_path: str, bpm_hint: float):
    script_dir = os.path.dirname(os.path.abspath(__file__))
    probe_py = os.path.join(script_dir, "beat_probe.py")
    base, _ = os.path.splitext(audio_path)
    probed_wav = audio_path if audio_path.lower().endswith(".wav") else f"{base}_48k.wav"
    cmd = [sys.executable, probe_py, audio_path, probed_wav]
    if bpm_hint > 0:
        cmd += ["--bpm", str(bpm_hint)]
    print("\nRunning scripts/beat_probe.py...")
    subprocess.run(cmd, check=True)


def main():
    ap = argparse.ArgumentParser(description="CodeFilm Studio — Native Gemini API (Lyria) BGM Generator")
    ap.add_argument("--out", help="Output audio path (recommended: project/bgm_48k.wav)")
    ap.add_argument("--style", default="", help="CodeFilm Studio Pack ID (e.g. 06-codeflow-diff-ide)")
    ap.add_argument("--mode", default="realtime", choices=["realtime", "clip", "pro"],
                    help="realtime=lyria-realtime-exp (exact BPM+Scale), clip=lyria-3-clip-preview (~30s), pro=lyria-3-pro-preview (full track)")
    ap.add_argument("--prompt", default="", help="Optional custom instrumental prompt override")
    ap.add_argument("--bpm", type=float, default=0.0, help="Override BPM (60-200)")
    ap.add_argument("--key", default="", help="Override musical key (e.g. C, Dm, Em, F, G, Cm)")
    ap.add_argument("--duration", type=float, default=40.0, help="Target duration in seconds (realtime mode, or clip/pro with --trim)")
    ap.add_argument("--density", type=float, default=-1.0, help="Realtime note density override (0.0-1.0)")
    ap.add_argument("--brightness", type=float, default=-1.0, help="Realtime tonal brightness override (0.0-1.0)")
    ap.add_argument("--trim", action="store_true", help="Trim clip/pro output to --duration with smooth 0.85s fade-out")
    ap.add_argument("--probe", action="store_true", help="Run scripts/beat_probe.py immediately after generation")
    ap.add_argument("--fallback-synth", action="store_true",
                    help="Automatically fall back to scripts/synth_bgm.py if GEMINI_API_KEY or google-genai is unavailable")
    ap.add_argument("--list-styles", action="store_true", help="List all 32 built-in Pack IDs with default BPM/Key and exit")
    args = ap.parse_args()

    if args.list_styles:
        print(f"{'Pack ID':<34} {'BPM':>4}  {'Key':<4}  Instrumental Direction")
        print("-" * 96)
        for pid, (b, k, _, _, p) in STYLE_PROFILES.items():
            short_p = p if len(p) <= 50 else p[:47] + "..."
            print(f"{pid:<34} {b:>4}  {k:<4}  {short_p}")
        return

    if not args.out:
        ap.error("--out is required unless --list-styles is specified.")

    d_bpm, d_key, d_dens, d_bright, d_prompt = STYLE_PROFILES.get(
        args.style,
        (124, "Cm", 0.62, 0.58, "Sleek modern commercial electronic underscore, warm analog synth plucks, punchy sub bass, crisp studio percussion"),
    )
    bpm = args.bpm if args.bpm > 0 else d_bpm
    key_str = args.key or d_key
    density = args.density if args.density >= 0.0 else d_dens
    brightness = args.brightness if args.brightness >= 0.0 else d_bright
    prompt = args.prompt or d_prompt

    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        msg = (
            "GEMINI_API_KEY is not set.\n"
            "  Set it via:  export GEMINI_API_KEY=\"your-key\"\n"
            "  Or run offline zero-dependency fallback:\n"
            f"    python3 scripts/synth_bgm.py --out {args.out}"
            + (f" --style {args.style}" if args.style else "")
            + f" --duration {args.duration:g}"
        )
        if args.fallback_synth:
            print(f"Notice: {msg}\n")
            run_fallback_synth(args.style, bpm, key_str, args.duration, args.out)
            if args.probe:
                run_beat_probe(args.out, bpm)
            return
        print(f"Error: {msg}", file=sys.stderr)
        sys.exit(2)

    try:
        import google.genai  # noqa: F401
    except ImportError:
        msg = (
            "The official Google GenAI Python SDK is not installed.\n"
            "  Install it via:  pip install \"google-genai>=1.52.0\"\n"
            "  Or run offline zero-dependency fallback:\n"
            f"    python3 scripts/synth_bgm.py --out {args.out}"
            + (f" --style {args.style}" if args.style else "")
            + f" --duration {args.duration:g}"
        )
        if args.fallback_synth:
            print(f"Notice: {msg}\n")
            run_fallback_synth(args.style, bpm, key_str, args.duration, args.out)
            if args.probe:
                run_beat_probe(args.out, bpm)
            return
        print(f"Error: {msg}", file=sys.stderr)
        sys.exit(2)

    try:
        if args.mode == "realtime":
            asyncio.run(generate_realtime(api_key, prompt, int(round(bpm)), key_str, density, brightness, args.duration, args.out))
        else:
            generate_lyria3(api_key, args.mode, prompt, int(round(bpm)), key_str, args.duration, args.out, args.trim)
    except Exception as exc:
        if args.fallback_synth:
            print(f"Warning: Gemini Lyria generation failed ({exc}).\n", file=sys.stderr)
            run_fallback_synth(args.style, bpm, key_str, args.duration, args.out)
        else:
            print(f"Error during Gemini Lyria generation: {exc}", file=sys.stderr)
            print("Tip: pass --fallback-synth to automatically fall back to scripts/synth_bgm.py.", file=sys.stderr)
            sys.exit(1)

    if args.probe:
        run_beat_probe(args.out, bpm if args.mode == "realtime" else 0.0)


if __name__ == "__main__":
    main()
