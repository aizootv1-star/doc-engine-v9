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
8. **5-Engine Hybrid & GSAP/3D Stack:**
   - Check system & episode readiness via `pnpm doctor -- --compact` (`pipeline/doctor_v9.py`).
   - Route episodes via `pipeline/hybrid_director_v9.py` (`auto` | `mix` | `hybrid` | `full-blender`) across `remotion-v9` (incl. deterministic `@remotion/gsap` `GsapMotionStage`), `explainer-video` (`132` styles), `cpp-3d` (`630` C++20 styles), `blender` (Cycles + `Poly Haven CC0` HDRI/PBR + optional `Hunyuan3D-2mini` / `MapAnything Apache`), and conditional `vork` (L4+; T4 falls back to Blender).
   - Ship heavy renders exclusively to Cloud (`scripts/kaggle_push_v9.sh` `2x T4` with `watchdog_v9.py`, `cloud/colab_v9_gpu.ipynb`, or `scripts/ship_and_fetch_v9.sh` on Public GitHub Actions 20-shard matrix).
9. **Low-Token & DAG-First Efficiency:** Always prefer `--compact` (`-q`) on `doctor_v9.py`, `qa_suite_v9.py`, and `run_episode_v9.py`; draft long episodes from compact tagged `.txt` scripts via `v9_draft.py --script ... --auto-direct` (`$0` API tokens, parses `[ACT:1..5]` / `[CHEKHOV_*]` / `[BGM_DROP_MS:...]`) instead of emitting giant raw JSON in LLM output; let `V9DagRunner` skip unchanged stages (no blind `--force`).
