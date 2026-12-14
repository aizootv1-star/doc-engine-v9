# STUDIO_SPEC_V9.md — Single Source of Truth (`doc-engine-v9`)

> Grounded 100% in our 26-video `reanimate` telemetry (`24,797` frames, `98` curve fits) + Gemini `Neon High` + Google AI Mode `Hydrogen/Carbon` + Live Official API Docs & 2026 Web Search (`docs/ULTIMATE_CROSS_VERIFIED_TRUTH_MATRIX.md`).

## 1. Zero-Split Control vs. Compute Topology
- **Local Phone (`Termux ARM64` — Control Plane ONLY):** Research, `claim_gate.py`, `ad_safety_gate.py`, `validate_schema.py`, `quota_guard.py`, `episode.v9.json` drafting, `v9_dag.py` SHA-256 diffing, immutable GitHub release trigger (`stage-<slug>-<sha12>` + `dispatch_uuid`). **NEVER** run full Remotion renders, headless WebGL, `<Audio>` sequences, `LaMa`, or final FFmpeg encodes on phone.
- **Cloud (`GitHub Actions ubuntu-latest x64` — Compute Plane):** Private repo limits = `2 vCPU / 8 GB RAM / 14 GB SSD`.
  - Installs Chromium WebGL libs (`libegl1 libgl1 libgbm1 libxkbcommon0 fonts-noto-core fonts-noto-extra fontconfig`).
  - Runs 1s SwANGLE WebGL preflight (`--gl=swangle` + `enable-unsafe-swiftshader`) + `fc-list` Hindi check.
  - Renders shards as **`libx264 -crf 14 -preset fast -g 30`** (`< 5 GB` SSD peak, NEVER FFV1/PNG shards).
  - Final master conform: **`2560×1440` (`lanczos`)** to unlock YouTube **`VP9`/`AV1`**, explicit `RGB -> BT.709` pixel matrix conversion (`scale=...:in_range=full:out_color_matrix=bt709:out_range=tv`), temporal luma-only grain (`noise=c0s=3:c0f=t+u:c1s=0:c2s=0:all_seed=42`), AND `libx264` VUI flags (`-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv`), `-preset medium -crf 17`, strict frame-duration lock (`<= 0.034s`, **never `-shortest`**).

## 2. Hard Visual, Camera & Host Laws (Anti-Slop)
1. **Viewport-Clamped `MasterCameraWorld`:** Keep DOM layers at strict `1920×1080` / `1080×1920` (zero `12,000px` GPU texture OOM) and project `(wx, wy, wz)` inside React across 4 depth planes (`0.25x, 0.65x, 1.00x, 1.20x`). Whip-pan uses `140ms` `TACTILE_SNAP` + 2 CSS ghost clones (zero SVG `<feGaussianBlur>`).
2. **Mode-Aware Motion & `<= 2.20s` Hold Cap:**
   - Reanimate target: **`meanPixelChangePct >= 10.5%`**, **`longestStaticHoldSec <= 2.20s`** (`<= 0.55s` in `0:00–0:15` hook), **`Mid50 >= 1.5× Top25`**.
   - Never force noisy Simplex wobble on dense financial clauses/receipts (`V02, V20`). Never stretch `TACTILE_SNAP` (`[0.25,1,0.5,1]`) past `42` frames (`1400ms`).
3. **Permanent Animated Character (`TalkingHostRig.tsx` — `22%–28%` Runtime Budget):**
   - Modes: `DESK_HERO` (`V06` detective desk, max `4.5s`), `SPLIT_EVIDENCE` (`V15`), `CORNER_PIP` (`V26`, `x:72, y:690`, bottom `<= 890px`), `WORLD_3D_EMBED` (`V12`).
   - Life loops: `16.6ms` RMS+ZCR 5-viseme (`M0..M4`, `0.65/0.35` hysteresis), seeded blinks + saccade blinks on pose switch, phase-offset breathing, `6px` `22% Screen` `sceneAmbientHex` light-wrap.
4. **All `9` Canonical `V01..V26` Modules:** `TornStripUnroll` (`V01`), `ThermalReceiptPrinter` (`V02`), `DetectiveDeskHost` (`V06`), `PolarityFlipXRay` (`V13`), `SplitEvidencePresenter` (`V15`), `GoboDarkDesk` (`V19`), `ZOcclusionCounterHero` (`V09/V11/V22/V25`), `GeoLayers3DFlight` (`V05/V24`), `SubSecondMontage` (`V23` + `V17/V20/V21` pen/loupe/flip/stamp).

## 3. Clean Audio, Matting, Retention & Monetization Laws
- **TTS & Audio DSP (`gemini-3.8-flash-tts`, `Enceladus`):** `24kHz -> 48kHz soxr` resample upfront -> silence trim (`>260ms -> 150–200ms`) -> `highpass 80Hz -> mud -2.5dB@230Hz -> deesser 6.2kHz -> acompressor 18/130ms -> post-EQ +2dB@3.2kHz, +1.5dB@9.5kHz` (**zero `afftdn`**) -> `-52 LUFS` room tone -> `35Hz` HPF `-4.5 dBFS` sub-bass J-cuts (`-50ms`) / L-cuts (`+120ms`) -> `-14.2 ± 0.3 LUFS`, `-1.0 dBTP`, `LRA <= 3.3 LU`.
- **Cutouts & Depth:** `gemini-nano-banana-2.1` + `BiRefNet`/`RMBG-2.0` + `ViTMatte` + `4px` despill + dual shadows (`4px 0.78` + `34px 0.38`); `|∇Z| > 0.14` 18px-dilated `LaMa` background fill + static pre-blurred DOF plates.
- **2026 YouTube Funnel:** Business/Finance/Supply-Chain high-CPM pivots + `ad_safety_gate.py` + `en-US/hi-Latn.srt` + 3 Remotion `<Still>` Thumbnails (`1280x720 < 900 KB`, `168x94` OCR gate, Watch-Time-Share focus) + Hybrid natural-breakpoint mid-rolls (`>= 500ms` scene resets) + 2 transformative 9:16 Bridge Shorts.
- **Blocking CI (`qa_suite_v9.py`):** Must pass all 9 gates (`QA-WGL-01` .. `QA-YT-01`, including 2026 3-bucket Data API quota guard: `videos.insert <= 100/d`, `search.list <= 100/d`, general `<= 10,000/d`).
