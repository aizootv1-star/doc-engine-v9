#!/usr/bin/env node
/**
 * Procedural Ambient / Tension Bed Specification & Offline Browser Renderer (`Tone.js` `15.1.22`).
 *
 * IMPORTANT: Remotion renders headless offline (no live Web Audio speakers), and Termux Node
 * lacks a native AudioContext. This helper generates a self-contained HTML harness that uses
 * `Tone.Offline()` inside Chromium/Playwright on GitHub Cloud (or desktop browser) to bounce
 * a sample-accurate 48 kHz stereo `.wav` music bed ready for `pipeline/audio_master_v9.py`
 * (`-20..-24 dB` ducked under Gemini `Enceladus` VO).
 *
 * Usage:
 *   node scripts/tone_offline_bed.mjs --mood mystery --duration 60 --out $TMPDIR/bed_harness.html
 */

import fs from "node:fs";
import path from "node:path";

const MOODS = {
  mystery: {
    bpm: 78,
    rootHz: 55.0, // A1
    chord: ["A2", "C3", "E3", "G3"],
    pulseNote: "A4",
    cutoffHz: 520,
    reverbDecay: 4.8,
  },
  tension: {
    bpm: 96,
    rootHz: 61.74, // B1
    chord: ["B2", "D3", "F3", "A3"],
    pulseNote: "F#4",
    cutoffHz: 680,
    reverbDecay: 3.4,
  },
  science: {
    bpm: 88,
    rootHz: 65.41, // C2
    chord: ["C3", "G3", "B3", "D4"],
    pulseNote: "E5",
    cutoffHz: 940,
    reverbDecay: 5.2,
  },
  corporate: {
    bpm: 104,
    rootHz: 73.42, // D2
    chord: ["D3", "F#3", "A3", "C#4"],
    pulseNote: "A4",
    cutoffHz: 1100,
    reverbDecay: 2.8,
  },
};

function parseArgs(argv) {
  const args = { mood: "mystery", duration: 60, out: "tone_bed_harness.html", silenceAt: -1, silenceLen: 0.7 };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === "--mood" && argv[i + 1]) args.mood = argv[++i];
    else if (k === "--duration" && argv[i + 1]) args.duration = Number(argv[++i]);
    else if (k === "--out" && argv[i + 1]) args.out = argv[++i];
    else if (k === "--silence-at" && argv[i + 1]) args.silenceAt = Number(argv[++i]);
    else if (k === "--silence-len" && argv[i + 1]) args.silenceLen = Number(argv[++i]);
  }
  return args;
}

export function buildToneOfflineHtml(opts) {
  const preset = MOODS[opts.mood] || MOODS.mystery;
  const dur = Math.max(2, Math.min(900, Number(opts.duration) || 60));
  const cfg = JSON.stringify({ ...preset, mood: opts.mood, duration: dur, silenceAt: opts.silenceAt, silenceLen: opts.silenceLen });

  return `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Tone.Offline Bed Renderer</title></head>
<body>
<script type="module">
  import * as Tone from "tone";

  function audioBufferToWav(buffer) {
    const numCh = buffer.numberOfChannels;
    const sr = buffer.sampleRate;
    const frames = buffer.length;
    const bytesPerSample = 2;
    const blockAlign = numCh * bytesPerSample;
    const dataSize = frames * blockAlign;
    const ab = new ArrayBuffer(44 + dataSize);
    const dv = new DataView(ab);
    const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
    writeStr(0, "RIFF"); dv.setUint32(4, 36 + dataSize, true);
    writeStr(8, "WAVE"); writeStr(12, "fmt ");
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, numCh, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * blockAlign, true);
    dv.setUint16(32, blockAlign, true); dv.setUint16(34, 16, true);
    writeStr(36, "data"); dv.setUint32(40, dataSize, true);
    let offset = 44;
    const chData = Array.from({ length: numCh }, (_, c) => buffer.getChannelData(c));
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < numCh; c++) {
        const s = Math.max(-1, Math.min(1, chData[c][i]));
        dv.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
    }
    return new Uint8Array(ab);
  }

  window.renderToneBed = async () => {
    const cfg = ${cfg};
    const buf = await Tone.Offline(({ transport }) => {
      transport.bpm.value = cfg.bpm;
      const master = new Tone.Gain(0.28).toDestination();
      // Optional 1-beat dramatic silence before climax (Director 4-Pass Rule!)
      if (cfg.silenceAt >= 0) {
        master.gain.setValueAtTime(0.28, Math.max(0, cfg.silenceAt - 0.04));
        master.gain.linearRampToValueAtTime(0.0, cfg.silenceAt);
        master.gain.setValueAtTime(0.0, cfg.silenceAt + cfg.silenceLen);
        master.gain.linearRampToValueAtTime(0.28, cfg.silenceAt + cfg.silenceLen + 0.08);
      }
      const lp = new Tone.Filter(cfg.cutoffHz, "lowpass").connect(master);
      const rev = new Tone.Reverb({ decay: cfg.reverbDecay, wet: 0.45 }).connect(lp);

      const pad = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "triangle" },
        envelope: { attack: 1.8, decay: 0.8, sustain: 0.72, release: 2.8 },
      }).connect(rev);
      pad.volume.value = -10;

      const sub = new Tone.Synth({
        oscillator: { type: "sine" },
        envelope: { attack: 0.8, decay: 0.5, sustain: 0.85, release: 1.8 },
      }).connect(master);
      sub.volume.value = -8;

      const pluck = new Tone.PluckSynth({ resonance: 0.92, dampening: 2200 }).connect(rev);
      pluck.volume.value = -14;

      const chordDur = 8;
      for (let t = 0; t < cfg.duration; t += chordDur) {
        pad.triggerAttackRelease(cfg.chord, Math.min(chordDur, cfg.duration - t), t);
        sub.triggerAttackRelease(cfg.rootHz, Math.min(chordDur, cfg.duration - t), t);
      }
      const step = 60 / cfg.bpm;
      for (let t = step * 2; t < cfg.duration - 1.5; t += step * 2) {
        pluck.triggerAttack(cfg.pulseNote, t);
      }
      transport.start(0);
    }, cfg.duration, 2, 48000);

    const wav = audioBufferToWav(buf.get());
    let bin = "";
    for (let i = 0; i < wav.length; i++) bin += String.fromCharCode(wav[i]);
    return btoa(bin);
  };
</script>
</body>
</html>
`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  const html = buildToneOfflineHtml(args);
  fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
  fs.writeFileSync(args.out, html, "utf-8");
  console.log(JSON.stringify({ ok: true, mood: args.mood, duration: args.duration, out: args.out, bytes: html.length }));
}
