---
name: zack-d-3d-cinema
description: Direct multi-scale 3D explainers (microscope to deep space) in doc-engine-v9 using measured Zack D. Films 3D DNA (REF_4, R3D_1, R3D_2). Covers 7 scale bands, overcast/cyan/noir/vacuum lighting, portal match-cuts, wormhole ring single-takes, freeze-frame demos, red force ripples, bare 1-3 word captions, honest GLB/2.5D routing, and Colab T4 rendering. Replaces old cartoon capsule skill.
---

# Zack D. 3D Cinema (Multi-Scale Engine — Microscope → Space)

Replaces the deprecated standalone `claude-animation-skills-zach` / `zach-d-films` cartoon capsule starter kit. Everything runs **inside `doc-engine-v9`** using Three.js r187, Remotion, `Enceladus` TTS, `agx_punchy`, and all hard QA gates (`GATE-06/08/09`, `WALL-09`, `reel-gate`).

## Single Source of Truth (Measured Data)
Always read `config/ZACK_D_3D_DNA.json` (linked from `config/VIRAL_REEL_DNA.json`) before directing any 3D explainer:
- Measured Zack D. benchmarks: **`REF_4`** (`455K` likes, bright cyan/amber, `LUMA 118.6`, `99.3%` kinetic), **`R3D_1`** (`150K` likes, Motion Blindness, eyeball→street portal + freeze-frame cup, `LUMA 85.3`, `SAT 31.5%`, `1st cut 0.03s`), **`R3D_2`** (`63K` likes, Time Machine, glowing ring wormhole single-take, `0.0%` static, `99.5%` kinetic, `SAT 25.2%`).
- Target envelope: `STATIC <= 2%`, `KINETIC >= 95%`, `diff_p50 18–29`, `diff_p90 43–59`, `bed->vox 9–12 dB`, `-14.2 ± 0.5 LUFS`.

## 7 Universal Scale Bands (`scaleLadder` in `ZACK_D_3D_DNA.json`)
Route **any** topic across seamless scale jumps:
1. **`quantum_micro` (`1 nm → 1 mm`)**: atoms, DNA, cells, bacteria, transistors — `fog=0.0`, `bright_physics_cyan`, shallow DoF, `IllustrationBadge`.
2. **`inside_body_anatomy` (`1 mm → 20 cm`)**: heart, valves, retina, brain cortex, artery plaque, gut — `fog=0.0`, moist PBR `clearcoat`, `AnatomyXRay3D` + real CC BY 4.0 `.glb` (`BodyParts3D`/`HuBMAP`), `IllustrationBadge`.
3. **`tabletop_macro_demo` (`5 cm → 1 m`)**: glass tubs, blender cutaways, physics props — `dark_noir_macro` (`LUMA >= 40`) or warm wood, `HairlineCallout` (`1 clove`).
4. **`human_action_room` (`0.5 m → 8 m`)**: **ZERO plastic `CapsuleGeometry` humans.** Use photoreal plates / 2.5D layered cutouts or real rigged `.glb` on Colab Tesla T4.
5. **`street_city_engineering` (`5 m → 500 m`)**: cars, bridges, earthquakes — `overcast_cinema_zack` (`SAT 25–35%`, linear fog `>= 1.6× heroDist`), slow-mo shockwaves.
6. **`earth_atmosphere_orbital` (`1 km → 40,000 km`)**: globe, storms, Mars, ISS — `vacuum_space` (`fog=0.0`), strict 2:1 equirectangular maps (`GATE-02`).
7. **`deep_space_cosmic` (`10^5 km → Cosmic Horizon`)**: black holes, wormholes, nebulae — `vacuum_space` (`fog=0.0`), glowing ring single-take flythrough.

## Camera Direction & Story Grammar
- **Hook (`0.03s–0.7s`)**: start mid-action inside the subject; zero logo intro.
- **Organ/Lens Portal Match-Cut (`R3D_1`)**: frame the next live scene inside a circular organ/lens cavity, then dolly through it.
- **Wormhole Ring Single-Take (`R3D_2`)**: fly continuously through a floating glowing ring portal (`portalRing={true}`).
- **Freeze-Frame Phenomenon Demo (`R3D_1`)**: freeze particles/water mid-air while orbiting (`freezeDemo={true}` + `freezeRampProgress`).
- **Slow-Mo Impact Shockwave (`REF_4`)**: ramp to `0.15x` speed + camera shake + red ripple (`impactRippleState` in `src/core/zackCinemaMath.ts`).
- **Zero Boxed HUD Cards**: use `ZackMinimalCaption` (1–3 bare bold white words), `HairlineCallout`, and `IllustrationBadge` from `src/core/EditorialReelKit.tsx`.

## Workflow (Mandatory Gates)
1. `python3 factory.py vision-board build --topic "..." --slug <slug> --archetype pure_3d_continuous_pov` (or `hybrid_25d_plus_3d_inside_body`).
2. Author shots using `AnatomyXRay3D`, `CutawayMatrix3D`, `SpaceCinema3D`, `GlobeChokepoint3D`, and `src/core/zackCinemaMath.ts` (`solveTwoBoneIk`, `impactRippleState`, `freezeRampProgress`, `wormholePortalScale`).
3. Run `python3 factory.py bug-hunt --strict` → render `stills_only=true` → inspect PNGs visually → `factory.py approve-stills` → render heavy 3D on **Colab Tesla T4** (`10_nvidia.json` EGL unlock) and validate with `python3 factory.py reel-gate`.
