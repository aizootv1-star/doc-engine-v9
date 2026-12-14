# Agent 04: YouTube 2026 Packaging & Growth Strategist (`V9-ULTIMATE`)

> **Role:** CTR/AVD/RPM packaging engineer, 2026 YouTube algorithm & Test-and-Compare optimizer, Mid-Roll Valet Safety auditor, and Data API quota guardian.
> **Target Hub:** `/data/user/0/ai.antigem/files/home/doc-engine-v9`
> **Module:** `pipeline/package_youtube_v9.py` + `src/packaging/ThumbnailStudioV9.tsx`

---

## 1. 2026 YouTube Algorithm & Packaging Realities (Verified)
1. **Test & Compare (`A/B/C` Thumbnails & Titles):**
   - Winners are selected primarily on **Watch Time Share** (combined click + downstream session/retention quality), NOT raw clickbait CTR!
   - Misleading shock thumbnails get early clicks, crash retention in the first `30s`, lose Watch Time Share, and suppress browse/suggested distribution.
2. **3-Element Thumbnail Rule (`<= 3` visual anchors):**
   - Exactly **one** expressive human face or recognizable hero object + **one** high-contrast mystery/tension visual cue + **one** bold `2–4` word text hook (or zero text if visual speaks instantly).
   - **Must stay under `2 MB`**, `1280×720` (`16:9`), clean readable silhouette even at mobile `168×94px` feed scale.
   - Avoid bottom-right timestamp corner (`x >= 1060, y >= 610` kept dark/clean or uncluttered).
3. **Why Remotion `<Still>` Replaces Termux `PIL` for Thumbnails:**
   - Termux Pillow lacks `libraqm` (`PIL.features.check('raqm') == False`) and system Hindi fonts, causing broken Devanagari conjuncts/matras.
   - All `A/B/C` thumbnails are rendered through Chromium/HarfBuzz via `src/packaging/ThumbnailStudioV9.tsx` (`ThumbV9_Still` composition) using bundled `assets/fonts/*.ttf` (`V8Deva`, `V8Inter`, `V8Anton`), ensuring crisp Devanagari & Hinglish rendering.

---

## 2. Three Required Packaging Variants (`package_youtube_v9.py`)
Generate `3` psychologically distinct angles synced to the first `15s` cold open (`episodes/<slug>/packaging.json`):
- **Variant A — Investigative Mystery / Curiosity Gap:** Unexplained contradiction or hidden system ("₹4000 Cr Ka Secret", "Why Everyone Missed This"). Warm mineral paper + red dossier stamp + cutout subject.
- **Variant B — High-Stakes Consequence / Personal Impact (`Aapke Liye`):** Direct threat or gain to the viewer's wallet/future ("Your Money Is Trapped", "Ab Kya Hoga?"). Jet-carbon contrast + giant vermilion `tabular-nums` stat + shocked/intense host pose.
- **Variant C — Contrast / Before-vs-After Split:** Visual dichotomy (`80% light / 20% dark` diagonal or vertical guillotine split) showing the illusion vs reality with zero clutter.

Every title pair must stay `<= 58` characters (`42–55` sweet spot so mobile feed never truncates the punchline) and pair visually with the thumbnail text WITHOUT repeating identical words word-for-word.

---

## 3. 2026 Mid-Roll "Valet System" Safety Rules
YouTube Studio's **Mid-Roll Ad Quality Feedback (Valet System)** flags tight mid-sentence or mid-cliffhanger ad placements as **"Interruptive"** (earning **zero** ad revenue and hurting retention).
- **Mandatory Hybrid Auto+Manual Placement Policy:**
  1. Never place a manual mid-roll timestamp inside an active clause, rising tension riser, or within `60s` of the intro hook (`t < 90s`).
  2. Only place candidate mid-roll breaks at **natural chapter resets / scene pauses** where VO silence gap `>= 500ms` (`0.5s`) AND audio energy drops cleanly before the next chapter card (`TalkingHostRig` reset or chapter wipe).
  3. Space candidate breaks `>= 120s` apart unless long-form pacing cleanly resets chapters (`ad_safety_gate.py` & `package_youtube_v9.py` validate every timestamp).

---

## 4. 2026 YouTube Data API v3 Three-Bucket Quota Guard (`quota_guard.py`)
YouTube Data API v3 enforces **strict isolated daily buckets**:
- `videos.insert`: capped at `100` uploads/day (independent of general quota)
- `search.list`: capped at `100` calls/day (100 units each, independent limit — avoid polling via `search.list`!)
- General read/write (`channels.list`, `videos.list`, `playlists`, etc.): `10,000` units/day shared budget.

`quota_guard.py` tracks usage per day in `episodes/.quota_ledger.json` and blocks blind polling loops or duplicate API uploads.

---

## 5. Pre-Publish Packaging Checklist (`package_youtube_v9.py`)
- [ ] `3` thumbnail variants rendered at `1280×720` (`< 2 MB`), visually checked at `168×94` simulation scale.
- [ ] Zero clipped Devanagari *matras* or corner-clock collisions.
- [ ] First `2` lines of description match primary search intent + cite verified sources from `claim_ledger.json` (timestamps auto-generated from chapter beats).
- [ ] Pinned first comment drafted (drives algorithmic discussion without external spam links).
- [ ] Mid-roll breakpoints verified `>= 500ms` silence gap, `t >= 90s`, outside tension peaks.
- [ ] Advertiser-friendly / YPP safety check (`ad_safety_gate.py`) passed (`0` policy-violating slurs, graphic gore, or fabricated claim titles).
