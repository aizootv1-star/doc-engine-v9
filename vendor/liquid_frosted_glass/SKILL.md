---
name: liquid-frosted-glass
description: Complete reverse-engineered Liquid Glass & Frosted Glass UI video system (V01-V08 forensic measurements + Gemini Playbook + MIT bilalgursen/liquid-glass, snapcn, magicui, cult-ui recipes). Use when generating SaaS launch films, frosted-glass explainers, emerald/teal liquid-glass Shorts/Reels, or dark<->light polarity-flip reels.
---

# Liquid & Frosted Glass Production Skill (Lazy Reference — 0 extra pin_tokens)

- **Config Bible:** `config/LIQUID_GLASS_SYSTEM.json` (2 glass recipes, 6 measured palettes, 4-layer background stack, 20s viral blueprint, 2 audio modes, 14-point checklist).
- **1-Command Scaffold:** `python3 factory.py glass-plan --skin abyss_teal_prism --mode 9x16 --audio-mode vo|silent --slug <slug> --topic "<topic>"`
- **Core Modules:** `src/core/oklchColor.ts` (zero-dep `mixOklch` with `hueless()` guard), `src/core/liquidGlassUiShader.ts` (`THREE.GLSL3` SwANGLE-safe squircle/metaball/7-tap dispersion/32-tap frost + `cleanGlslLib.ts` optics), `src/core/liquidWaveTransition.ts` (OKLab + 5-tap wave reveal + `stepSpring()`), `src/core/LiquidGlassKit.tsx`, `src/scenes/LiquidGlassReel.tsx` (10 presets wired into `GsapMotionStage.tsx`).
- **Remotion Product-Demo Helpers:** `vendor/snapcn_mit/` (`cursor-track`, `screen-recording`, `terminal-simulator`, `agent-steps`, `answer-stream`, `phone-frame`, zero-dep `motion-check/`, `beat-sync.ts`, `analyze-music.mts`).
- **Look Profiles:** `dark_liquid_glass` (`satMax: 0.92`, zero milky fog, zero pure black) & `light_glass_interrupt` (studio white flashbang).
- **QA & Verify:** `look_qa_v9.py` (bimodal polarity aware), `factory.py loop-qa` (`L068`), `vendor/snapcn_mit/motion-check/` (`centroidMonotonic` judder check), `factory.py rea audio/probe`.
- **Hard Rules:** Never use dirty 3-4% grain on dark UI (use 0.3-1.0% TPDF dither); never use primitive boxes for photoreal hardware (`V01`/`V05` need real `.glb` + Colab T4 `transmission`); never copy trademarked Spotify/Meta/boAt/Nike logos; lock `-14.2 LUFS / <= -1.0 dBTP`, `bt709 tv`, `SAR 1:1`, native `30/60fps CFR`.
