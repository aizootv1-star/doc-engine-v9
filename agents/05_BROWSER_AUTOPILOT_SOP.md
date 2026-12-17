# Agent 05: Zero-Quota Browser Autopilot SOP (`V9-ULTIMATE`)

> **Role:** Hands-free Multi-AI orchestration across browser tabs via `browser_mcp` with **ZERO manual copy-paste** by the user and **minimal Antigravity API quota burn**.
> **Target Hub:** `/data/user/0/ai.antigem/files/home/doc-engine-v9`
> **Golden Rule:** Never bypass CAPTCHAs, Cloudflare Turnstile, or login gates. If any site asks for human verification or login, pause immediately and hand off to the user.

---

## 1. Quota-Saving Session Architecture (Why V9 Burns Near-Zero Quota)
1. **Heavy AI reasoning & bulk asset creation run in existing web tabs** (`Google AI Mode 4 Carbon`, `Gemini Neon High`, `Google Flow / Nano Banana`) instead of burning paid API tokens inside local agent loops.
2. **Maximum `2–3` light browser tabs open at once**, with **`block: ["media", "trackers"]`** enabled on **text tabs** (`google.com/search?udm=50`, `gemini.google.com/app`, `chatgpt.com`) so DOM loads instantly and Antigravity inspects compact text snapshots (`browser_get_page_text`) instead of full screenshots/DOM trees (`browser_read_page` only when locating inputs).
3. **`flow.google.com` ALWAYS runs unblocked** (media allowed) because image preview/download verification needs full media rendering.
4. **NEVER take periodic screenshot loops.** Inspect DOM text first (`browser_get_page_text`), wait sensibly (`browser_computer(action="wait", duration=10)`), and only snapshot images when checking a final generated asset.

---

## 2. Two-Wave Autonomous Workflow

### Wave 1A — Fact Scouting (`google.com/search?udm=50` — AI Mode 4 Carbon)
1. Open/switch to `google.com/search?udm=50` with `block: ["media", "trackers"]`.
2. **File Upload Rule (Important!):** AI Mode ONLY enables file uploads on **Hydrogen** model. If uploading a PDF/brief, select **Hydrogen**, attach file + prompt, wait for completion, then switch to **Carbon** for deep forensic cross-verification!
3. Extract verified numbers, primary dates, and source URLs matching `Agent 01` JSON schema -> save cleanly to `episodes/<slug>/claim_ledger.json` -> run `python3 pipeline/claim_gate.py --ledger episodes/<slug>/claim_ledger.json`.

### Wave 1B — Script & Beat Drafting (`gemini.google.com/app` — Neon High)
1. Open `gemini.google.com/app` in **mobile viewport mode** (faster, cleaner DOM, fewer UI collisions) with `block: ["media", "trackers"]`.
2. Pass compressed `claim_ledger.json` + exact beat-schema instructions (`Agent 02`: `<= 5.5s` / `<= 13w` asymmetric beats, 9 V9 visual modules, 4 `TalkingHostRig` modes, 17 vault Foley cues, `vo_pause_ms`, verified `[CLAIM:id]` tags).
3. Save raw markdown/JSON output -> `episodes/<slug>/tmp/gemini_draft.md` -> import & validate via:
   ```bash
   python3 pipeline/bridge_import.py --input episodes/<slug>/tmp/gemini_draft.md --ledger episodes/<slug>/claim_ledger.json --out episodes/<slug>/episode.v9.json --verify
   ```

### Wave 2 — Visual Asset Generation (`flow.google.com` — Unblocked)
1. Run `flow_status` first; if Flow MCP reports `"Flow settings button was not found"` (Agent/Spark panel mode), control `flow.google.com` directly via `browser_mcp`:
   - `browser_list_tabs` -> verify `flow.google.com`
   - `browser_find(query="What do you want to create")` -> `browser_form_input` prompt
   - Prompt **strictly requests isolated subject on flat neutral light studio background** (`#E8E4DC`) for cutouts, OR clean archival photography — **zero AI videos (`--max-hero-videos 0`)**!
   - `browser_find(query="arrow_forward")` -> `left_click` -> `wait(10)` -> monitor text until complete.
2. Download images into `episodes/<slug>/assets_raw/` -> ingest & run local quality + depth/matting pipeline:
   ```bash
   python3 pipeline/flow_manifest.py ingest episodes/<slug>/assets_raw --episode episodes/<slug>/episode.v9.json
   python3 pipeline/cutout_gate.py --episode episodes/<slug>/episode.v9.json --despill
   python3 pipeline/cutout_depth_prep.py --episode episodes/<slug>/episode.v9.json
   ```

---

## 3. Offline API Fallback (When Browser Is Unavailable)
If automating headless/offline without browser tabs, `pipeline/v9_draft.py` reads `config/models.toml` (`gemini-3.8-flash`) with strict DAG cache (`v9_dag.py`) + `quota_guard.py` daily caps so no prompt is ever re-billed on retries.

---

## 4. Safety & Error Recovery
- **CAPTCHA / Human Verification:** Immediately stop automation on that tab and notify the user cleanly.
- **Bad JSON from AI Tab:** Never manually hand-patch broken strings repeatedly inside agent tokens — run `bridge_import.py` repair pass + `validate_schema.py` which points to exact offending beat index & field.
- **Zero Git Bloat:** `episodes/*/tmp/`, `assets_raw/`, and `flow_downloads/` stay `.gitignore`d and never touch GitHub `main`.
