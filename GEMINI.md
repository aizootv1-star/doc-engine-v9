# `GEMINI.md` — Execution Pointer

Follow [STUDIO_SPEC_V9.md](STUDIO_SPEC_V9.md) and [AGENTS.md](AGENTS.md) as the sole source of truth for `doc-engine-v9`.
Keep browser automation light (`agents/05_BROWSER_AUTOPILOT_SOP.md`), respect `config/models.toml` (`gemini-3.8-flash-tts`, `gemini-nano-banana-2.1`), enforce `pipeline/validate_schema.py` + `pipeline/ad_safety_gate.py` before paid synthesis, and NEVER run heavy Chromium/headless_shell/llvmpipe/ffmpeg frame renders on Termux ARM64.
HARD LOCKS (2026-12-18):
- Single Production Workspace: ALL video generation MUST run inside `/data/user/0/ai.antigem/files/home/doc-engine-v9` via `pipeline/run_episode_v9.py` + Cloud GPU (`cloud/colab_worker.py` / `cloud/kaggle_v9_gpu.py`) + GitHub Actions (`scripts/ship_and_fetch_v9.sh`). NEVER build or render videos inside `~/projects/MultiNet/`.
- Zero AI Video Diffusion: `ltx-video` and generative video diffusion models are permanently disabled; use deterministic 2D/2.5D/3D engines (`Remotion`, `Three.js`, `Vork`, `Mitsuba 3`, `cpp-3d`, `explainer-video`) + `.glb` assets (`Hunyuan3D` / `anatomy_fetcher.py` / CC0 `.glb`).
- Real `.glb` + `.hdr` PBR Enforcement: 3D/Zack-D scenes (`medical_zach_3d`, `product_3d_ad`) must use real `.glb` models/rigs and `.hdr` studio environment maps rather than detached procedural capsule arms or fake canvas checkerboard textures.
