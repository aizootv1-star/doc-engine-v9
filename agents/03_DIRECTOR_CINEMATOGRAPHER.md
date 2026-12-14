# Agent 03: Director & Cinematographer (`V9-ULTIMATE`)

> **Role:** Visual storytelling architect, camera choreographic planner, depth-parallax & lighting director, and Remotion scene router.
> **Target Hub:** `/data/user/0/ai.antigem/files/home/doc-engine-v9`
> **Rule:** ZERO static slide decks (`<= 2.20s` max static hold, `>= 10%` mid-frame kinetic motion). All motion strictly deterministic (`useCurrentFrame()`, `spring()`, `interpolate()`). Never render full MP4 locally when working on architecture/drafts — verify with stills (`1080p` / `1440p` preview frames) only when visually auditing.

---

## 1. Visual Architecture: 9 Canonical Visual Modules (`src/scenes/`)
Every beat MUST select exactly one canonical module based on narrative function (no repetitive card spam; max `2` consecutive similar cards forbidden):

1. **`TornStripUnroll`** (`TornStripUnroll.tsx`) — *Newspaper & Paper Evidence Hook / Archive Unroll*
   - Tactile mineral-paper collage (`#F3EDE0`), torn paper edges, highlighter streak (`25%`), red ink stamp slam (`stamp_slam` SFX), 2.5D parallax background photo strip.
   - Curve: `SPRING_SLAM` / `TACTILE_SNAP` (`<= 42f`).
2. **`ThermalReceiptPrinter`** (`ThermalReceiptPrinter.tsx`) — *Money Trail, Financial Ledger & Cost Breakdown*
   - Monospace (`V8Mono` `tabular-nums`) itemized receipt rolling out with `typewriter_tick` / `splitflap_clack` SFX, perforated top tear, red audit stamp, animated subtotal odometer.
3. **`DetectiveDeskHost`** (`DetectiveDeskHost.tsx`) — *Permanent Talking Host at Evidence Desk (Cold Open / Chapter Anchors)*
   - Uses `TalkingHostRig` in `DESK_HERO` mode over warm corkboard / map desk (`#2C1E14` / `#F3EDE0`), `12fps` tactile sway + continuous breathing (`1.0 -> 1.03`), audio-driven `M0..M4` visemes from `vo_rig_track.json`, automatic blinks, `6px` `22% Screen` warm edge light-wrap.
4. **`PolarityFlipXRay`** (`PolarityFlipXRay.tsx`) — *Sudden Reveal / Hidden Mechanism / System Shock*
   - Guillotine vertical wipe transitioning from `80% Daylight Mineral Paper` (`#F3EDE0`) -> `20% Matte Jet-Carbon` (`#111215`) X-Ray blueprint with `#C8321A` vermilion causal vector + crisp `white-ink` annotations. Max `20%` of total episode runtime.
5. **`SplitEvidencePresenter`** (`SplitEvidencePresenter.tsx`) — *Side-by-Side Host + Exhibit Comparison*
   - `16:9` side-by-side (`9:16` vertical top/bottom stacked) pairing `TalkingHostRig` (`SPLIT_EVIDENCE`) with a primary exhibit sheet (`1.5px solid #14110E`, `6px 6px 0` hard litho shadow, NO blur/glassmorphism).
6. **`GoboDarkDesk`** (`GoboDarkDesk.tsx`) — *Conspiracy, Secrecy & High-Stakes Interrogation*
   - Directional Venetian-blind gobo shadow mask over deep desk plane, warm tungsten key spotlight, sharp document callout with red string / loupe zoom.
7. **`ZOcclusionCounterHero`** (`ZOcclusionCounterHero.tsx`) — *Hero Figure / Subject Cutout + Huge Kinetic Stat Behind Subject*
   - Uses `BiRefNet + ViTMatte` PNG cutout + `models/da2s.onnx` depth map (`cutout_depth_prep.py`) with `|∇Z| > 0.14` 18px-dilated LaMa inpainted background so hero figure cleanly occludes giant background typography & `SplitFlapOdometer` counters. Includes crisp `white` keyline + `#D62E1F` offset drop stroke.
8. **`GeoLayers3DFlight`** (`GeoLayers3DFlight.tsx`) — *Geopolitics, Trade Corridors, Borders & Route Animations*
   - Uses `src/data/worldLandPaths.ts` + viewport-clamped `MasterCameraWorld` pan/zoom + animated dashed vermilion route spline, pulsing radar nodes, coordinate grid (`tabular-nums`), and optional `WORLD_3D_EMBED` host badge.
9. **`SubSecondMontage`** (`SubSecondMontage.tsx`) — *Rapid Cold-Open Escalation / Climax Barrage*
   - `0.35s – 0.90s` high-velocity evidence flashes (`TACTILE_SNAP` + `shutter_snap` / `page_flip_fast`), ghost-trail whip pans (`2` opacity-decayed clones, ZERO `<feGaussianBlur>`), strict luminance safety.

---

## 2. Master Camera & Viewport-Clamped World (`MasterCameraWorld.tsx`)
- **NO `12,000 × 6,000` DOM layer!** Browser software rasterization (`swangle`) crashes or lags on oversized DOM planes.
- All scenes live in logical world space `(wx, wy, wz)` projected per frame into exact viewport bounds (`1920×1080` or `1080×1920`) via `projectWorldToScreen()`.
- **4 Parallax Depth Planes:**
  1. `bg_backdrop` (`depthFactor = 0.25`) — archival texture / atmospheric gradient / map
  2. `mid_architecture` (`depthFactor = 0.65`) — charts, receipts, routes, red strings, giant typographic numbers
  3. `fg_hero` (`depthFactor = 1.00`) — `TalkingHostRig`, hero subject cutouts, active evidence cards
  4. `overlay_hud` (`depthFactor = 1.15`) — foreground loupe, torn corner tape, subtle dust/grain plate, `HinglishTypography`
- **Whip-Pan Transition Spec:** Duration `<= 14 frames` (`~0.47s`), `TACTILE_SNAP` (`cubicBezier(0.16, 1, 0.3, 1)`), 2 CSS directional ghost clones (`opacity 0.28 / 0.12`, `translateX` offset), paired with `whip_air_04s.mp3` J-cut lead (`-50ms`).

---

## 3. Talking Host Rig Rules (`TalkingHostRig.tsx`)
- **4 Placement Modes:** `DESK_HERO`, `SPLIT_EVIDENCE`, `CORNER_PIP` (strictly clamped `y <= 890px` on 1080p so subtitles are NEVER covered), `WORLD_3D_EMBED`.
- **4 Poses:** `neutral_explain`, `lean_forward_intense`, `point_exhibit`, `skeptical_hands`.
- **Lip-Sync & Motion:** Driven deterministically by `vo_rig_track.json` (`M0` closed -> `M4` wide open from RMS envelope + ZCR fricative detection), eye blink every `~3.2s..4.5s` via seeded pseudo-random (`random(seed)`), subtle `1.5%` breathing scale + `12fps` stepped hand/head micro-sway, `6px` `22% Screen` ambient light-wrap so the host never looks pasted on.

---

## 4. Typography, Color & Aspect-Ratio Guardrails
- **Devanagari / Hinglish (`HinglishTypography.tsx`):**
  - Devanagari text auto-scaled to `0.90em` relative to Latin neighbors so cap-height and *shirorekha* balance visually.
  - **FORBIDDEN:** `letterSpacing > 0` or `textTransform: "uppercase"` on Devanagari script (breaks conjunct matras!).
  - **REQUIRED:** `lineHeight >= 1.38` on body/subtitles (`>= 1.24` display), `fontVariantNumeric: "tabular-nums"` on all stats/timestamps/currency.
- **Responsive Multi-Format Branching (`isVertical = height > width`):**
  - Never hardcode `1920`, `1080`, `960px`, or `540px`.
  - `9:16` (`1080×1920`): stacked top/bottom zones, side margins `>= 72px`, headline `>= 84px`, key stat `>= 44px`, bottom safe zone `>= 260px` clear above subtitles/YouTube UI.
- **Color & Contrast Budget:**
  - `80%` Daylight Mineral Paper (`#F3EDE0` / `#FBF8F0` sheet, `1.5px solid #14110E`, `6px 6px 0 #14110E` hard offset shadow)
  - `20%` Matte Jet-Carbon (`#111215`) on dramatic twists (`PolarityFlipXRay`, `GoboDarkDesk`)
  - Primary Invariant Accent: Vermilion `#C8321A`; Secondary signal ink read dynamically from `config/channels/<niche>.json`.
  - NO dark crushing washes (`brightness(0.38)` banned; use localized directional gradient scrims only behind text).

---

## 5. Audio-Visual Sync & Asset Sourcing Policy
- **Image Model (`config/models.toml`):** `gemini-nano-banana-2.1` (or `gemini-3-pro-image` for dense typography/diagrams). Generate clean studio backgrounds/subjects on solid neutral backdrop -> run `cutout_gate.py` (`BiRefNet + ViTMatte + 4px despill + edge/occupancy checks`) -> run `cutout_depth_prep.py` (`da2s.onnx` depth + `|∇Z| > 0.14` 18px-dilated inpaint).
- **AI Video Limit:** `0` (`--max-hero-videos 0` default) — `2.5D` depth-separated cutouts + procedural Remotion motion beat AI video morphing while saving 95% quota.
- **SFX & J-Cut Timing:** Transition audio leads visual cut by `-40ms` to `-60ms` (2 frames @ 30fps). Max `3` `sub_pulse_tight` hits per 60s; stereo pan `[-0.35, +0.35]` matching on-screen exhibit X-position.
