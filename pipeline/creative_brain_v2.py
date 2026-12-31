#!/usr/bin/env python3
"""Creative Brain v2 (`pipeline/creative_brain_v2.py`) — Real Multi-Agent Director & World Bible.

Synthesizes verified 2025-2026 architectures with ZERO bloat:
  - Google `Co-Director` (`arXiv:2604.24842`): 3-Concept Tournament -> picks 1 winning vision
  - `HKUDS/ViMax` (MIT) & `HITsz-TMG/VideoClaw` (MIT): Hierarchical crew + persistent World Bible
  - `Camera Artist` (`arXiv:2604.09195`): Dedicated DOP / Cinematography Shot Agent
  - `STAGE` (`arXiv:2512.12372`): Explicit `startAnchor -> endAnchor` cross-shot continuity
  - `smixs/visual-skills` (CC BY 4.0, attributed): Murch Rule of Six, Three-Detail Rule, Kelvin & negative-fill craft

Outputs `episodes/<slug>/plan/creative_bible.v2.json` — strictly grounded in `USER_VIDEO_PLAYBOOK.json`
and past user taste verdicts (`config/TASTE_VERDICTS.jsonl`).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path
from typing import Any

from gemini_client_v9 import MissingGeminiKeyError, generate_json
from v9_common import CONFIG_DIR, PROJECT_ROOT, atomic_write_json, load_json

VISUAL_SKILLS_DIR = PROJECT_ROOT / "vendor" / "visual_skills_cinematography"
TASTE_LOG_PATH = CONFIG_DIR / "TASTE_VERDICTS.jsonl"
VIRAL_DNA_PATH = CONFIG_DIR / "VIRAL_REEL_DNA.json"
ZACK_DNA_PATH = CONFIG_DIR / "ZACK_D_3D_DNA.json"


def _load_viral_dna_digest() -> str:
    if not VIRAL_DNA_PATH.is_file():
        return ""
    dna = load_json(VIRAL_DNA_PATH)
    laws = "\n".join(f"- {lw}" for lw in (dna.get("universalLaws") or []))
    c3d_laws = "\n".join(f"- {lw}" for lw in (dna.get("cinema3dCraftLaws") or []))
    archs = ", ".join((dna.get("archetypes") or {}).keys())
    n_refs = len(dna.get("referenceReels") or [])
    c3d_block = f"\n[3D Cinema & Macro Craft Laws]\n{c3d_laws}\n" if c3d_laws else ""
    zack_block = ""
    if ZACK_DNA_PATH.is_file():
        zdna = load_json(ZACK_DNA_PATH)
        scales = ", ".join(f"{s['id']}({s['rangeLabel']})" for s in (zdna.get("scaleLadder") or []))
        cam_ids = ", ".join(c["id"] for c in (zdna.get("cameraGrammar") or []))
        zack_block = (
            f"\n[Zack D. 3D Cinema DNA ({zdna.get('schemaVersion')}, skill=zack-d-3d-cinema, 12 measured Zack D. reels)]\n"
            f"- 7-Scale Ladder (microscope->space): {scales}\n"
            f"- Camera Grammar: {cam_ids}\n"
            "- Hard-Cut & Burst Grammar (Batch-3): 0-3 TRUE hard cuts (scene>0.32) per video; drive pacing via continuous zoom/dolly/whip bursts every 0.7-1.2s (zoom 4.6-18.1%/s, STATIC 0.0% target).\n"
            "- Audio Blueprint (`zack_dry_explainer`): -14.2 LUFS, LRA 1.5-2.6 LU, silence<=1.5%, bed->vox 10.9-14.0 dB, warm chest low-mid 53-61.5%, sub<=3%, +-47-67ms sync.\n"
            "- Diegetic VFX Kit (`src/core/DiegeticVfxKit.tsx`): CircularCutawayMask (b3_05), DepthHeatmapMaterial (b3_06), NeonTargetOutline (b3_08), ForceArrow3D + ElectricSparkArc (b3_08/11), MetaballDropletShader (b3_01), ColorScriptActLighting (b3_10), TrackedScreenCard3D (b3_07).\n"
            "- Real Mesh & Zero-Blender / Zero-AI-Video Lock (L095-L099): NEVER invoke Blender and NEVER generate AI video. Use photoreal 9:16 still plates + live WebGL2/Canvas VFX + CC BY 4.0 `codepawl-ct` `s0690_ribcage_engine.glb` as a translucent 3D glass architectural cage (anterior orientation `rotation.set(-PI/2,0,0)`). Do NOT put smoothed raw CT heart blobs (`s0690_heart_engine.glb`) next to photoreal macro plates — pair 3D glass ribs with sharp feathered photoreal macro organ plates + systolic squeeze deformation (`heart_30s_imax_hybrid` winning blueprint).\n"
            "- Anti-Box / Anti-Cartoon / Anti-Single-Void Rules (L098-L099): ZERO boxed HUD cards, stat pills, opaque caption boxes, `hormozi_pop` boxes, or plastic `CapsuleGeometry` toy humans. Every 20s+ reel MUST span >=4 distinct visual worlds (max 2 consecutive identical worlds) matched literally to spoken nouns. Keep captions bare, HarfBuzz-shaped (`Noto Sans Devanagari`), and >=0.85 opacity across short cross-dissolves.\n"
            "- Render heavy hybrid 2.5D+3D on Colab T4 `cloud/colab_threejs_runner.py --capture screenshot` (`10_nvidia.json` EGL, ~132-229ms/f native 1080x1920@30fps, chunked 1MB up / 3MB down on mobile).\n"
        )
    return (
        f"\n[Viral Reel DNA ({dna.get('schemaVersion')}, {n_refs} measured IG reels; archetypes: {archs})]\n"
        f"{laws}\n"
        f"{c3d_block}"
        f"{zack_block}"
        "- Hard visual gate (`hybrid_imax_no_ai`): luma>=40, static<=6%, kinetic>=72%, p50>=6.5, relMotionPct>=16%, exposure-invariant structDiv>=0.48, distinctActs>=4/8, LUFS=-14.2+-0.8, ZERO boxed HUD cards.\n"
        "- Always blend 2.5D cutout shots with real 3D inside-body cutaways (`AnatomyXRay3D`/`CutawayMatrix3D`/Three.js GLSL) when explaining internal mechanics.\n"
        "- Bind real installed skills from `~/.agents/skills/` (`3d-animator`, `3d-high-resolution-textures`, `3d-metal-material`, `light-photorealistic-threejs-sets`, `shader-art-coding`, `threejs-shaders`, `motion-art-direction`, `animation-principles`, `real-sound`, `zack-d-3d-cinema`)."
    )


def _load_taste_summary(limit: int = 8) -> str:
    if not TASTE_LOG_PATH.is_file():
        return "No prior taste verdicts logged yet."
    rows: list[dict[str, Any]] = []
    for ln in TASTE_LOG_PATH.read_text(encoding="utf-8", errors="ignore").splitlines():
        if ln.strip():
            rows.append(json.loads(ln))
    if not rows:
        return "No prior taste verdicts logged yet."
    lines = []
    for r in rows[-limit:]:
        lines.append(f"- [{r.get('verdict','?').upper()}] ({r.get('category','general')}): {r.get('note','')}")
    return "\n".join(lines)


def load_cinematography_digest() -> str:
    """Compact digest distilled from vendored CC BY 4.0 `smixs/visual-skills` references."""
    dram = VISUAL_SKILLS_DIR / "dramaturgy.md"
    cam = VISUAL_SKILLS_DIR / "camera-lighting-vocabulary.md"
    deslop = VISUAL_SKILLS_DIR / "de-slop.md"
    has_files = dram.is_file() and cam.is_file() and deslop.is_file()
    status = "loaded_vendor_cc_by_4" if has_files else "inline_fallback"
    return (
        f"[Cinematography Craft — {status} (Serge Shima / smixs/visual-skills, CC BY 4.0)]\n"
        "- Scene Formula: desire + obstacle + space geometry + controlled gaze + editing rhythm.\n"
        "- Three-Detail Rule per shot: (1) environmental pressure, (2) body/prop micro-action, (3) recurring sound/visual motif.\n"
        "- Banned lazy words: cinematic, stunning, epic, masterpiece, ultra-realistic, beautiful lighting, dynamic camera.\n"
        "- Walter Murch Rule of Six: Emotion 51% > Story 23% > Rhythm 10% > Eye-trace 7% > 2D axis 5% > 3D space 4%.\n"
        "- Fincher camera motivation: every camera move must answer 'what changed?' — else lock frame.\n"
        "- Lighting & color: name source, direction, Kelvin/quality (e.g., cold blue-gray shadows + warm 3200K practical key + negative fill), NEVER 'nice lighting'.\n"
        "- Restraint: ONE dominant move per 5s shot, ONE primary visual language + ONE accent + ONE transition grammar per video.\n"
        "- Shared-Anchor Match-Cut (L089): begin each new scene with a visible shape, color, or action the viewer already saw. Lock its {x,y,w,h} edges across the cut on a bridge layer (`SharedShapeMatchCut`). Pick a FRESH script-native object per video (never repeat the same portal/ring cliche).\n"
        "- Hold-Until-Spoken-End: keep key numbers/hero labels still until the voice finishes saying them, then move on the next beat.\n"
        "- Causal Hinglish Narrative & Scene Grounding: link beats with 'lekin / isliye / kyunki / phir' (never flat 'aur phir also'); map abstract systems/body parts to relatable everyday analogies; list >=8 real-world objects with true scale, attachment & light source per 3D scene; place the main twist near 80% and loop the ending back to line 1 (zero greeting / follow-for-more fluff)."
        + _load_viral_dna_digest()
    )


def _select_playbook_recipe(topic: str, video_type: str | None) -> tuple[str, dict[str, Any]]:
    pb_path = CONFIG_DIR / "USER_VIDEO_PLAYBOOK.json"
    pb = load_json(pb_path)
    recipes = pb.get("videoTypeRecipes") or {}
    if video_type and video_type in recipes:
        return video_type, recipes[video_type]
    tl = topic.lower()
    mapping = [
        (("liquid", "glass", "frosted", "saas", "shorts grow", "toggle"), "liquid_glass_saas_reel"),
        (("earbud", "shoe", "nike", "quantum", "cutout", "oled", "product"), "product_hardware_cutout_oled"),
        (("pdoom", "p(doom)", "shoggoth", "foom", "chinese room"), "pdoom_mixed_media_music_video"),
        (("ai risk", "typography", "kinetic"), "ai_risk_kinetic_typography"),
        (("water", "caustic", "pebble", "ocean surface"), "water_caustics_webgl"),
        (("mars", "earth", "space", "universe", "planet", "orbit"), "space_earth_mars_3d"),
        (("minecraft", "voxel", "lyrics", "block world"), "voxel_block_lyrics_reel"),
        (("chart", "receipt", "bill", "revenue", "upi"), "data_chart_receipt_explainer"),
    ]
    for kws, key in mapping:
        if any(k in tl for k in kws) and key in recipes:
            return key, recipes[key]
    return "documentary_explainer_long_short", recipes["documentary_explainer_long_short"]


def _build_offline_blueprint(topic: str, slug: str, video_type: str, recipe: dict[str, Any], target_sec: float, mode: str) -> dict[str, Any]:
    """Deterministic offline schema-valid blueprint (CI tests / dry-run only; labeled honestly)."""
    return {
        "schemaVersion": "creative_bible.v2",
        "mode": "offline_blueprint",
        "slug": slug,
        "topic": topic,
        "videoType": video_type,
        "aspect": mode,
        "targetSec": target_sec,
        "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "tournament": {
            "concepts": [
                {"id": "C1", "title": "Contrast Hook World", "score": 8.4, "reason": "Strongest immediate visual contradiction"},
                {"id": "C2", "title": "Timeline Proof Deck", "score": 7.6, "reason": "Clear data but lower emotional surprise"},
                {"id": "C3", "title": "Single-Take Metaphor", "score": 8.0, "reason": "Memorable motif; higher 3D cost"},
            ],
            "winnerId": "C1",
        },
        "worldBible": {
            "renderingFeasibility": "2D_UI_PURE_CODE" if "glass" in video_type or "typography" in video_type else "HYBRID_PLATES_PLUS_CODE",
            "computeTarget": "github_cpu_swangle" if "glass" in video_type or "typography" in video_type else "colab_t4_egl_recommended",
            "primaryVisualLanguage": video_type,
            "paletteHex": {"bg": "#021214", "mid": "#042224", "ink": "#F8FAFC", "accent": "#75FEFF"},
            "lensFamily": "35mm natural documentary",
            "transitionGrammar": "one_cohesive_camera_push",
            "recurringMotif": "precision glass focal ring returning at loop tail",
            "audioMood": "deep sub-bass minimal bed (bgm_ticking/bgm_tension) + Enceladus VO",
        },
        "recipeConstraints": list(recipe.get("mustHave") or []),
        "viralDnaRef": "config/VIRAL_REEL_DNA.json",
        "shots": [
            {
                "id": "s01",
                "durationSec": round(min(3.5, target_sec * 0.2), 2),
                "beatJob": "change_emotion",
                "spokenLine": f"{topic} — asli kahani pehle 3 second mein.",
                "shotScale": "MCU",
                "cameraMove": "slow push-in motivated by central reveal",
                "lighting": "cool 6500K teal edge backlight, dark negative fill, crisp top-left specular rim",
                "details": {
                    "environmentalPressure": "deep dark cavity focusing gaze onto single lit subject",
                    "microAction": "primary focal element settles with damped spring overshoot",
                    "motifAnchor": "soft sub-bass drop + ring resonance",
                },
                "characterActing": {"pose": "neutral_explain", "emotion": "curious_focused", "lipSync": "vo_rig_rms_zcr"},
                "startAnchor": "tight outer halo fades in",
                "endAnchor": "subject centered at peak contrast ready for push transition",
                "bridgeElement": {
                    "type": "shape",
                    "objectFromScript": "key metric glow bar or focal lens rim",
                    "rect": {"x": 540, "y": 960, "w": 360, "h": 120},
                    "freshCheck": "unique_to_this_script",
                },
                "holdUntilSpokenEnd": True,
                "soundCue": "sub_drop + soft whoosh",
                "captionEmphasis": ["asli", "3 second"],
            }
        ],
    }


def generate_creative_bible(
    topic: str,
    slug: str,
    *,
    video_type: str | None = None,
    mode: str = "9x16",
    target_sec: float = 30.0,
    script_hint: str = "",
    offline: bool = False,
    out_path: Path | None = None,
) -> dict[str, Any]:
    """Run Showrunner 3-Concept Tournament + 4-Role Crew JSON via Gemini 8-key pool."""
    resolved_type, recipe = _select_playbook_recipe(topic, video_type)
    if offline:
        bible = _build_offline_blueprint(topic, slug, resolved_type, recipe, target_sec, mode)
    else:
        cine_digest = load_cinematography_digest()
        taste_notes = _load_taste_summary()
        pb = load_json(CONFIG_DIR / "USER_VIDEO_PLAYBOOK.json")
        sys_inst = (
            "You are a senior Film Showrunner, Screenwriter, DOP, Acting Director, and Sound Editor. "
            "Never use vague filler words ('cinematic', 'stunning', 'epic', 'masterpiece'). "
            "Obey every technical limit honestly: NO Blender/Unreal/Unity; 2D/UI renders on CPU SwANGLE; "
            "photoreal 3D/glass transmission/ARKit talking avatars MUST be flagged 'colab_t4_egl_recommended'.\n"
            f"{cine_digest}"
        )
        # Pass A: Co-Director 3-Concept Tournament + Locked World Bible
        pass_a_prompt = (
            f"Topic: {topic}\nVideo Type: {resolved_type}\nAspect: {mode}\nTarget Seconds: {target_sec}\n"
            f"Script Hint: {script_hint[:1200]}\n"
            f"User Playbook Rules (must obey): {json.dumps(recipe.get('mustHave', []), ensure_ascii=False)}\n"
            f"User Skips: {json.dumps(pb.get('userPreferences', {}).get('skippedTools', []))}\n"
            f"Recent User Taste Verdicts:\n{taste_notes}\n\n"
            "Return JSON with keys:\n"
            "  tournament: { concepts: [3 distinct concepts with id,title,hookIdea,visualMetaphor,score(0-10),feasibility,tradeoff], winnerId, whyWinner },\n"
            "  worldBible: { renderingFeasibility, computeTarget, primaryVisualLanguage, paletteHex, fonts, lensFamily, lightingKey, transitionGrammar, recurringMotif, audioMood, bannedClichés }"
        )
        pass_a = generate_json(pass_a_prompt, system_instruction=sys_inst, temperature=0.75)

        # Pass B: 4-Role Crew Shot List with STAGE start->end anchors & Murch discipline
        pass_b_prompt = (
            f"Using this LOCKED winning World Bible & Tournament:\n{json.dumps(pass_a, ensure_ascii=False)}\n\n"
            f"Topic: {topic} | Duration: {target_sec}s | Aspect: {mode}\n"
            "Write a cohesive shot-by-shot crew sheet JSON with key `shots` (array of 4-10 shots totaling ~targetSec). "
            "Each shot MUST include: id, durationSec, beatJob(change_emotion|advance_action|increase_pressure), "
            "spokenLine (natural Hinglish, zero AI slop), shotScale(ECU|CU|MCU|MS|WS|EWS|MACRO), "
            "cameraMove (answer what changed!), lighting (source + direction + Kelvin/contrast + negative fill), "
            "details({environmentalPressure, microAction, motifAnchor}), "
            "characterActing({pose, emotion, gestureCue, lipSync}), "
            "startAnchor, endAnchor, bridgeElement({type: shape|color|action, objectFromScript, rect:{x,y,w,h}, freshCheck}), "
            "holdUntilSpokenEnd(bool), realWorldObjects(list of >=8 grounded objects for 3D shots), "
            "soundCue (J/L-cut/silence/sub-bass), captionEmphasis(list of 1-3 words)."
        )
        pass_b = generate_json(pass_b_prompt, system_instruction=sys_inst, temperature=0.55)

        bible = {
            "schemaVersion": "creative_bible.v2",
            "mode": "gemini_live_multi_agent",
            "slug": slug,
            "topic": topic,
            "videoType": resolved_type,
            "aspect": mode,
            "targetSec": target_sec,
            "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "tournament": pass_a.get("tournament", {}),
            "worldBible": pass_a.get("worldBible", {}),
            "recipeConstraints": list(recipe.get("mustHave") or []),
            "shots": pass_b.get("shots", []),
        }

    if out_path is not None:
        atomic_write_json(out_path, bible)
    return bible


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Creative Brain v2: 3-concept tournament + World Bible + 4-role crew JSON.")
    ap.add_argument("--topic", required=True)
    ap.add_argument("--slug", required=True)
    ap.add_argument("--video-type", default=None)
    ap.add_argument("--mode", choices=["9x16", "16x9", "1x1"], default="9x16")
    ap.add_argument("--target-sec", type=float, default=30.0)
    ap.add_argument("--script", type=Path, default=None)
    ap.add_argument("--offline-blueprint", action="store_true")
    ap.add_argument("--out", type=Path, default=None)
    ns = ap.parse_args(argv)

    hint = ns.script.read_text(encoding="utf-8") if (ns.script and ns.script.is_file()) else ""
    out_p = ns.out or (PROJECT_ROOT / "episodes" / ns.slug / "plan" / "creative_bible.v2.json")
    try:
        bible = generate_creative_bible(
            ns.topic,
            ns.slug,
            video_type=ns.video_type,
            mode=ns.mode,
            target_sec=ns.target_sec,
            script_hint=hint,
            offline=ns.offline_blueprint,
            out_path=out_p,
        )
    except MissingGeminiKeyError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    print(json.dumps({"ok": True, "mode": bible["mode"], "videoType": bible["videoType"], "shots": len(bible["shots"]), "out": str(out_p)}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
