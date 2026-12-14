# `GEMINI.md` — Execution Pointer

Follow [STUDIO_SPEC_V9.md](STUDIO_SPEC_V9.md) and [AGENTS.md](AGENTS.md) as the sole source of truth for `doc-engine-v9`.
Keep browser automation light (`agents/05_BROWSER_AUTOPILOT_SOP.md`), respect `config/models.toml` (`gemini-3.8-flash-tts`, `gemini-nano-banana-2.1`), enforce `pipeline/validate_schema.py` + `pipeline/ad_safety_gate.py` before paid synthesis, and never run heavy Chromium renders on Termux ARM64.
