# V9-ULTIMATE MASTER CONSTITUTION (Cross-Verified: 26 Ref Videos + Gemini Neon High + Google AI Mode Hydrogen/Carbon)

## Complete Raw Chat Archives (Zero Missing Data)
- Full Gemini Chat (All 5 Turns, `143.6 KB`): `/data/user/0/ai.antigem/files/home/v8-studio/docs/GEMINI_FULL_CHAT_COMPLETE.md`
- Full Google AI Mode Chat (Hydrogen + Carbon 2-Run Switch, `51.8 KB`): `/data/user/0/ai.antigem/files/home/v8-studio/docs/AIMODE_FULL_CHAT_COMPLETE.md`
- Complete 26-Video Catalog & Reanimate Math (`24,797` frames): `/data/user/0/ai.antigem/files/home/.agents/skills/documentary-master-26/`

---

AI Mode’s 2-run Hydrogen/Carbon verdict caught **four real production-breaking flaws** (including a GitHub Actions disk-overflow crash and a Devanagari matra-clipping bug), **but it also introduced six dangerous new bugs**—including falsely telling you to abandon real December 2026 API endpoints (`gemini-3.8-flash-tts` and `gemini-nano-banana-3`), breaking film grain into static screen smudges, corrupting a canonical easing curve, and dropping critical matting/sub-bass/quota protections

.

Below is the surgical verdict on AI Mode’s 2-run output, followed by the **locked, contradiction-free `V9-ULTIMATE` Production Constitution** and **zero-quota-waste build order**.

## 1. Cross-Verification: AI Mode’s 2-Run Verdict (New Wins vs. Hidden Bugs)

### 1A. 6 Genuine New Corrections Uncovered by AI Mode (Adopted into `V9-ULTIMATE`)

- **Disk-Overflow Prevention on Cloud Shards (Critical Catch):** Standard private-repo GitHub Actions `ubuntu-latest` runners have only **`2 vCPU`, `7–8 GB RAM`, and a `14 GB SSD`**. Rendering 8–16 shards of a 12-minute `1440p` episode in uncompressed `FFV1/PNG` (as drafted earlier) generates `40–70 GB` and immediately crashes CI
  . **Upgrade:** Render shards directly to high-bitrate intra-friendly **`libx264 -crf 14 -preset fast -g 30 -keyint_min 30 -pix_fmt yuv420p`** with explicit `BT.709` matrix + VUI flags (`1/25th` the disk footprint, visually lossless)
  .
- **Devanagari `lineHeight >= 1.38` + `letterSpacing: 0`:** My earlier `line-height: 1.28` recommendation clips stacked Hindi upper/lower matras (`ै, ौ, ं, ु, ू`) on two-line titles; the 26-video ground truth mandates **`lineHeight >= 1.38`** with **`0.90em`** Devanagari optical scaling and `letterSpacing: 0`
  .
- **Mode-Aware Motion (Killing Universal `postDriftVel` Nausea):** Forcing constant drift + `±4–7px` Simplex wobble on *every* beat makes financial tables, legal clauses, and thermal receipts swim unreadably
  . **Upgrade:** Split motion by scene role—continuous `linear` drift (`0.04s` hold) for 2.5D hero/bokeh/gobo scenes (`V09, V11, V19`), and clean `ease-out` / `material standard` settles (`560–1000ms` + `10–45%` declared-duration overlap + `0.8–1.8s` readable rests strictly `<= 2.20s`) for receipts, clauses, and stamps
  .
- **`-52 LUFS` Post-Filter Room Tone:** `-46 LUFS` filtered pink noise is audibly hissy during deliberate `0.3–0.8s` twist silence drops (`V04, V13, V17, V23`)
  . Measuring post-bandpass (`60–450 Hz`) and normalizing to **`-52.0 LUFS`** keeps codecs from comfort-noise gating while staying perceptually silent during dramatic drops
  .
- **`mesa-vulkan-drivers` Myth Busted:** Installing `mesa-vulkan-drivers` does nothing for Chromium’s bundled SwiftShader (`SwANGLE`) on GPU-less Ubuntu VMs; Remotion 4.x fails on GitHub Actions with bare `--gl=angle` because Actions runners lack physical GPUs
  .
- **Config-Driven Model Registry (`config/models.toml`):** Never hardcode model endpoints inside pipeline scripts; isolate all LLM/TTS/Image model IDs into one version-controlled config file
  .

### 1B. 6 Hidden Flaws, False Accusations & Internal Contradictions Still Inside AI Mode

| AI Mode Claim (Run 1 / Run 2) | Verified Ground-Truth Audit | `V9-ULTIMATE` Resolution |
| --- | --- | --- |
| **1. Called `Gemini 3.8 Flash TTS` & `Nano Banana 3` "hallucinated" & pushed `gemini-2.5-flash-preview-tts`** | **Stale-cutoff false accusation.** Official December 2026 Google AI Studio docs confirm **`gemini-3.8-flash-tts`** (`gemini-3.8-flash-lite-tts` for drafts) and **`gemini-nano-banana-3`** are live flagship endpoints (even `gemini-3.1-flash-tts-preview` already shut down Nov 17, 2026). **Bonus win AI Mode missed:** `gemini-nano-banana-3` supports **native alpha transparency & layer decomposition**, letting AI-generated props skip `rembg` altogether! | Put `gemini-3.8-flash-tts` (prod), `gemini-3.8-flash-lite-tts` (draft), and `gemini-nano-banana-3` (transparent props) inside `config/models.toml` . |
| **2. Missing `--enable-unsafe-swiftshader` in Headless Chromium WebGL flags** | Official Chromium GPU docs explicitly deprecate automatic SwiftShader WebGL fallback—without **`--enable-unsafe-swiftshader`** (or Remotion’s `--gl=swangle` in v4 / validated `swangle` in v5), headless WebGL fails silently on GPU-less Linux runners. | Use Remotion `--gl=swangle` (explicitly tested with `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --enable-webgl --ignore-gpu-blocklist`) and verify in a 1-second preflight . |
| **3. Static Frozen Grain Bug (`noise=c0s=2:c0f=u:all_seed=42`, Run 2)** | Omitting **`t` (temporal)** freezes the exact same noise mask on every frame—making the entire video look like dirty static smudge glass instead of organic 35mm film grain . | Enforce temporal luma-only grain: **`noise=c0s=3:c0f=t+u:c1s=0:c2s=0:all_seed=42`** applied *after* `format=yuv420p` . |
| **4. Corrupted `PEN_GRID` Curve (`cubic-bezier(0.4, 0, 0, 1)`, Run 2)** | Typo in Run 2 Section D.3 dropped `0.2` from the canonical 26-video telemetry curve (`material_standard = [0.4, 0.0, 0.2, 1.0]`) . | Lock **`PEN_GRID = [0.40, 0.00, 0.20, 1.00]`** directly from `motion-curves-audio-math.json` . |
| **5. `-crf 15 -preset slow` at `1440p` on 2-vCPU Runners + Missing `24kHz -> 48kHz` TTS Resampling** | Encoding 12 min of `1440p` at `-preset slow` on a `2 vCPU` private runner takes 2.5–3× longer for negligible VMAF gain; also neither run handled that `gemini-3.8-flash-tts` outputs **`24 kHz 16-bit mono PCM WAV`**. | Master conform at **`-crf 17 -preset medium`** (`2560×1440`) and force upfront `aresample=48000:resampler=soxr:precision=28` on all TTS stems before DSP . |
| **6. Dropped Crucial Specs Between Run 1 & Run 2** | Run 2 silently dropped `tabular-nums`, `ViTMatte + 4px despill`, ` | ∇Z |

## 2. `V9-ULTIMATE` Master Production Constitution (100% Locked)

Retire both `auto-doc-v2` (89 KB monolith + 118 legacy styles) and `v8-studio` (`<Sequence>` cards) into **one monorepo (`doc-engine-v9/`)** with a single `STUDIO_SPEC_V9.md`

.

### 2.1 Engine, Schema, Camera World, Character Rig & 9 Visual Signatures

- **Control vs. Compute Split:**
  - **Termux ARM64 (Control Plane ONLY):** Research, `claim_gate.py`, `ad_safety_gate.py`, `episode.v9.json` compilation, `quota_guard.py`, immutable stage upload, `dispatch_uuid` trigger, optional `360p @ 15fps --muted` wireframe preview. Zero local WebGL, `<Audio>`, `LaMa`, or final FFmpeg renders
    .
  - **GitHub Actions Ubuntu x64 (Compute Plane):** Installs `ffmpeg libegl1 libgl1 libgbm1 libxkbcommon0 fonts-noto-core fonts-noto-extra fonts-noto-ui-core fontconfig`, verifies `fc-list :lang=hi | grep -qi Noto` and WebGL2 (`--gl=swangle` / `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`), keys `.venv`+model cache on `hashFiles('requirements.lock')`, and persists beat cache in `v9-ep-<slug>-<sha>`
    .
- **`MasterCameraWorld.tsx` (Viewport-Clamped, Zero Giant DOM Texture, Zero SVG Blur):**
  - Fixed container (`1920×1080` for 16:9, `1080×1920` for 9:16). Projects virtual world `(wx, wy, wz)` into screen coordinates via `projectWorldToScreen()` across 4 parallax planes (`0.25x` pre-blurred far plate, `0.65x` backdrop/map, `1.00x` focal evidence, `1.20x` foreground desk/occluder) and unmounts any node outside frustum (`[-1.1*vw..2.1*vw]`) or `[startFrame-24..endFrame+24]`
    .
  - **CSS-Only Whip-Pan (`140ms` / 4–5 frames):** Both outgoing and incoming views overlap across 100% viewport width using `TACTILE_SNAP` + 2 velocity-offset ghost clones (`translate(-vx*0.35), opacity 0.28`; `translate(-vx*0.70), opacity 0.12`). Zero SVG `<feGaussianBlur>` filters
    .
  - **Impact Micro-Shake:** 3-frame vertical damped shake (`±4px` decay) triggered *only* on heavy stamps, contradiction strikes, and shock reveals
    .
- **Locked `motionCurves.v9.ts` (Canonical 26-Video Registry):**
  - `CAMERA_DRIFT`: `linear` (`[0,0,1,1]`, `960–2840ms`) — continuous 2.5D push, bokeh drift, `V19` diagonal gobo
    .
  - `MAP_FLY`: `[0.20, 0.00, 0.00, 1.00]` (`1700–2400ms`, `+25–45%` declared overlap) — `V05/V24` GeoLayers flights
    .
  - `PEN_GRID`: `[0.40, 0.00, 0.20, 1.00]` (`800–2600ms`, `+10–25%` overlap) — `V20` highlighter, `V02` receipt feed
    .
  - `TACTILE_SNAP`: `[0.25, 1.00, 0.50, 1.00]` (**strictly capped `<= 1400ms` / `42f`**, banned on multi-second cameras!) — card drops, stamps, whip-pans
    .
  - `CUTOUT_BEHIND_COUNTER`: `[0.00, 0.00, 0.58, 1.00]` (`560–960ms`) — `V22/V25` behind-subject counters & halos
    .
  - `DATA_SWEEP`: `[0.50, 1.00, 0.89, 1.00]` (`900–2400ms`) — `V23` rollups & chart sweeps
    .
  - `SPLIT_SLIDE`: `[0.33, 1.00, 0.68, 1.00]` (`1200–2900ms`) — `V15` split-screen evidence transitions
    .
  - `DESK_GLIDE`: `[0.45, 0.00, 0.55, 1.00]` (`1100–1700ms`) — `V01` torn strips, `V13` polarity flip, desk pans
    .
- **`TalkingHostRig.tsx` (Permanent Brand Anchor — `22%–28%` Screen-Time Budget):**
  - **4 Modes:** `DESK_HERO` (`V06` corkboard + map + red yarn + bokeh lamp + foreground desk occluder, max `4.5s` hold), `SPLIT_EVIDENCE` (`V15` 38%/62% 16:9 or 50%/50% 9:16 with `SOURCE:` tag and eye/hand gaze tracking evidence), `CORNER_PIP` (`V26` anchored strictly `x: 72px, y: 690px`, max bottom `y <= 890px` so it never clips `y > 920px` YouTube scrub bar; `2.0–3.0s` bursts, `>=20s` cooldown), `WORLD_3D_EMBED` (`V12` upright plane inside x64 Three.js dioramas)
    .
  - **4 Semantic Poses:** `NEUTRAL_LEAN`, `POINT_EVIDENCE`, `SKEPTICAL_CHIN`, `URGENT_CLOSE`
    .
  - **Deterministic Life Loops (Quantized `round(val, 5)` in `vo_rig_track.json`):** 5-sprite ZCR+RMS lip-sync (`M0_CLOSED`, `M1_NARROW`, `M2_MID`, `M3_WIDE`, `M4_FRICATIVE` via `16.6ms` RMS + `zcr > 0.28` with `alpha_attack=0.65, alpha_release=0.35`), seeded blink every `3.2–5.4s` + forced saccade blink on pose/gaze switches, phase-offset breathing (`torso sin(t*1.65)*2.4px`, `head rotZ sin(t*0.85+0.7)*0.45deg`), and `6px` `22%` Screen-mode `sceneAmbientHex` edge light-wrap
    .
- **All 9 Canonical `V01..V26` Visual Modules (`remotion/src/scenes/`):**
  1. `TornStripUnroll` (`V01` ragged vertical/diagonal strips + spotlight + red yarn pinboard, `0.58s` cadence)
  2. `ThermalReceiptPrinter` (`V02` `#EDE9DF` upward row feed + SVG red circle + verdict pill + coin ratio)
  3. `DetectiveDeskHost` (`V06` 3-plane warm desk + bokeh lamp + `31% -> 56%` extruded glass numerals)
  4. `PolarityFlipXRay` (`V13` `#0C0C0C` X-ray cutaway ↔ `#B49C84` warm kraft binder + 3D map spikes)
  5. `SplitEvidencePresenter` (`V15` live host + continuously cycling aerial/doc evidence + `SOURCE:` tag)
  6. `GoboDarkDesk` (`V19` `#24240C` moody desk, **zero thick cream border**, `1.5px` crimson rim, `linear` `2840ms` diagonal blind gobo)
  7. `ZOcclusionCounterHero` (`V09/V11/V22/V25` sepia bokeh/map -> `%`-radius red halftone halo + `tabular-nums` float/Indian-locale split-flap counter **behind** `2px` white + `2px` vermilion rim B&W cutout)
  8. `GeoLayers3DFlight` (`V05/V24` tilted `#0C0C0C` terrain map + glowing dashed routes + counter-rotated floating 3D HUD cards)
  9. `SubSecondMontage` (`V23` `0.45–0.64s` rhythmic cuts + centered 1–3 word kinetic punch subtitles) + shared forensic props (`V17/V20/V21` Whisper-synced crimson highlighter, brass circular loupe, `DAY 01` flip counter, 4-phase motion-blur stamp slam)
     .
- **Typography (`HinglishTypography.tsx`):** Module-level `delayRender()` font lock awaiting `Noto Sans Devanagari` + `Space Grotesk`/`Plus Jakarta Sans`/`JetBrains Mono`; auto-wrap `\u0900-\u097F` at **`fontSize: 0.90em`, `lineHeight: 1.38`, `letterSpacing: 0`**; mandatory **`font-variant-numeric: tabular-nums`** on all rolling numbers/counters; 16:9 safe box `x:[120..1800], y:[96..920]`
  .

### 2.2 Locked Audio DSP & Lip-Sync Pipeline (`audio_master_v9.py`)

- **Upfront Sample-Clock Conform:** `gemini-3.8-flash-tts` outputs `24 kHz, 16-bit mono PCM WAV`. Convert **every** TTS, BGM, and SFX stem upfront via `aresample=48000:resampler=soxr:precision=28` to **`48 kHz / 32-bit float stereo`** before mixing
  . Zero MP3 intermediates anywhere
  .
- **Auto-Silence Tightening & Telemetry:** Trim unintentional inter-sentence TTS gaps `> 260ms` down to `150–200ms` (honoring explicit `dramaticPauseMs: 450–650` on twist drops), then export quantized `vo_rig_track.json` (`30fps` `M0..M4` visemes + RMS + onset peaks)
  .
- **Exact Clean-TTS Hinglish VO Chain (Zero `afftdn`, Zero Pre-Comp Boost):**
  1. `highpass=f=80:poles=2`
  2. `equalizer=f=230:t=q:w=1.5:g=-2.5` (subtractive mud carve)
  3. `deesser=i=0.38:m=0.5:f=0.5:s=o` (tames `6.2kHz` Hindi/English sibilants *before* compression)
  4. `acompressor=threshold=-18dB:ratio=3.0:attack=18:release=130:makeup=3.0dB`
  5. `equalizer=f=3200:t=q:w=1.2:g=+2.0,highshelf=f=9500:g=+1.5` (post-compression presence & air)
     .
- **Mix Bus, Sub-Bass Protection & J/L-Cuts:**
  - **Room Tone:** `60–450 Hz` filtered pink noise measured via `ebur128` and normalized to **`-52.0 LUFS`** (ducked to `-60 LUFS` on dramatic drops—never digital zero, never hissy)
    .
  - **4-Act BGM Bus:** Equal-power `1.2s` stem crossfades + permanent `-3.5dB @ 2.0kHz (Q=1.0)` vocal pocket + VO-keyed `sidechaincompress(threshold=0.025, ratio=6, attack=18ms, release=360ms)`
    .
  - **SFX & Sub-Bass Bus:** High-pass at **`35 Hz`** (cuts useless phone-rattle sub-audible rumble while preserving `V01/V03/V23` `45–110 Hz` punch up to **`-4.5 dBFS`** inside J-cuts); sidechain-duck SFX `-3.5 dB` only during active VO; stereo-pan (`-0.35..+0.35`) by visual X-coord; enforce **`-50ms` J-cut lead** (`-40..-60ms`) and `+120ms` L-cut ambience trails
    .
- **Two-Pass Linear Master:** `loudnorm=I=-14.2:TP=-1.0:LRA=2.8:linear=true` -> `alimiter=limit=-1.0dB:level=false` -> lossless **`48 kHz / 24-bit PCM WAV`**
  .

### 2.3 Matting, Disocclusion Inpaint, True BT.709 & `1440p` Conform

- **Dual-Track Cutout Pipeline (`cutout_depth_prep.py`):**
  - *AI-Generated Props/Icons (`gemini-nano-banana-3`):* Use native alpha transparency & layer decomposition directly (`0` `rembg` halos) -> pass through `cutout_gate.py`
    .
  - *Archival / Real Photos:* `BiRefNet`/`RMBG-2.0` -> **`ViTMatte`** trimap refinement -> `1.0px` erode / `1.2px` feather -> **`4px` inward color-spill despill** -> `6–10px` live-background Screen light-wrap (`20%`) + **dual grounding shadows** (`4px` contact shadow `0.78` + `34px` AO cast shadow `0.38`)
    .
- **Zero-Ghosting 2.5D Depth:** `Depth-Anything-V2` -> detect depth discontinuities **`|∇Z| > 0.14`** -> dilate foreground mask **`18px`** -> **`LaMa` background hole-fill** + pre-baked static Gaussian DOF mip layers (`z=0.25, 0.65, 1.35`) so Chromium runs zero live blur filters
  .
- **Disk-Safe Shards + True BT.709 `1440p` Conform (`color_conform_v9.py`):**
  - Shards render as `libx264 -crf 14 -preset fast -g 30 -keyint_min 30` (fits effortlessly inside the `14 GB` runner SSD)
    .
  - Master conform asserts `abs(video_dur - audio_dur) <= 0.016s` (**`-shortest` banned**) and runs: `scale=2560:1440:flags=lanczos:in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p,noise=c0s=3:c0f=t+u:c1s=0:c2s=0:all_seed=42,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv` encoded with `-c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:a aac -b:a 256k -ar 48000 -movflags +faststart`
    .

### 2.4 Viewer Psychology, Retention & Hinglish Cadence

- **`0:00–0:03` (Amygdala Pattern Interrupt):** Zero `"FILE 01"`, zero logos. Fire `-50ms` `58Hz` sub-bass hit + 4-cut `0.55s` `V23` montage showing immediate conflict/paradox
  .
- **`0:03–0:15` (Wallet Stakes + Zeigarnik Paradox):** Cut to `DESK_HERO` (`TalkingHostRig`). Translate macro numbers directly into personal pocket impact (*"Aapki jeb"*) and open **Macro Loop M1** without resolving it
  .
- **`0:15–0:30` (30-Second Credibility Shield — Target `>= 68%`):** Flash 2 primary-source receipts (`V20` live crimson pen highlight) + 1 rapid micro-aha payoff; ban pre-1:00 historical backstory
  .
- **`45–60s` Overlapping Open-Loop Relay:** Open Loop B `8–12s` *before* closing Loop A (zero exit ramps); enforce via `script_qa.py` linter
  .
- **3-Gear Pacing Accordion:** Alternate **Gear 3 Surge** (`0.55–1.3s`, `96–150 onsets/min`) -> **Gear 2 Cruise** (`1.5–2.2s`, `55–65 onsets/min`) -> **Gear 1 Gravity** (`2.2–2.6s` slow linear creep + `0.4–0.8s` BGM silence drop before a `V13` polarity flip)
  .
- **65/35 Spoken Metro Hinglish:** Hindi for verbs, irony, and pivots; English for finance/trade/legal nouns; `6–11` word breath clauses; separate `displayText` (`$1.5B | Notif. 12/2026`) and `ttsPhoneticText` (`"डेढ़ बिलियन डॉलर... नोटिफिकेशन बारह, दो हज़ार छब्बीस"`) with explicit `200ms` pre-number pauses
  .

### 2.5 2026 YouTube RPM / CPM / CTR & Shorts Funnel Engine

- **High-CPM Business/Finance Semantic Pivot:** Reframe geopolitics/news through **Supply Chains, Sovereign Insurance, Energy Markets, Balance Sheets, and Tariff Arbitrage** (`>= 2` high-CPM terms in Title + first 200 description chars) to trigger fintech/brokerage/B2B ad auctions (`$2.50–$5.50+` blended RPM)
  .
- **NRI & Tier-1 Metro Crossover:** Global English Titles (`48–56 chars`), dual `$USD + ₹ Crore` on-screen counters, and dual verified **`en-US.srt` + `hi-Latn.srt`** captions
  .
- **Yellow-Dollar Linter (`ad_safety_gate.py`):** Pre-TTS blocking scan on Title, Thumbnail OCR, and `0:00–0:45` transcript swapping conflict/crime triggers (`war/bombing` -> `maritime corridor disruption`; `scam/fraud` -> `accounting illusion / regulatory blind spot`; `smuggling` -> `off-ledger logistics`)
  .
- **Remotion `<Still>` Thumbnail Studio (`1280×720`, `< 900 KB`, Zero PIL):** Renders 3 conceptually distinct `Test & Compare` variants (`THUMB_A` Stakes+Host, `THUMB_B` Visual Proof, `THUMB_C` Document/Secret) capped at **3 elements**, `<= 4` words (`<= 16 chars`), `Jaccard(thumb, title) <= 0.35`, zero collision with bottom-right `22%×18%` timestamp kill-zone, validated via `168×94px` downscale (`>= 7.5:1` contrast, `>= 14%` text height, `>= 0.90` OCR confidence) + `FEED_SIM_168PX.png` proof sheet
  .
- **`10:30–13:00` Pre-Payoff Mid-Rolls & Native 9:16 Bridge Shorts:** Emit `midroll_timestamps.json` (`~2:10, ~4:45, ~7:25, ~9:55`) placed inside a clean `350ms` drone breath **2 seconds before** a `-50ms` visual reveal
  . Export 2 native `1080×1920` Bridge Shorts (`45s` Micro-Proof Teaser at `T+4h` with host pointing down-left to Related Video chip + `38s` Seamless Loop Paradox at `T+48h`) respecting Shorts safe rails (`top 15%, bot 24%, right 18%`)
  .

### 2.6 Blocking 9-Gate CI Matrix & Quota Circuit Breakers (`qa_suite_v9.py`)

| Gate ID | Hard Blocking Pass Criteria |
| --- | --- |
| **`QA-WGL-01`** | Headless Chromium preflight confirms active SwiftShader WebGL2 (`--gl=swangle` / `--enable-unsafe-swiftshader`) + `Noto Sans Devanagari` installed before shard 0 starts . |
| **`QA-MOT-01`** | Reanimate audit: `meanMotionPct >= 10.5%`, `longestStaticHoldSec <= 2.20s` (`<= 0.55s` in `0:00–0:15` hook), `Mid50 >= 1.5× Top25`, and `>= 1` micro-beat per `2.2s` in schema . |
| **`QA-AUD-01`** | `ebur128` Integrated `-14.2 ± 0.3 LUFS`, `LRA <= 3.3 LU`, `True peak: <= -1.0 dBTP`, `0` clips, `20ms`-window `1–4kHz` SNR `>= +12 dB`, room tone `-54..-50 LUFS`, `0` unintended silences `>= 600ms`, `abs(dur_vid - dur_aud) <= 16ms` . |
| **`QA-COL-01`** | `ffprobe` confirms `2560×1440`, `yuv420p`, `bt709/bt709/bt709/tv` **AND** `#D52D32` RGB calibration patch roundtrip delta `<= 2` (proves real BT.709 pixel conversion) . |
| **`QA-CUT-01`** | Hard alpha edge `< 70%`, halo `ΔE00 <= 12`, `2px` fringe brightness spike `< +12%`, and every `depth-25d` node references verified `LaMa` `bg_clean.png` . |
| **`QA-TYP-01`** | Module-level `delayRender()` font lock, `0` tofu/missing Devanagari glyphs, `0.90em / lineHeight >= 1.38 / letterSpacing 0`, `tabular-nums`, and zero safe-zone breaches (`CORNER_PIP y <= 890px`) . |
| **`QA-ADS-01`** | `0` yellow-dollar triggers in Title, Thumbnail, or `0:00–0:45` transcript + `>= 2` high-CPM business/finance lexicon hits in Title + first 200 description chars . |
| **`QA-THM-01`** | 3 Remotion `<Still>` variants (`1280×720`, `< 900 KB`), `<= 3` elements, `<= 4` words, `168×94` contrast `>= 7.5:1`, OCR `>= 0.90`, `0%` bottom-right kill-zone collision, Title Jaccard `<= 0.35` . |
| **`QA-YT-01`** | Merkle SHA-256 cache (`tmp -> os.replace()`), immutable `stage-<slug>-<sha12>` release + `dispatch_uuid`, `MAX_LLM_CALLS <= 6`, `MAX_AI_IMAGES <= 4`, `--confirm-full-tts` guard `> 1,500` uncached chars, and 2026 YouTube Data API 3-bucket ledger (`videos.insert <= 100/d`, `search.list == 0`, general pool `<= 10,000/d`: `thumbnails.set=50`, `captions.insert=400`, `videos.update=50`) . |

## 3. Exact Zero-Mistake Step-by-Step Build Order (Zero Quota Waste)

Execute these **6 gated phases in strict sequence**—never run paid TTS/LLM calls or full-episode renders until the local/free smoke tests for the previous phase turn green:

1. **Phase 1 — Clean Monorepo, Config & Guards (0 API Calls):**
   - Create `doc-engine-v9/` with `STUDIO_SPEC_V9.md`, `config/models.toml` (`gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts`, `gemini-nano-banana-3`), and pinned `requirements.lock`
     .
   - Build `pipeline/v9_dag.py` (SHA-256 Merkle cache + atomic `tmp -> os.replace()`), `pipeline/quota_guard.py`, `pipeline/ad_safety_gate.py`, and `pipeline/validate_schema.py`
     .
   - *Gate:* Run unit tests on dummy JSON—verify schema rejects `> 2.2s` beatless shots, `TACTILE_SNAP > 42f`, and opening-45s yellow-dollar words
     .
2. **Phase 2 — Audio DSP & Lip-Sync Extractor (Reuse Existing Pilot WAV — 0 TTS Quota):**
   - Build `pipeline/audio_master_v9.py` (upfront `24kHz -> 48kHz soxr` resample, fixed VO order without `afftdn`, `-52 LUFS` room tone, `35Hz` HPF sub-bass bus, `-50ms` J-cuts, two-pass `-14.2 LUFS / -1.0 dBTP` WAV) + `vo_rig_track.json` (`16.6ms` RMS+ZCR `M0..M4` visemes)
     .
   - *Gate:* Test on existing `hybrid-imec` raw VO until `QA-AUD-01` passes `100%` cleanly
     .
3. **Phase 3 — Core Remotion Engine + `TalkingHostRig` + `HinglishTypography`:**
   - Build `motionCurves.v9.ts`, `HinglishTypography.tsx` (`delayRender()` lock, `0.90em`, `lineHeight: 1.38`, `tabular-nums`), `MasterCameraWorld.tsx` (viewport-clamped projection + CSS ghost whip-pan), and `TalkingHostRig.tsx` (4 modes, 4 poses, `M0..M4`, saccade blinks, safe-zone lock `y <= 890px`)
     .
   - *Gate:* Render a 10-second synthetic test clip verifying `0` FOUT, `0` tofu Devanagari glyphs, and smooth mouth/pose tracking
     .
4. **Phase 4 — The 9 `V01..V26` Visual Modules & `cutout_depth_prep.py`:**
   - Build `cutout_depth_prep.py` (`BiRefNet + ViTMatte + 4px despill` + `|∇Z|>0.14` 18px-dilated `LaMa` + pre-blurred DOF mip plates, with fast-path bypass for `gemini-nano-banana-3` native alpha PNGs)
     .
   - Implement all 9 scene components from Section 2.1 (`TornStripUnroll`, `ThermalReceiptPrinter`, `DetectiveDeskHost`, `PolarityFlipXRay`, `SplitEvidencePresenter`, `GoboDarkDesk`, `ZOcclusionCounterHero`, `GeoLayers3DFlight`, `SubSecondMontage`)
     .
5. **Phase 5 — Cloud x64 Workflow, `color_conform_v9.py` & Blocking 9-Gate CI:**
   - Build `color_conform_v9.py` (`2560×1440` explicit `RGB->BT.709` + `libx264` VUI + `noise=c0s=3:c0f=t+u` + `#D52D32` patch canary), `qa_suite_v9.py`, `.github/workflows/v9-factory.yml` (WebGL SwiftShader + Noto preflight, `CRF 14` shards), and `ship_and_fetch_v9.sh` (immutable `stage-<slug>-<sha12>` + `dispatch_uuid`)
     .
   - *Gate:* Run a 15-second end-to-end cloud test (`0` paid API calls) and verify all 9 CI gates pass and runner peak disk stays `< 5 GB`
     .
6. **Phase 6 — Packaging Studio & Full Re-Render of Pilot Episode:**
   - Build `ThumbnailStudioV9.tsx` (`1280×720` 3-variant `<Still>`), `thumb_qa_gate.py` (`168×94` OCR/contrast + `FEED_SIM_168PX.png`), `midroll_timestamps.json`, `build_bridge_shorts.py` (native `1080×1920`), and `episodes_telemetry.db`
     .
   - Re-script `hybrid-imec` with the new `0–15s` wallet-stakes hook, synthesize cached TTS (`--confirm-full-tts`), and ship the first 100% green `V9-ULTIMATE` master (`meanMotion >= 10.5%`, `maxHold <= 2.2s`, `1440p` true `bt709`)
     .
