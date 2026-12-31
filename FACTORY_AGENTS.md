# `FACTORY_AGENTS.md` — Unified 5-Stage Production Team Handbook (`doc-engine-v9`)

> Consolidates `agents/01..05_*.md` + Deepesh `CREATIVE_DIRECTOR.md` / `COMPULSORY_ASSET_DENSITY_STANDARD.md` / `CRIME_DOCUMENTARY_STANDARD.md` + `youtube-automation/skills/` (7 SEO/Thumbnail/Upload guides) into **one sequential contract**.
> **MANDATORY PRE-READ:** Also read `config/USER_VIDEO_PLAYBOOK.json` (user video-type recipes, skips, audio/glass/3D laws & zero-manual-CLI pipeline), `config/TASTE_VERDICTS.jsonl` (user likes/rejects/bans), and run `python3 factory.py bug-hunt --strict` (live `config/BUG_HUNTER_RULES.json` + `ruff` + `oxlint`) BEFORE every push/render. Whenever a bug is fixed, auto-run `python3 factory.py learn`.
>
> **TEAM ARCHITECTURE (`v10.3`, `L100`–`L109`):** Mind = Gemini App `Neon High` (built-in Google Search, NO Google AI Mode, picks styles from `config/style_picker_manifest.json` + controls film-grade/lens/lighting via `mindPlan.cinemaSpec` in `plan/brain_handoff.v1.json`); Harness = Antigravity (8 accounts: `python3 factory.py handoff ...`, `cinema-qa`, `prep-cloud.yml`, `bug-hunt`, CI, Colab T4 `10_nvidia.json` 5-pass `src/runtime/*` stack).
> - **Single Spine Orchestrator (`v10.2`):** When `plan/brain_handoff.v1.json` exists, `pipeline/brain_handoff_v9.py` owns `vision_board.json`, `shot_plan.json`, `episode.v9.json` (`userApprovedLock: true`), and `render_plan.json`; legacy heuristic directors are bypassed. Zero heavy TTS/DSP/ML/render on Termux phone (`prep-cloud.yml` + `ep-relay-<slug>-<uuid>` GH Release relay).
> - **Cryptographic Anti-Laziness Lock:** mint `plan/render_ticket.json` via `python3 factory.py ticket mint --episode-dir <dir>` before full MP4 renders (`GATE-10`, `--require-ticket`, and `cloud/colab_threejs_runner.py --ticket` hard-refuse exit `42` on missing/tampered/drifted plans, `<4` worlds/`20s+`, `hormozi_pop`, or `ai_video_allowed != false`).
> - **Unified Cinema Runtime:** `src/runtime/stage_engine.js` (runtime kill-switches, `ImmutableHarfBuzzCaptionLayer` `letterSpacing="0px"` decoupled alpha `>=0.95`, 4-subframe Halton motion blur + Linear-HDR AgX/grain), `createDepthRaymarch2LayerMaterial` (`THREE.GLSL3`, `gl_FragDepth`, RG16 depth), `cutout_depth_prep.py` (CUDA ONNX, RG16, 37× NumPy `_fast_dilate`, `extract_plate_lighting`), `ctOrganicTissueKit.ts` (SSS + `createRibcageGlassCageMaterial`), Apache-2.0 `SajayR/omniasr-ctc-300m-forced-aligner` (native Devanagari, NO `--romanize`, `--star_frequency edges`), and 4× oversampled `192kHz` `alimiter=0.84:level=disabled` true-peak mastering (`<= -1.0 dBTP`).
>
> **PERMANENT ANTI-BOX / ANTI-CARTOON / NO-BLENDER / NO-AI-VIDEO LAWS (`L095`–`L099`):**
> - **ZERO boxed HUD cards, stat pills, opaque caption boxes, `hormozi_pop` boxes, or plastic `CapsuleGeometry` toy humans.** Use bare HarfBuzz-shaped floating text with soft radial shadow, thin hairline pointers, and diegetic screens (live waveforms painted INSIDE real blank monitor bezels with generous edge margins).
> - **ZERO single-void spinning:** run `python3 factory.py vision-board build` & `validate` (`v3`: `>= 4` distinct worlds per `20s+`, max `2` consecutive identical worlds, `NOUN_WORLD_RULES` coverage) BEFORE coding, and validate finished MP4s with `python3 factory.py reel-gate --mode hybrid_imax_no_ai` (`structDiv >= 0.48`, `distinctActs >= 4/8`, `relMotionPct >= 16%`).
> - **ZERO blobby raw CT organ hero close-ups:** smoothed CT heart/organ blobs (`s0690_heart_engine.glb`) look like pink potatoes next to photoreal plates. Use **`s0690_ribcage_engine.glb`** as a translucent 3D architectural glass cage paired with **sharp feathered photoreal macro organ plates + systolic squeeze** (verified winner: `heart_30s_imax_hybrid.mp4`, `sdiv=0.665, acts=6/8, rel=24.0%, p90=26.61`).
> - **ZERO Blender & ZERO AI video:** route fast hybrid 2.5D+3D (`--capture screenshot` for DOM HarfBuzz Devanagari + Canvas2D + WebGL2 alpha) to Colab T4 `cloud/colab_threejs_runner.py` (`10_nvidia.json` EGL, `~132–229 ms/f`, chunked 1 MB upload / 3 MB download on mobile). Always keep captions `>= 0.85` opacity across short cross-dissolves so text never looks dim mid-transition.

---

## Stage 1 — Research & Claim Verification (`Agent 01`)
1. **Pass 1 (`search_web` before drafting):** Collect primary filings, official stats, dates, real URLs (`YYYY-MM-DD`) in `claim_ledger.json` (zero `example.org` placeholders).
2. **Pass 2 (`search_web` after drafting):** Independently cross-check every number, %, date, and causal link; set `"crossVerified": true` and run `python3 pipeline/claim_gate.py --strict`.
3. Extract: **THE ONE NUMBER**, popular myth vs primary filing contradiction, personal wallet/life impact, dual-currency (`₹` / `$`), tag each `"fact" | "reported" | "alleged"`.

## Stage 2 — Retention Psychology & Spoken Hinglish Script (`Agent 02`)
1. **0:00–0:15 3-Stage Hook (or 0:00–0:04 for Reels/Shorts):** Open mid-contradiction with relatable viewer stakes (`"Tu abhi ye reel dekh raha hai..."`), zero intros/logos/banned clichés.
2. **Variable Pacing:** Hook beats `0.5–1.5s` micro-cuts; body beats `<= 4.5s`; spoken rhythm matched tightly to target length (`~2.55 wps` Hinglish, `~2.75 wps` EN).
3. **Zero Unillustrated Words (Deepesh V3):** Every key noun, number, metaphor, and twist must map to an active visual cue (3–5 coordinated layers — backdrop + hero + evidence/prop + typography badge + ambient motion).

## Stage 3 — Unified Style, Camera, Variety & 4-Pass Direction (`Agent 03` + Deepesh V3 + `director`)
1. **Select from FULL Catalog (`pipeline/factory_director.py` + `config/SKILL_PACK_MAP.json`):** Never default to `TornStripUnroll` or a 10-style subset. Query ALL `1,087` styles (`132` `explainer-video`, `630` `cpp-3d`, `62` `3d-animator`, `9` Deepesh, `26` Remotion/`img2threejs`, `152` `video-shotcraft`, `27` PBR priors, `29` HeyGen `hyperframes`, `20` MIT `skillry-motion`) plus `42` Power Pack pins & `8` domain packs (`local_skill_rag.py --pack`).
2. **Deepesh V3 Motif Budgets (`vendor/deepesh/variety.py`):**
   - Rubber stamp (slam + shake): **max `2` / video**, `>= 3` scenes apart
   - Seal: **max `1`** · Tape/Scrawl/Tab: **max `3`** each · Burst doodle / Circle accent: **max `2`** each
   - Never repeat the same keyword box `2×` in a row, never repeat the same entrance `3×` in a row, never stack identical modules back-to-back.
3. **Strict 4-Pass Direction (`pipeline/director_4pass_v9.py`, MUST score `>= 8/10` per-beat):**
   - **Movement:** zero unmotivated `LINEAR_TICK`; anticipation + follow-through; volume-preserving squash/stretch; idle life `1–3%`.
   - **Light:** 1 focal point/beat (rest `>= 30%` darker), consistent key + rim + soft pool, 3 depth layers, core-only glow, `blenderPostFx.ts` (`N8AO + Bloom + DOF + AgX`) on hero 3D.
   - **Camera:** **real >= 2 intentional camera modes** (not just curve swaps!), push-in tension / punch-in hit, bg parallax `20–40%`, **1 cohesive transition style per video** (+ max 1 twist accent), safe zones respected.
   - **Sound:** hit cues on EVERY major entrance/impact/reveal (`±1f`) from `config/audio_bank_catalog.json` (`274` curated SFX/music — `assets/audio_mit/` auto-preferred) or `sfx_synth_v9.py`; `-20..-24 dB` ducked bed + 1-beat silence before climax.
4. **Stills-First Per-World Mandatory Gate (`L081`/`L098`/`L099`):** Generate `1` hero still per distinct world (`colab_threejs_runner.py --mode stills-multi --stills ...` or `stills_only=true`) and visually inspect ALL stills (`read_file`) for ghost cutouts, bezel text clipping, smooth CT blobs, boxed UI, plastic humans, or mid-dissolve dim captions BEFORE ANY full MP4 render.

## Stage 4 — YouTube Packaging, SEO, Thumbnails & MeiGen (`Agent 04` + `youtube-automation`)
1. **CTR + Watch-Time-Share (`pipeline/youtube_seo_bridge.py` + `package_youtube_v9.py`):** Generate 3 title angles (curiosity gap, contradiction, wallet-stakes), high-RPM keyword tags, pinned comment hook, bilingual `hi-Latn.srt` & `en-US.srt`.
2. **Thumbnails (`ThumbnailStudioV9.tsx` + `vendor/youtube_auto/scripts/analyze_thumbnail.py`):** `1280×720 < 900 KB`, high contrast, `<= 4` bold words, readable at `168×94` mobile thumbnail size; MeiGen taxonomy (`vendor/youtube_auto/data/meigen-blueprint-taxonomy.json`) supplies compositional blueprints when generating fresh plates.
3. **Mid-Rolls & Safety:** Run `ad_safety_gate.py`; natural-breakpoint mid-rolls (`>= 90s`, `>= 120s` apart, `>= 500ms` audio reset); 2 transformative `9:16` Bridge Shorts per long video.
4. **3-Bucket Quota Guard (`quota_guard.py`):** `videos.insert <= 100/d`, `search.list <= 100/d`, general `<= 10,000/d`.

## Stage 5 — Zero-Quota Browser Autopilot (`Agent 05`)
- Max `2–3` light tabs via `browser_mcp`; `block: ["media","trackers"]` on text research tabs (`google.com/search?udm=50` Carbon/Hydrogen, `gemini.google.com/app` mobile); keep `flow.google.com` unblocked for images only (`--max-hero-videos 0`).
- Never bypass CAPTCHAs, Turnstile, or logins — hand off immediately to the user.
- Ingest via `pipeline/bridge_import.py --verify` + `pipeline/flow_manifest.py ingest` + `cutout_gate.py --despill` + `cutout_depth_prep.py`.
