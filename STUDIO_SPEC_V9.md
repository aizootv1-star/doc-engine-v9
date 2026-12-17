# STUDIO_SPEC_V9.md — Single Source of Truth (`doc-engine-v9`)

> Grounded 100% in our 26-video `reanimate` telemetry (`24,797` frames, `98` curve fits) + Gemini `Neon High` + Google AI Mode `Hydrogen/Carbon` + Live Official API Docs & 2026 Web Search (`docs/ULTIMATE_CROSS_VERIFIED_TRUTH_MATRIX.md`).

## 1. Zero-Split Control vs. Multi-Cloud Compute Topology (`A-to-Z Doctor`: `pnpm doctor`)
- **Local Phone (`Termux ARM64` — Control Plane ONLY):** 2-pass Web-Search research & verification (`claim_gate.py --strict`), `ad_safety_gate.py`, `validate_schema.py`, `quota_guard.py`, `episode.v9.json` drafting, `hybrid_director_v9.py` (`render_plan.json` + `blender_shots.json`), `v9_dag.py` caching, and `doctor_v9.py`. **NEVER** run heavy full Remotion/Blender renders on phone.
- **5 Visual Engines (Unified Remotion `MainV9` Post-Composite):** `remotion-v9` (9 Canonical + 5 3D/Vector), `doorlessai/explainer-video` (`132` styles), `petergpt/cpp-3d-styles` (`630` C++20 pure-CPU styles), `Blender 4.2 Cycles` (`OPTIX`/`AgX`/Compositor + `blender-skills`), and conditional `vork` (L4+; T4 auto-falls back to Blender).
- **Cloud Compute Split:**
  - **Public GitHub Actions (`4 vCPU / 16 GB RAM`, 20 shards, ephemeral `stage-*` auto-cleaned):** `pre-render-cpu-engines` (`cpp-3d` C++20 + `explainer-video` Chromium), 20-shard Remotion (`--gl=swangle` / `-crf 14`), SwANGLE WebGL preflight, and `2560×1440` explicit `bt709 tv` conform (`lanczos`, `noise=c0s=3:c0f=t+u:c1s=0:c2s=0`, strict duration lock, never `-shortest`).
  - **Kaggle `2x T4` (`30 GB RAM`, `30 GPU hrs/wk`) & Colab `T4` Overflow:** Blender Cycles `OPTIX` multi-shot hero renders (`.film-cache/` SHA-256 cached), `faster-whisper`, and `watchdog_v9.py` self-healing.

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
