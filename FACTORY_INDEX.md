# `FACTORY_INDEX.md` — Single Entry Point (`doc-engine-v9`)

> Read **ONLY this file** (+ [config/factory_manifest.json](config/factory_manifest.json)) first to keep token usage tiny.

## 1. Golden Intake Flow (Ask Before Creating Any Video!)
If the user says *"video banao"* without specifying:
1. **Channel:** **Main Multi-Niche (`main`)** *(full studio unlocked, script-driven variety)* OR a **Specialist Channel** (`wealth`, `business`, `tech_fireship`, `product_3d_ad`, `postmortem`, `medical_zach_3d`, `geopolitics`, `science`, `mystery`, `cartoon_story`, `talking_head_pro`).
2. **Language:** `hinglish` · `hi` (Hindi Devanagari) · `en` (English global high-RPM).
3. **Platforms:** `youtube_long` (16:9 `2560x1440`) · `youtube_shorts` (`9:16`, >=260px clear) · `instagram_reels` (`9:16`, >=320px clear) · `facebook_reels` (`9:16`).

## 2. Mandatory Zero-Slop Production Order (Phone = Brain, Cloud = Muscle)
1. **Research & Script (2-Pass Verified):** `search_web` -> Draft 5-Act Chekhov script (specific odd detail hook `<=6s`, zero banned clichés like *"did you know"*, *"in this video"*) -> `claim_gate.py --strict`.
2. **Smart Multi-Family Routing:** `python3 pipeline/omni_director_v9.py --niche main|... --script <txt> --slug <slug>` *(balances all 5 visual families: `editorial`, `host_narrative`, `3d_world`, `data_ui`, `motion_vector` across all 24 modules + 132 explainer + C++3D + Vork + Spark 3DGS)*.
3. **Mandatory Storyboard Approval (Before TTS / Cloud):**
   `python3 pipeline/storyboard_planner_v9.py --episode episodes/<slug>/episode.v9.json --lang hinglish --platforms youtube_long,youtube_shorts --strict`
   -> Show `episodes/<slug>/plan/storyboard_sheet.png` in chat & **get user approval** before rendering!
4. **Audio + Gates (Lightweight on Phone):** `tts_v9.py` (multi-key 429 safe) + `audio_master_v9.py` (`-14.2 LUFS`) + `preflight_v9.py --strict` + `qa_suite_v9.py --compact`.
5. **Cloud Render (Zero Phone Load):**
   - Heavy `.glb`/PathTrace only -> Colab T4 (`cloud/colab_v9_gpu.ipynb` + `cloud/colab_worker.py` + `validate_glb.py` -> `gpu_manifest_DONE.json`).
   - Video assembly -> `scripts/ship_and_fetch_v9.sh` -> `.github/workflows/v9-factory.yml` (`critic_5still_gate.py` `0/25/50/75/95%` -> smart `1–20` shards `CRF 14` -> `2560x1440` `bt709`).

## 3. Quick Map (Where Everything Lives)
- **Registry & High-RPM Niches:** `config/factory_manifest.json`, `config/channels/*.json` (`main` + `11` specialists), `config/models.toml`
- **Core Pipeline:** `pipeline/{omni_director_v9,storyboard_planner_v9,preflight_v9,qa_suite_v9,validate_glb,critic_5still_gate,tts_v9,audio_master_v9,design_dna,asset_harvester_v9,skill_vault_v9}.py`
- **Studio Engine:** `src/scenes/` (`24` canonical + `2` narrative + `SplatBackdrop3D` + `GlbBallisticsStage`), `src/core/PhysicalWorld3D.tsx` (`AgX`, `RoundedBevelBox`, `WaveRibbon3D`, `BlenderPostFxBridge`), `src/core/motionCurves.v9.ts`
- **Lazy Vault (`249` skills/templates, `13` pinned):** `python3 pipeline/skill_vault_v9.py --route "<topic>"`
- **Health Check:** `python3 pipeline/doctor_v9.py --compact` · `python3 tests/test_v9_suite.py` (`49` tests)
