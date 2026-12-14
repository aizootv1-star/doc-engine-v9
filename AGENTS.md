# `doc-engine-v9` — Master Agent Constitution (`AGENTS.md`)

**Workspace Root:** `/data/user/0/ai.antigem/files/home/doc-engine-v9`
**Single Source of Truth:** Read [STUDIO_SPEC_V9.md](STUDIO_SPEC_V9.md) and `.agents/skills/documentary-master-26/SKILL.md`.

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
