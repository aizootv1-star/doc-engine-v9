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

## Fast Zero-Blender Pipeline
1. `python3 factory.py vision-board build --topic "..." --slug <slug> --archetype pure_3d_continuous_pov`
2. Fetch real CC BY 4.0 CT GLBs via `cloud/anatomy_fetcher.py --source codepawl-ct` (uncompressed `engine/*.glb`; `hubmap-mit` CDN returned 404; `Human-Organ3D` unlicensed — skip!).
3. Shade UV-less CT meshes via `src/core/ctOrganicTissueKit.ts` (`clearcoat: 0.92`, `sheen: 0.48`, `PMREM` softbox cards, `AgXToneMapping`).
4. Run `python3 factory.py bug-hunt --strict`. Render heavy 3D on **Colab Tesla T4** via **`cloud/colab_threejs_runner.py`** (`10_nvidia.json` EGL, 14 apt libs fail-fast, `fonts-noto-core` HarfBuzz Devanagari — NEVER Termux `libass`, JPEG `image2pipe`, `~132 ms/f` native `1080×1920@30fps`). If GitHub Actions sits `queued · runner=null > 60s`, route straight to `colab_threejs_runner.py`.
5. Validate via `python3 factory.py reel-gate <mp4> --mode zack_explainer_3d` + inspect 8-frame strip before delivering!
