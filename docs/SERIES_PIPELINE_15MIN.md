# V9-ULTIMATE Production Series (15–20 Min Long-Form + Shorts, $0 Visual Credit)

Strictly ordered `Step 01` → `Step 08` workflow — **Zero Heavy Phone Load**, **Minimal Credits**, **Cloud GPU / 20-Shard Parallel Speed**.

---

## Which Tool Does What (Zero Overlap / Zero Confusion)

| Layer | Active Tool | Credits Used | Where It Runs |
| :--- | :--- | :---: | :--- |
| **01. Web-Verified Research & Claims** | Live `search_web` Pass 1 + `claim_ledger.json` + Pass 2 Cross-Verify (`claim_gate.py --strict`) | Quality-first | Browser/Search + Phone Python (`ms`) |
| **02. Script → 5-Engine Hybrid Router** | `pipeline/hybrid_director_v9.py` + `style_director_v9.py` (`render_plan.json` + `blender_shots.json`) | Quality-first | Phone Python (`ms`) |
| **03. CPU Visual Engines (GitHub)** | `remotion-v9` + `doorlessai/explainer-video` (`132` templates) + `petergpt/cpp-3d-styles` (`630` C++20 `-O3`) | **`$0`** | GitHub Actions CPU (`pre-render-cpu-engines` + `20` shards) |
| **04. GPU Visual Engines (Kaggle/Colab)** | `blender-skills` + `cloud/blender_broll_builder.py` (`AgX`, `OPTIX`, Compositor) + conditional `vork` (L4+) | **`$0`** | **Kaggle `2x T4`** (~30h/wk) + Colab overflow |
| **05. Narrator Voice + Sync** | `pipeline/tts_v9.py` (`Enceladus`, auto-chunked every `~360` words for `15–20 min` episodes) + `audio_master_v9.py` (`-14.2 LUFS` + procedural `sfx_synth_v9.py` + `±3%` SFX variation) | Minimal TTS (`~6–8` cached chunks for 20m) | Cloud API + Phone FFmpeg WAV mix (`<20s`) |
| **06. Pre-Cloud Gate Matrix** | `tsc --noEmit` + `qa_suite_v9.py` (`QA-AUD/SUB/LAY/MOT/CUT/THM/READ/FAC/SAFE`) + `readcheck_v9.mjs` | `0` | Phone (ms, zero renders) |
| **07. Final Render (2 Pathways)** | **Path A (Kaggle `2x T4`):** `bash scripts/kaggle_push_v9.sh <slug> MasterV9-16x9 [auto\|mix\|full-blender]` + `watchdog_v9.py`<br>**Path B (GitHub 20-Shard):** `bash scripts/ship_and_fetch_v9.sh <slug> MasterV9-16x9 20` | **`$0`** | **100% Cloud** (0 phone render) |
| **08. Post-Render Verification** | `QA-COL-01` (`bt709 tv`, AV drift `<1f`) + `QA-VIS-01` (`std >= 4.5` / `diff >= 1.2`) + `QA-STR-01` (`blackdetect`/`freezedetect`) | `0` | Cloud PC before download |

---

## Exact Runbook (`15–20` Min Series Episode — Auto / Mix / Full-Blender)

```bash
# 0. ONE-TIME: Pre-cache Blender 4.2.3 + vork + faster-whisper on Kaggle (CPU-only, 0 GPU burned)
bash scripts/kaggle_tools_push.sh

# 1. Create series workspace + plan 5-engine hybrid/auto/mix/full-blender shots from raw Hinglish script
python3 pipeline/run_episode_v9.py my-series-ep01 \
  --niche geopolitics \
  --mode full \
  --blender-mode hybrid \
  --strict-claims \
  --script path/to/script.txt \
  --from-step init --to-step assets

# 2. Synthesize chunked Enceladus TTS + master 48kHz audio + Packaging + Pre-Cloud QA
python3 pipeline/run_episode_v9.py my-series-ep01 \
  --from-step audio --to-step qa \
  --blender-mode hybrid \
  --strict-claims \
  --live-tts

# 3A. Ship GPU/Blender/Hybrid composite to Kaggle 2x T4:
python3 pipeline/run_episode_v9.py my-series-ep01 \
  --from-step ship --to-step ship \
  --ship --ship-target kaggle --blender-mode hybrid

# 3B. OR ship 20 parallel shards (+ C++20 & explainer-video CPU pre-renders) to GitHub Actions:
bash scripts/ship_and_fetch_v9.sh my-series-ep01 MasterV9-16x9 20 hybrid
```
