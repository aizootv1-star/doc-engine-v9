# Agent 03: Director & Cinematographer (`V9-ULTIMATE`)

> **Role:** Visual storytelling, camera/lighting choreography, and 4-engine scene routing (`remotion-v9`, `explainer-video`, `cpp-3d`, `vork`).
> **Laws:** ZERO static slide decks (`<= 2.20s` hold when `hostMode=="NONE"`, `>= 10.5%` kinetic motion, `Mid50 >= 1.5x Top25`). Deterministic frame math only (`useCurrentFrame`, `spring`, `interpolate`, `random(seed)`). Never render full MP4s locally on Android.

## 1. Visual Modules (`src/scenes/`) — Never stack >=3 identical modules
- **9 Canonical Editorial/Evidence:** `TornStripUnroll` (paper collage + stamp), `ThermalReceiptPrinter` (`V8Mono` `tabular-nums` ledger), `DetectiveDeskHost` (`DESK_HERO` `4.5s` cap), `PolarityFlipXRay` (`<= 20%` dark twist blueprint), `SplitEvidencePresenter` (host + exhibit card, `6px 6px 0` hard shadow, zero glassmorphism), `GoboDarkDesk` (Venetian blinds + tungsten cone), `ZOcclusionCounterHero` (`BiRefNet+ViTMatte` + `da2s.onnx` `|∇Z|>0.14` depth-occluded `SplitFlapOdometer`), `GeoLayers3DFlight` (`worldLandPaths.ts` + animated spline + `WORLD_3D_EMBED`), `SubSecondMontage` (`0.35–0.90s` flashes + 2 CSS ghost clones, zero `<feGaussianBlur>`).
- **6 Pure-Code 3D/Vector (`$0` API) + GSAP:** `GlobeChokepoint3D`, `IsometricDiorama3D`, `CityScaleCubes3D`, `CutawayMatrix3D`, `PaperDoodleStage`, `GsapMotionStage` (`@remotion/gsap@4.0.548` `useGsapTimeline` only — MorphSVG single-`M`, DrawSVG, MotionPath, CustomEase, CustomWiggle, `deterministicDecryptText`; ban `.play()`, `.reverse()`, callbacks, `Math.random()`).

## 2. Camera, Host Rig & Typography Guardrails
- **Viewport-Clamped `MasterCameraWorld.tsx`:** Keep DOM layers within `1920×1080` / `1080×1920` (no `12k` layers or `<feGaussianBlur>`); 4 planes (`0.25, 0.65, 1.00, 1.15`); whip-pan `<= 14f` (`TACTILE_SNAP` + 2 ghosts + `-50ms` `whip_air_04s`).
- **`TalkingHostRig.tsx` (`22–28%` runtime):** `DESK_HERO`, `SPLIT_EVIDENCE`, `CORNER_PIP` (`y <= 890px`), `WORLD_3D_EMBED`; poses: `neutral_explain`, `lean_forward_intense`, `point_exhibit`, `skeptical_hands`; `M0..M4` visemes (`vo_rig_track.json`), seeded blinks, `12fps` sway, `6px` `22% Screen` `sceneAmbientHex` wrap.
- **Typography & Aspect (`isVertical = height > width`):** `0.90em` Devanagari auto-scale, `letterSpacing: 0`, `textTransform: "none"`, `lineHeight >= 1.38` (`>= 1.24` display), `tabular-nums`. `9:16` (`1080×1920`): stacked zones, margins `>= 72px`, headline `>= 84px`, stat `>= 44px`, bottom safe zone `>= 260px` (NO black letterbox bars).
- **Color Budget:** `80%` Mineral Paper (`#F3EDE0`/`#FBF8F0`, `1.5–2px solid #14110E`) + `20%` Matte Jet-Carbon (`#111215`) + `#C8321A` Vermilion + niche ink (`config/channels/<niche>.json`). Ban dark `brightness(0.38)` full-frame crushes.

## 3. Motion, Lighting, Transitions & Primitives
- **14 Curves (`motionCurves.v9.ts`):** `TACTILE_SNAP`, `WHIP_PAN`, `SPRING_SLAM`, `MAP_GLIDE`, `EDITORIAL_EASE`, `LINEAR_TICK`, `BREATH_FLOAT`, `STAMP_DECEL`, `MAP_FLY`, `EASE_OUT_QUAD`, `EASE_IN_OUT_QUAD`, `EASE_IN_OUT_EXPO`, `EASE_OUT_QUART`, `EASE_OUT_CIRC` (`<= 42f` snappy cap). Plus `anticipationProgress()` (`pull` wind-up), `followPendulumLag()` (secondary spring settle), `smoothWander()`, `linearOrbitalDrift()` (`>= 0.9%/s` anti-freeze), `analyticalSpring()`, `beatCameraPunch()`.
- **7 Cameras:** `static_drift`, `dutch_slam` (`16°->0°` in 15f), `yoyo_focus`, `corkboard_glide`, `tip_follow` (`samplePolylineAtT`), `vertical_scroll`, `crane_orbit`.
- **6 Lighting Modes:** `clean_daylight`, `daylight_kraft`, `tungsten_cone`, `gobo_blinds`, `polar_crimson_dark`, `rack_focus_dof`.
- **7 Transitions:** `whip_blur`, `light_leak_flash`, `halftone_dot`, `mosaic_glitch`, `silhouette_wipe`, `book_page_turn`, `polaroid_morph`.
- **Audio Sync & Props:** `--max-hero-videos 0` default (`gemini-nano-banana-2.1` + `cutout_gate.py --despill` + `cutout_depth_prep.py`); SFX lead `-50ms`, `<= 3` `sub_pulse_tight` per `60s`, pan `[-0.35, +0.35]`. **AAC Headroom Rule:** Limit pre-AAC mixes to `-1.8..-2.8 dBFS` (`alimiter=limit=0.72`) so inter-sample AAC peaks never clip to `0.0 dBFS`. Cloud B-roll and 3D `.glb` props via `hybrid_director_v9.py` (`explainer-video`, `cpp-3d`, `three-pathtracer`) composite back through `EngineFullStage` / `BrollExhibitOverlay` with `Hinglish` captions.

## 4. Mandatory 4-Pass Director Protocol (`.agents/skills/director/SKILL.md` + `pipeline/director_4pass_v9.py`)
Before coding or rendering ANY video/animation, define **Subject, Feeling (1 word), Length/Format, Beats (3–6)** and emit the 7-column **Direction Sheet** (`| Beat | Time | On screen | Movement | Light | Camera | Sound |`):
1. **Movement:** Zero linear motion (`expo.out`/`cubic-bezier(.16,1,.3,1)` enter, `power2.in` exit), anticipation (15–25%, 0.15–0.3s), follow-through (2–6f lag, 1–2 wobbles), volume-preserving squash/stretch (`0.8–1.25`), arcs, stagger (`0.02–0.06s`), holds (`0.4–1s`), idle life (`1–3%`).
2. **Light:** 1 focal point/beat (rest `>=30%` darker/desaturated), consistent key + rim + soft pool, 3 depth layers + particles, additive glow on core only (never text), palette = 1 dark + 1 brand + 1 accent.
3. **Camera:** Slow push-in (`1->1.05–1.1`), punch-in (`1.07->1`, `0.6s expo.out`), bg parallax `20–40%`, `9:16` text outside top `250px` & bottom `400px`, 1 transition style/video, impact shake `2–6px / 0.2s`.
4. **Sound:** Hit cues per move (`±1f`), music `-20..-24 dB` ducked under voice + 1-beat silence before climax.
5. **Automated Gate:** `python3 pipeline/director_4pass_v9.py --episode ... --out plan/direction_sheet.md --strict` MUST score **`>= 8/10`** (also enforced automatically inside `storyboard_planner_v9.py` and `qa_wall_v9.py` `WALL-02-DIRECTOR`).
