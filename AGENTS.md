# `doc-engine-v9` — Master Agent Constitution (`AGENTS.md`)

**Workspace Root:** `/data/user/0/ai.antigem/files/home/doc-engine-v9`
**Single Source of Truth:** Read [STUDIO_SPEC_V9.md](STUDIO_SPEC_V9.md), `.agents/skills/remotion-best-practices/SKILL.md`, and `.agents/skills/documentary-master-26/SKILL.md`.

## Mandatory Rules for Every AI Agent Working Here
1. **Zero Card-Deck Slop:** NEVER build flat multi-second static slide boxes or sequential `<Sequence>` cards without `MasterCameraWorld` + sub-beats (`<= 2.20s` hold, `>= 10.5%` motion).
2. **Respect Model Registry:** Always read model IDs from `config/models.toml` (`gemini-3.8-flash-tts`, `gemini-nano-banana-2.1`, `gemini-3.8-flash`). Never invent unverified endpoints.
3. **Never Run Heavy Renders on Phone:** On Termux ARM64, only run Python tests, schema/safety/audio gates, SHA-256 DAG dry-runs, and `tsc --noEmit`. Full 1080p/1440p Remotion renders & LaMa/ViTMatte run on Cloud x64 (`.github/workflows/v9-factory.yml`).
4. **Role Specialists (`agents/`):**
   - Research & Claims -> [agents/01_RESEARCH_FACT_AGENT.md](agents/01_RESEARCH_FACT_AGENT.md)
   - Psychology & Script -> [agents/02_PSYCHOLOGY_SHOWRUNNER_WRITER.md](agents/02_PSYCHOLOGY_SHOWRUNNER_WRITER.md)
   - Camera & Visual Direction -> [agents/03_DIRECTOR_CINEMATOGRAPHER.md](agents/03_DIRECTOR_CINEMATOGRAPHER.md)
   - YouTube RPM/CTR/Funnel -> [agents/04_YOUTUBE_PACKAGING_STRATEGIST.md](agents/04_YOUTUBE_PACKAGING_STRATEGIST.md)
   - Browser Zero-Waste Autopilot -> [agents/05_BROWSER_AUTOPILOT_SOP.md](agents/05_BROWSER_AUTOPILOT_SOP.md)
5. **Quota Circuit Breakers:** Enforce `pipeline/quota_guard.py` + `pipeline/v9_dag.py` before any LLM, TTS, Image, or YouTube API call.
6. **Zero Legacy Pollution:** Never re-import V7 `PRAMAN REKHA` `cloud_preprocess.py` sticker logic, PIL Devanagari drawing, `afftdn` on clean TTS, or mutable `media-stage` releases.
7. **2-Pass Web-Search Script Lock:** Always run `search_web` before drafting AND a second independent `search_web` cross-check after drafting, setting `"crossVerified": true` on `claim_ledger.json` and verifying with `python3 pipeline/claim_gate.py --strict`.
8. **Omni-Video Multi-Channel Stack (Zero Blender):**
   - Check system, `11` Channel DNA themes (incl. `medical_zach_3d`), 5 `.cube` LUTs, and skills via `pnpm doctor -- --compact` (`pipeline/doctor_v9.py`).
   - Route scripts/briefs/raw-footage via `pipeline/omni_director_v9.py` (`--niche auto|...`, Channel DNA `config/channels/*.json` with strict `allowedModules`/`bannedModules`/`allowedEngines`, `pipeline/design_dna.py`) across `remotion-v9` (`24` modules incl. `AnatomyXRay3D`, `ChartDataRaceStage`, `CodeIdeStage`, `DepthParallaxMesh3D`, `TerrainMap3D`, `StudioHero3D`, `CanvasGenerativeStage`, `SplitTalkingHead`, `LottieRiveStage`, `20` curves, `cineLensPresets`), `explainer-video` (`132` styles), `cpp-3d` (`630` C++20 styles), `manim-ce`, `claude-draw` (animated CPU bridge `pipeline/cpu_art_bridge.py`), `codefilm-webgl` (`cloud/webgpu_three_runner.mjs`), `earshot` (`earshot_bridge.py`), `effectcraft`, `mitsuba-3` / `three-pathtracer`, `jolteon` / `sculta-bonedry`, `ltx-video`, `raw-edl` (`pipeline/auto_nle_v9.py` + FCPXML), and `vork`.
   - 3D Anatomy assets (`cloud/anatomy_fetcher.py`): `@nirmitee/human-body` (`BodyParts3D` + `HuBMAP` CC BY 4.0) default commercial-safe; `yihalem123/Human-Organ3D` optional cloud cache when requested.
   - Run 0-token `pipeline/preflight_v9.py --strict` (spec/content/cost/rights), apply `assets/luts/*.cube` or `pipeline/ffmpeg_grade_presets.py` (16 FFmpeg looks), and verify `pipeline/look_qa_v9.py` (`>3` black/flat frames = FAIL).
   - Enforce **Strict Atomic Colab -> GitHub Release Barrier**: `cloud/colab_v9_gpu.ipynb` + `cloud/colab_worker.py` execute GPU tasks (`Hunyuan3D-2`, `MapAnything`, `LTX-Video`, `Mitsuba-3`, `three-pathtracer`, `vork`), verify SHA-256, publish `gpu_manifest_DONE.json` LAST, and only THEN trigger `.github/workflows/v9-factory.yml` (`20` shards). `.github/workflows/ci-verify.yml` auto-verifies `main` on every push.
9. **Low-Token Vault & DAG-First Efficiency:** `~/.agents/skills/` stays pinned to ~13 core skills (`1659` tokens/turn) while `249` cached skills/recipes/templates load on demand via `python3 pipeline/skill_vault_v9.py --route/--get/--ref`. Prefer `--compact` (`-q`) on `doctor_v9.py`, `qa_suite_v9.py`, and `run_episode_v9.py`, and draft long scripts with `v9_draft.py --script ... --auto-direct`.
10. **Smart Multi-Channel Intake & Mandatory Storyboard Gate:** Read [FACTORY_INDEX.md](FACTORY_INDEX.md) + [config/factory_manifest.json](config/factory_manifest.json) first. If unspecified, ask **Channel (`main` multi-niche vs specialist)**, **Language (`hinglish`/`hi`/`en`)**, and **Platforms (`youtube_long`/`youtube_shorts`/`instagram_reels`/`facebook_reels`)**. Always run `python3 pipeline/storyboard_planner_v9.py --episode ... --strict` and show `plan/storyboard_sheet.png` for user approval before TTS/Cloud renders.
