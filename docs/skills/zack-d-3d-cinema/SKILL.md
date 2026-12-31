---
name: zack-d-3d-cinema
description: Direct multi-scale 3D explainers (microscope to deep space) in doc-engine-v9 using ALL 12 measured Zack D. Films reels (REF_4, R3D_1..2, B3_01..11) + 9 companion science reels. Zero Blender — pure Three.js r187 WebGL2 + real CC BY 4.0 CT GLBs (`codepawl-ct`) on Colab T4 (`10_nvidia.json` EGL, 132ms/f), DiegeticVfxKit, zack_dry_explainer audio (LRA 1.5-2.6, sub<=3%), and Chromium HarfBuzz Devanagari shaping.
---

# Zack D. 3D Cinema v2 (Zero-Blender Multi-Scale Engine — Microscope → Space)

Replaces deprecated `claude-animation-skills-zach` / `zach-3d-films` cartoon capsule kits AND permanently bans Blender by default (`132 ms/f` Three.js T4 vs `334.8s` OptiX / `~2.5 hr` Cycles CPU-OIDN).

## Single Source of Truth (Measured Data — 21 Unique Reels / 12 Zack D.)
Read `config/ZACK_D_3D_DNA.json` (`zack_d_3d_dna.v2`) + `config/VIRAL_REEL_DNA.json` (`viral_reel_dna.v2`):
- **11 Explainers:** `REF_4` (`455K`), `R3D_1` (`150K`), `R3D_2` (`63K`), `B3_01` Beetle Fog (`0` cuts), `B3_05` Infinite Pee (`1` cut), `B3_06` Hollow Mask (`0` cuts), `B3_07` Subscriber/Alice (`DR 194.6`), `B3_08` Tractor Mud (`4.92 Mbps`), `B3_09` Goalie (`DoF 1.73×`), `B3_10` Ship Sank (`SAT 54.9%`), `B3_11` Magnetic Lock (`zoom 18.1%/s`, `47ms` sync).
- **1 Isolated BTS Ref:** `B3_03` (*Giant's Last Song* — green-screen `X+` + sculpted 3D + Epidemic Sound `-11.8 LUFS` / `LRA 13.6`, kept separate so it never pollutes explainer mastering!).
- **Hard-Cut & Burst Grammar:** **`0–3` TRUE cuts (`scene>0.32`)** per explainer + whip/zoom bursts every **`0.7–1.2s`** (`zoom 4.6–18.1%/s`, `STATIC 0.0%` target, `KINETIC 83–100%`, `DR 127–195`, `DoF 1.20–1.73×`, `microTex 26.4–38.7`).
- **Audio Blueprint (`zack_dry_explainer`):** **`-14.2 LUFS`**, **`LRA 1.5–2.6 LU`**, **`silence <= 1.5%`**, **`bed→vox 10.9–14.0 dB`**, warm chest `low-mid 53–61.5%`, **`sub 20–90Hz <= 3.0%`**, **`±47–67ms` transient sync** (`highpass=85` + `acompressor` + `loudnorm` + `alimiter=0.82`).

## 7 Universal Scale Bands (`scaleLadder` in `ZACK_D_3D_DNA.json`)
`quantum_micro` (`1nm→1mm`) → `inside_body_anatomy` (`1mm→20cm`, real `codepawl-ct` CC BY 4.0 GLBs + `ctOrganicTissueKit.ts`) → `tabletop_macro_demo` (`5cm→1m`, `dark_noir_macro`) → `human_action_room` (**ZERO `CapsuleGeometry` humans**; use photoreal plates/2.5D cutouts) → `street_city_engineering` (`overcast_cinema_zack`) → `earth_atmosphere_orbital` (2:1 equirect, `GATE-02`) → `deep_space_cosmic` (`vacuum_space`, `fog=0.0`, glowing ring portal).

## Diegetic Explain-By-Showing VFX (`src/core/DiegeticVfxKit.tsx`, 0/9 Boxed HUD)
- `CircularCutawayMask` (`B3_05` shirt→organ window), `ForceArrow3D` + `ElectricSparkArc` (`B3_08/11`), `NeonTargetOutline` (`B3_08`), `DepthHeatmapMaterial` (`B3_06`), `MetaballDropletShader` (`B3_01`), `ColorScriptActLighting` (`B3_10`: `cyan_flood→amber_deck→emergency_red→moonlit_navy→daylight_helipad`), `TrackedScreenCard3D` (`B3_07`), plus `ZackMinimalCaption`, `HairlineCallout`, `IllustrationBadge`, and `resolveCaptionClearance`.

## Fast Zero-Blender / Zero-AI-Video Pipeline (Verified Winner: `heart_30s_imax_hybrid.mp4`, `L098`/`L099`)
1. `python3 factory.py vision-board build --topic "..." --slug <slug> --archetype hybrid_25d_plus_3d_inside_body` (`v3`: `aiVideoAllowed=false`, `>= 4` distinct worlds per `20s+`, max `2` consecutive identical worlds, `NOUN_WORLD_RULES` spoken-noun cue coverage). Consult `config/TASTE_VERDICTS.jsonl` first.
2. **Anti-Box / Anti-Cartoon / Anti-CT-Blob Rule (`L099`):**
   - ZERO boxed HUD cards, stat pills, opaque caption boxes, `hormozi_pop` boxes, or `CapsuleGeometry` toy humans.
   - **CT Mesh Honesty:** Smoothed raw CT heart/organ blobs (`s0690_heart_engine.glb`) look like pink potatoes next to photoreal plates! Keep **`s0690_ribcage_engine.glb`** as a translucent cyan 3D glass architectural cage (anterior orientation: DICOM `rotation.set(-Math.PI/2, 0, 0)`, NEVER `z=Math.PI` posterior!) paired with **sharp feathered photoreal macro organ plates + systolic squeeze deformation + 3D contraction ring**.
   - **Hybrid IMAX Cutout Polish:** Mask detached hologram organs with tight feathered ellipses + `globalCompositeOperation="screen"` and wash the original cavity dark (`alpha ~0.98`) so zero ghost duplicate appears. Paint live waveforms/telemetry strictly INSIDE blank monitor glass bezels with generous left/right padding (`>= 48px`). Keep organic wet RBCs deep crimson (`roughness: 0.28, clearcoat: 0.65`) around a clear tunnel vanishing core (`rad >= 0.44`).
   - **Caption Stability:** Render Hindi Devanagari strictly inside Chromium (`fonts-noto-core`, HarfBuzz); keep caption opacity fast (`0.10s`) or `>= 0.85` across cross-dissolves so captions never appear dim mid-transition.
3. Run `python3 factory.py bug-hunt --strict`. Render on **Colab Tesla T4** via **`cloud/colab_threejs_runner.py --capture screenshot`** (captures FULL DOM: Canvas2D photoreal plates + transparent WebGL2 3D + CSS HarfBuzz Devanagari; `10_nvidia.json` EGL, `~132–229 ms/f` native `1080×1920@30fps`). On mobile connections, chunk uploads `<= 1 MB` and downloads `<= 3 MB` with SHA-256 verification; run long renders detached (`start_new_session=True`). If GitHub Actions sits `queued · runner=null > 60s`, route straight to `colab_threejs_runner.py`.
4. **Per-World Stills-First:** Run `--mode stills-multi --stills ...` and visually inspect EVERY world still via `read_file` BEFORE full 902+ frame render.
5. Validate via `python3 factory.py reel-gate <mp4> --mode hybrid_imax_no_ai` (`structDiv >= 0.48`, `distinctActs >= 4/8`, `relMotionPct >= 16%`, `luma >= 40`, `static <= 6%`, `kinetic >= 72%`, `-14.2 ± 0.8 LUFS`) or `--mode zack_explainer_3d`, inspect final 12-frame strip, and terminate Colab VM immediately after download!
