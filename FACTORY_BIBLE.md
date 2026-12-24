# `FACTORY_BIBLE.md` — Single Source of Truth (`doc-engine-v9` Unified YouTube Factory)

> Replaces fragmented guidance across `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `STUDIO_SPEC_V9.md`, and `FACTORY_INDEX.md`.
> Read **ONLY this file** (+ [FACTORY_AGENTS.md](FACTORY_AGENTS.md) when executing a stage, and [config/CODE_BIBLE_CHECKLIST.md](config/CODE_BIBLE_CHECKLIST.md) for 3D direction).

---

## 1. Golden Command (Zero Shortcuts, Zero Scratch Bypass)
Every episode runs through **`python3 factory.py`**:
- `python3 factory.py status` — live health, vendor core, catalog counts, lessons ledger, active pinned tokens
- `python3 factory.py index` — rebuild full multi-engine style catalog (`132` explainer + `630` cpp-3d + `62` 3d-animator + `9` Deepesh + `24` Remotion + `2` img2threejs + `124` shotcraft + `109` talkcraft)
- `python3 factory.py lessons` — verify all `15+` permanent anti-amnesia regression guards (`config/LESSONS_LEDGER.json`)
- `python3 factory.py plan --slug <slug> --channel main|<niche> --script <file> --lang hinglish|hi|en --platforms youtube_shorts|youtube_long|instagram_reels|facebook_reels` — full catalog style matching + variable pacing + cohesive transition + strict 4-pass Director Sheet + Deepesh `variety.py` audit + storyboard sheet
- `python3 factory.py audit --episode episodes/<slug>/episode.v9.json [--mp4 <file>] [--require-stills-receipt]` — unbypassable `factory_gate.py` (schema, claims, ad-safety, lessons ledger, equirect check, strict 4-pass, 7-gate empirical QA wall)
- `python3 factory.py package --episode episodes/<slug>/episode.v9.json` — YouTube SEO + MeiGen thumbnail blueprints + bilingual SRTs + mid-rolls

## 2. Hard Architecture Laws (Non-Negotiable)
1. **Single Home (`doc-engine-v9`):** All video production lives inside `/data/user/0/ai.antigem/files/home/doc-engine-v9`. Originals in `~/.antigem/uploads/`, `~/extensions/*`, and unrelated projects remain untouched.
2. **Phone = Brain, Cloud = Muscle:** On Termux ARM64 run Python planning, audio mastering, `tsc --noEmit`, unit tests, and PIL storyboard previews ONLY. Full Chromium/FFmpeg renders run on GitHub Cloud (`.github/workflows/factory-render.yml`, `v9-factory.yml`, `proof3d-stills.yml`) or Colab/Kaggle GPU (`cloud/colab_worker.py`, `cloud/kaggle_v9_gpu.py`).
3. **Pure-Code Core Is Vendored (`./vendor/`, ~3 MB):** No more `SKIP_HOST_DEP` excuses! `director`, `OpenMontage/lib`, `3d-animator/kit`, `img2threejs` (`stage4_review` + `27` PBR priors), `huashu film_gate`, `codefilm verify_film`, `earshot/real-sound`, `motion-design`, `iart layout-check`, `explainer readcheck`, Deepesh `variety.py`/`shot_lint.py`/`dedupe_guard.py`/`CATALOG.tsv`, and `youtube-automation` scripts live inside `./vendor/`. Heavy style packs (`explainer-video`, `cpp-3d-styles`, `video-shotcraft`) sync deterministically via `scripts/sync_cloud_engines.sh`.
4. **Zero Silent Fallbacks & Zero AI Video Diffusion:** `ltx-video`, `vork`, `sculta-bonedry`, `jolteon`, `effectcraft`, `filmcraft`, `earshot-cli`, `claude-draw` are strictly `unavailable` until their real binaries exist. Zero Blender. Never silently substitute `manim_runner.py` or CSS flashes for real GLSL/3D engines.
5. **Exact Pins:** `"three": "0.187.0"` exact (`postprocessing@6.39.6` requires `< 0.188.0`). Active pinned skills `<= 2,000` tokens/turn. Use `$TMPDIR`, never `/tmp`.
6. **Zero Scratch Bypass:** Never write a one-off primitive TSX video composition bypassing real engines, `factory_director.py`, `factory_gate.py`, or stills-first visual approval.

## 3. Unified Visual, Style, Editing & Camera Laws
- **Neutral Script-Driven Main Channel (`config/channels/main.json`):** `main` unlocks ALL `24` Remotion modules + ALL catalog engines dynamically from the script (`omni-neutral-16x9`). `praman-rekha` (80% mineral paper `#F2EDE2..#FBF8F0` + 20% `#111215` + `#C8321A`) is ONE selectable style when a script calls for dossiers/receipts — NEVER forced by default.
- **Full-Catalog Style Matching & 4-Axis Decision Engine (`config/style_catalog_index.json` + `config/STYLE_DECISION_MATRIX.json` + `pipeline/style_decision_engine.py`):**
  Score beats across ALL `1,038` styles (`132` `explainer-video`, `630` `cpp-3d`, `62` `3d-animator-look`, `9` `deepesh-style`, `26` `remotion-v9`/`img2threejs`, `152` `video-shotcraft`, `27` `img2threejs-pbr`) using:
  1. **Channel DNA (`12` channels)** → preferred engine pools, primary transition, LUT
  2. **Narrative Act (`ACT1_HOOK`..`ACT5_ECHO`)** → hook micro-cut vs stakes vs mechanism vs climax polarity twist vs seamless loop
  3. **Domain & Semantic Match** → `ocean_subsea_geo`, `tech_ai_code`, `finance_business_scale`, `medical_anatomy_physics`, `crime_mystery_history`, `product_phone_hardware`
  4. **Anti-Slop Diversity Penalty** → blocks repeats, ABAB ping-pong, unavailable stubs; logs `whyChosen` + `pbrMaterialHints` + `animatorLook` on every beat!
  - Quick test anytime: `python3 factory.py decide "<beat text>" --channel main --act ACT3_LOOP`
- **Pacing & Asset Density (Deepesh V3 + Director + Documentary Master 26):**
  - Hook `0:00–0:06`: rapid micro-cuts (`0.5–1.5s`), mid-contradiction open, zero `"did you know" / "in this video" / "like aur subscribe"`.
  - Body rhythm: fresh visual event every **`1.0–1.5s`** (new asset, prop, camera push, chart tick, or cutaway — never dead holds `> 2.20s` when `hostMode == "NONE"`).
  - **One cohesive transition family per video** (max 1 deliberate climax/polarity twist accent) — zero random cycling!
  - Target duration matches script tightly (don't stretch a 35s Reel to 52s without splitting/trimming).
- **Real 3D Craft & Lighting:** Use real PBR maps + `PhysicalWorld3D` / `RealisticStage3D` / `blenderPostFx.ts` (`N8AO` + selective `Bloom` + `DOF` + `AgX`), `img2threejs` measured PBR (`src/core/img2threejsMaterials.ts`), SwANGLE-safe Fresnel glass (`createGlassRefractionMaterial`), and `check-equirect` on every sphere map.
- **Devanagari & Captions:** Scale Devanagari `0.90em`, `letterSpacing: 0`, NO `uppercase`, body `lineHeight >= 1.38`, `tabular-nums`. High-contrast dark pill scrim + `#FACC15` keyword pop (NO `#2E7CF6` Figma boxes!). Safe bottom margin: `>= 260px` YT Shorts, `>= 320px` IG Reels, `>= 300px` FB Reels.

## 4. Audio, Real Curated Bank & Models (`config/models.toml`)
- **Official Models:** LLM `gemini-3.8-flash`, TTS `gemini-3.8-flash-tts` (`Enceladus`, 8-key rotation in `.env` — never print keys!), Image `gemini-nano-banana-2.1` + `gemini-3-pro-image`.
- **Audio DSP:** `24kHz -> 48kHz soxr` upfront -> **zero `afftdn`** -> `-52 LUFS` room tone -> J-cut `-50ms` / L-cut `+120ms` -> `-14.2 ± 0.3 LUFS`, `-1.8 dBFS` pre-AAC limiter (`alimiter=limit=0.72`).
- **Curated Audio Bank (`config/audio_bank_catalog.json`):** `232` curated SFX & music entries from Deepesh (`121` whooshes, `26` UI, `23` clicks, `23` risers, `18` pops, `12` camera shutters, `9` music beds — marked `user-provided`, verify commercial rights or use copyright-free `pipeline/sfx_synth_v9.py` fallback).

## 5. Persistent Memory (`config/LESSONS_LEDGER.json`)
Every real bug/feedback discovered gets added to `config/LESSONS_LEDGER.json` with an automated check executed inside `factory_gate.py` and `tests/test_v9_suite.py` — **so lessons survive every chat reset forever.**
