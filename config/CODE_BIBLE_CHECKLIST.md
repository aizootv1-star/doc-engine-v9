# CODE BIBLE CHECKLIST (User-Authored Operating Manual Summary)

Distilled from the user's own `Universal Video Code Bible text.txt` (`§0–§14` + Appendix).
Zero pinned token bloat (`0` tokens in `~/.agents/skills/`). Read before building any video.

---

## 1. Five Core Laws (Mandatory)

1. **Name the exact technique** — never say `"make it realistic"` or `"cinematic"`.
2. **One effect at a time** with an independent on/off toggle (cumulative layers).
3. **Lock camera, layout, and timing** while proving an effect upgrade.
4. **Prove improvements with a same-frame A/B wipe-line** (AFTER first option as hook).
5. **Offline deterministic rendering (`seek(t)`)** — never real-time screen-record.

## 2. Video-Type Decision Tree (`§3`)

| Type | Primary Stack | Core Requirement |
|---|---|---|
| 3D scene / nature | Three.js / GLB | IBL + ACES + soft shadows + AO + fog + instancing + life layer |
| Product / UI promo | Remotion / GSAP | Continuous camera, morph/zoom transitions, real-shutter motion blur |
| Documentary / collage | Hybrid real media + code | Locked palette, cutout + accent stamps/arrows/counters, code owns text |
| Medical / macro explainer | Hybrid clips + black BG | 1 macro subject (`85–95%` width), zoom-through, saturation tells story |
| Data / chart explainer | Remotion / GSAP / Manim | Rolling tabular counters, self-drawing charts, 1 number = 1 beat |
| Typography / lyric | Remotion / GSAP | Word-level sync, varied entrances, living BG grain/particles |
| Game / stylized | Three.js / C++ / Canvas | Commit to bold stylization — never half-realistic/half-flat |
| Photoreal concept | Real clips / plates + code | One readable action per clip, unified grade + grain |

## 3. 3D Upgrade Order (Cheap → Heavy, `§4`)

`ACES + IBL` → `soft shadows (PCF/PCSS)` → `ambient occlusion (N8AO/GTAO)` → `height/exp fog` → `instancing / displacement / PBR` → `life layer (particles / flow-map water / foliage)` → `heavy finishers (volumetric, caustics, refraction, selective bloom, DoF)` (always toggled + A/B proved).

## 4. Fixed Vertical Grid (`1080×1920`, `§5–§7`)

- **Subject zone:** centre `x=540`, width `920–1020px` (`85–95%`), `y ≈ 1060–1150px` (`55–60%`).
- **Caption zone:** locked `y ≈ 335–395px` (or channel safe zone above bottom `>= 260–280px` UI). Never jumps between beats!
- **Word-by-word sync:** blur-in `4f` (`0.13s`), land `0.1–0.2s` before visual action; bare HarfBuzz-shaped floating Devanagari (`bare_centered_devanagari`, `letterSpacing: "0px"`, soft radial shadow, `#FACC15` text-only keyword pop, `>=0.85` opacity — ZERO opaque pill/box containers; NO `#2E7CF6` Figma boxes!).
- **Transition timing law:** morph `0.1–0.3s`, zoom-through `0.3–0.5s`, dip-to-black `0.2s` (`6f` only on sentence pause), list rhythm `1.2–1.5s/item`, zero white flash, zero empty frames.
- **Layer law:** generated/photoreal media owns organic look; **code always owns readable text, digits, dates, stamps, arrows, counters**.

## 5. Audio-First & Render Budget (`§8`, `§10`)

- **Script → VO first** (Gemini 3.8 Flash TTS `Enceladus`, 8-key failover). Sentence = clip length; pause = transition.
- **Master target:** `-14 LUFS` integrated (`-14.2` house), true peak `<= -1.0 dBTP` (use `pipeline/mux_limiter_v9.sh` 4× oversampled limiter + auto-retry!), music bed `-20..-28 LUFS` ducked under VO.
- **No-GPU budget:** proof `5–10s` at `720×1280` first, concurrency `2`, measure `sec/frame` before full render, `4 base / 8 transition` motion-blur tradeoff honestly reported.

## 6. 17 Anti-Patterns (Never Ship, `§12`)

1. Flat primitive box pretending to be hero photoreal subject
2. Still image + slow Ken Burns sold as video
3. Vague `"make it realistic"` with zero named technique
4. AI-baked text / numbers / gibberish digits
5. Moving caption zone / wandering subject
6. Hard cuts everywhere, white flashes, default fade-to-black, blank frames
7. Frozen camera / linear easing everywhere
8. Zero action or 2+ competing actions in 1 beat
9. Mixed un-locked style bibles in one frame
10. Face close-ups / hands as hero in generated plates
11. Blind `16:9→9:16` center crop (use `pipeline/smart_crop_v9.py`!)
12. Whole-layer Gaussian blur faked as shutter motion blur
13. Full-frame bloom wash / untoggled heavy effects
14. Real-time screen-recording or unseeded randomness
15. Day-long Blender/Cycles renders *(Note: User controls Cloud vs Colab render policy separately)*
16. Claiming reference quality without honest gap reporting
17. Shipping upload pack / next episode before user verdict on current video

## 7. 12-Point Pre-Code Self-Check (`§14`)

Answer out loud before writing scene code:
1. Video type + what moves per beat (subject vs camera)?
2. Chosen stack & local/cloud limits?
3. Named techniques in order + toggles + heavy proof plan?
4. Locked layout grid (subject, caption, card, safe margins)?
5. Seam/transition types, timings & bookend/loop frame?
6. Locked style bible (palette, BG, fonts, accent)?
7. Audio-first map (VO, sentence beats, word timing, `-14 LUFS`, SFX cues)?
8. All text/numbers code-owned and source-verified?
9. Proof size/duration, measured frame time, concurrency & motion blur budget?
10. QA verification plan (contact sheets `>= 2fps`, motion diff, loudness, `ffprobe`, honest gap)?
11. Closest anti-pattern avoided?
12. Zero face/screen-rec/Blender dependency?
