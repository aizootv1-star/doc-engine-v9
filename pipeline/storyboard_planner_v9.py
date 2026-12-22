#!/usr/bin/env python3
"""Pre-Render Storyboard Planner & Anti-Slop Visual Diversity Gate (Phone-Safe PIL).

Runs in <0.5s with ZERO Chromium/GPU/FFmpeg load on Termux ARM64.
Generates before ANY paid TTS or Cloud render:
  1. `director_plan.json`  — Complete routing + quantitative anti-slop diversity score
  2. `director_plan.md`    — Concise approval brief (Channel, Language, Platforms, Beats)
  3. `storyboard_sheet.png` — Visual storyboard contact grid previewing every beat's polarity,
                              family badge, camera lens, look/move tags, headline, and safe-zone.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from director_4pass_v9 import evaluate_director_4pass
from v9_common import CONFIG_DIR, DARK_POLARITY_MODULES, atomic_write_json, load_json

MANIFEST_PATH = CONFIG_DIR / "factory_manifest.json"

FAMILY_COLORS: dict[str, str] = {
    "3d_world": "#2563EB",
    "data_ui": "#059669",
    "editorial": "#C8321A",
    "motion_vector": "#D97706",
    "host_narrative": "#7C3AED",
    "other": "#475569",
}


def load_factory_manifest() -> dict[str, Any]:
    if MANIFEST_PATH.is_file():
        return load_json(MANIFEST_PATH)
    return {"schemaVersion": "factory.v1", "visualFamilies": {}, "antiSlopPolicy": {}, "languages": {}, "platforms": {}}


def module_to_family(mod_name: str, manifest: dict[str, Any] | None = None) -> str:
    mf = manifest or load_factory_manifest()
    for fam, mods in (mf.get("visualFamilies") or {}).items():
        if mod_name in mods:
            return fam
    return "other"


def audit_anti_slop(
    episode: dict[str, Any],
    manifest: dict[str, Any] | None = None,
) -> dict[str, Any]:
    mf = manifest or load_factory_manifest()
    pol = mf.get("antiSlopPolicy") or {}
    beats = list(episode.get("beats") or [])
    niche = str(episode.get("niche") or "main")

    mods = [str(b.get("visualModule") or "") for b in beats]
    families = [module_to_family(m, mf) for m in mods]
    unique_mods = len(set(mods))
    unique_fams = sorted(set(families))
    counts = Counter(mods)

    issues: list[str] = []
    warnings: list[str] = []
    score = 100

    if not beats:
        return {
            "verdict": "FAIL",
            "diversityScore": 0,
            "beatCount": 0,
            "uniqueModules": 0,
            "familiesUsed": [],
            "issues": ["Zero beats in episode"],
            "warnings": [],
        }

    # 1. Consecutive repeats & ABAB ping-pong
    for i in range(1, len(mods)):
        if mods[i] == mods[i - 1]:
            issues.append(f"Consecutive repeat at beat {i + 1}: '{mods[i]}'")
            score -= 20
        if i >= 2 and mods[i] == mods[i - 2] and len(beats) >= 6:
            warnings.append(f"ABAB ping-pong pattern at beat {i + 1}: '{mods[i]}'")
            score -= 6

    # 2. Max same module cap per 10 beats
    cap = max(2, int(pol.get("maxSameModulePer10Beats", 2)) * max(1, math.ceil(len(beats) / 10)))
    for mod, cnt in counts.items():
        if len(beats) >= 5 and cnt > cap:
            issues.append(f"Lazy repetition: '{mod}' used {cnt}x (cap {cap} for {len(beats)} beats)")
            score -= 15

    # 3. Minimum module & visual-family diversity (6+ beats)
    if len(beats) >= 6:
        min_u = int(pol.get("minUniqueModulesFor6PlusBeats", 4))
        if unique_mods < min_u:
            issues.append(f"Low variety: only {unique_mods} unique modules (need >= {min_u})")
            score -= 20
        min_f = int(pol.get("minVisualFamiliesMainChannel", 3)) if niche == "main" else int(pol.get("minVisualFamiliesFor6PlusBeats", 2))
        if len(unique_fams) < min_f:
            issues.append(f"Narrow visual family mix: {unique_fams} (need >= {min_f} families for '{niche}')")
            score -= 18

    # 4. Hook pacing & banned AI-slop filler clichés
    hook_max = float(pol.get("hookMaxSec", 6.0))
    first_dur = float(beats[0].get("durationSec") or 0.0)
    if first_dur > hook_max + 0.2:
        warnings.append(f"Opening hook beat is {first_dur:.1f}s (> {hook_max:.1f}s retention target)")
        score -= 5

    cliches = [str(c).lower() for c in (pol.get("bannedClichePhrases") or [])]
    cliche_hits: list[str] = []
    for idx, b in enumerate(beats):
        nar_low = str(b.get("narration") or "").lower()
        for phrase in cliches:
            if phrase and re.search(rf"(?<!\w){re.escape(phrase)}(?!\w)", nar_low):
                cliche_hits.append(f"beat {idx + 1}: '{phrase}'")
                score -= 12
        hold = float(b.get("maxStaticHoldSec") or 2.0)
        if b.get("hostMode") == "NONE" and hold > float(pol.get("maxStaticHoldSecWithoutHost", 2.2)) + 0.05:
            warnings.append(f"beat {idx + 1}: static hold {hold:.1f}s exceeds 2.2s")
            score -= 5

    if cliche_hits:
        issues.append(f"AI-slop cliché phrases detected: {', '.join(cliche_hits)}")

    # 5. Bonus for rich 3D/data/motion upgrades
    rich_tags = sum(
        1
        for b in beats
        if (b.get("visualData") or {}).get("lookStyle3d")
        or (b.get("visualData") or {}).get("moveWeight")
        or (b.get("visualData") or {}).get("chartVariant")
        or (b.get("visualData") or {}).get("gsapPreset")
        or (b.get("visualData") or {}).get("splatPath")
    )
    score = max(0, min(100, score + min(10, rich_tags * 2)))
    verdict = "PASS" if not issues else "NEEDS_REVISION"

    return {
        "verdict": verdict,
        "diversityScore": score,
        "beatCount": len(beats),
        "uniqueModules": unique_mods,
        "familiesUsed": unique_fams,
        "richUpgradeBeats": rich_tags,
        "clicheHits": cliche_hits,
        "issues": issues,
        "warnings": warnings,
    }


def _load_font(size: int) -> ImageFont.ImageFont:
    for fp in (
        "/data/user/0/ai.antigem/files/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/system/fonts/Roboto-Bold.ttf",
    ):
        if Path(fp).is_file():
            try:
                return ImageFont.truetype(fp, size=size)
            except OSError:
                pass
    return ImageFont.load_default()


def _wrap(text: str, width_chars: int = 34, max_lines: int = 3) -> list[str]:
    clean = re.sub(r"\[CLAIM:[^\]]+\]", "", text).strip()
    words = clean.split()
    lines: list[str] = []
    cur = ""
    for w in words:
        if not cur:
            cur = w
        elif len(cur) + 1 + len(w) <= width_chars:
            cur = f"{cur} {w}"
        else:
            lines.append(cur)
            cur = w
            if len(lines) >= max_lines:
                break
    if cur and len(lines) < max_lines:
        lines.append(cur)
    return lines


def render_storyboard_sheet(
    episode: dict[str, Any],
    audit: dict[str, Any],
    out_png: Path,
    language: str = "hinglish",
    platforms: list[str] | None = None,
) -> Path:
    mf = load_factory_manifest()
    beats = list(episode.get("beats") or [])
    plats = platforms or ["youtube_long"]
    n = max(1, len(beats))
    cols = 3 if n >= 5 else min(2, n)
    rows = math.ceil(n / cols)

    card_w, card_h = 460, 290
    gap = 20
    pad = 28
    header_h = 114
    W = pad * 2 + cols * card_w + (cols - 1) * gap
    H = header_h + pad + rows * card_h + (rows - 1) * gap + pad

    img = Image.new("RGB", (W, H), "#EAE4D7")
    draw = ImageDraw.Draw(img)
    f_title = _load_font(26)
    f_sub = _load_font(15)
    f_card_b = _load_font(17)
    f_card = _load_font(14)
    f_sm = _load_font(12)

    # Top studio banner (two metadata lines + right-aligned badge, zero overlap)
    draw.rectangle([0, 0, W, header_h], fill="#14110E")
    slug = str(episode.get("slug") or "episode")
    niche = str(episode.get("niche") or "main")
    score_col = "#22C55E" if audit["verdict"] == "PASS" else "#EF4444"
    draw.text((pad, 16), f"STORYBOARD PLAN  //  {slug.upper()}  [{niche.upper()}]", fill="#FBF8F0", font=f_title)
    draw.text(
        (pad, 54),
        f"LANG: {language.upper()}   |   PLATFORMS: {', '.join(plats)}",
        fill="#CBD5E1",
        font=f_sub,
    )
    draw.text(
        (pad, 78),
        f"BEATS: {len(beats)}   |   UNIQUE MODS: {audit['uniqueModules']}   |   FAMILIES: {len(audit['familiesUsed'])}",
        fill="#94A3B8",
        font=f_sm,
    )
    badge_txt = f"ANTI-SLOP: {audit['verdict']} ({audit['diversityScore']}/100)"
    draw.rectangle([W - 320, 30, W - pad, 82], fill=score_col)
    draw.text((W - 302, 47), badge_txt, fill="#111215", font=f_sub)

    t_cursor = 0.0
    for idx, b in enumerate(beats):
        r = idx // cols
        c = idx % cols
        x0 = pad + c * (card_w + gap)
        y0 = header_h + pad + r * (card_h + gap)
        x1, y1 = x0 + card_w, y0 + card_h

        mod = str(b.get("visualModule") or "StudioHero3D")
        fam = module_to_family(mod, mf)
        fam_hex = FAMILY_COLORS.get(fam, "#475569")
        is_dark = mod in DARK_POLARITY_MODULES or b.get("lightingMode") in {"polar_crimson_dark", "gobo_blinds"}
        bg = "#141821" if is_dark else "#FBF8F0"
        fg = "#F8FAFC" if is_dark else "#14110E"
        sub_fg = "#CBD5E1" if is_dark else "#44403C"

        # Hard litho offset shadow + 2px crisp border
        draw.rectangle([x0 + 5, y0 + 5, x1 + 5, y1 + 5], fill="#14110E")
        draw.rectangle([x0, y0, x1, y1], fill=bg, outline="#14110E", width=2)
        draw.rectangle([x0, y0, x1, y0 + 36], fill=fam_hex)

        dur = float(b.get("durationSec") or 4.0)
        act = str(b.get("narrativeAct") or "BEAT")
        draw.text((x0 + 12, y0 + 9), f"#{idx + 1:02d}  {t_cursor:.1f}-{t_cursor + dur:.1f}s  |  {fam.upper()}  |  {act}", fill="#FFFFFF", font=f_sm)
        t_cursor += dur

        vd = b.get("visualData") or {}
        tags = [str(vd.get("lensCombo") or "s35-35")]
        if vd.get("lookStyle3d"):
            tags.append(f"look:{vd['lookStyle3d']}")
        if vd.get("moveWeight"):
            tags.append(f"move:{vd['moveWeight']}")
        if vd.get("chartVariant"):
            tags.append(f"chart:{vd['chartVariant']}")
        if vd.get("gsapPreset"):
            tags.append(f"gsap:{vd['gsapPreset']}")
        if vd.get("splatPath"):
            tags.append("3DGS")
        if vd.get("enablePostFx"):
            tags.append("N8AO/AgX")
        if vd.get("renderEngine") and vd.get("renderEngine") not in {"remotion", "remotion-v9", "three"}:
            tags.append(str(vd["renderEngine"]))

        draw.text((x0 + 14, y0 + 48), mod, fill=fam_hex if not is_dark else "#93C5FD", font=f_card_b)
        draw.text((x0 + 14, y0 + 74), f"HOST: {b.get('hostMode', 'NONE')}  |  TRANS: {b.get('transitionType', 'cut')}", fill=sub_fg, font=f_sm)
        draw.text((x0 + 14, y0 + 96), " • ".join(tags)[:56], fill="#C8321A" if not is_dark else "#FCD34D", font=f_sm)

        head = str((b.get("typography") or {}).get("headline") or vd.get("statValue") or b.get("id") or "")
        draw.text((x0 + 14, y0 + 126), head[:42], fill=fg, font=f_card_b)

        nar_lines = _wrap(str(b.get("narration") or ""), width_chars=48, max_lines=3)
        for li, line in enumerate(nar_lines):
            draw.text((x0 + 14, y0 + 160 + li * 20), line, fill=sub_fg, font=f_card)

        # Safe-zone caption bar indicator
        draw.rectangle([x0 + 10, y1 - 38, x1 - 10, y1 - 10], fill="#1E293B" if not is_dark else "#0F172A", outline="#14110E", width=1)
        draw.text((x0 + 18, y1 - 31), f"CAPTION SAFE ZONE  |  BGM: {b.get('bgmStem', 'bgm.mp3')}", fill="#F8FAFC", font=f_sm)

    out_png.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_png, format="PNG")
    return out_png


def build_storyboard_plan(
    episode: dict[str, Any],
    out_dir: Path,
    language: str = "hinglish",
    platforms: list[str] | None = None,
) -> dict[str, Any]:
    mf = load_factory_manifest()
    plats = platforms or ["youtube_long"]
    audit = audit_anti_slop(episode, mf)
    dir_check = evaluate_director_4pass(episode)
    out_dir.mkdir(parents=True, exist_ok=True)

    dir_sheet_path = out_dir / "direction_sheet.md"
    dir_sheet_path.write_text(dir_check["markdown"], encoding="utf-8")

    sheet_path = render_storyboard_sheet(episode, audit, out_dir / "storyboard_sheet.png", language=language, platforms=plats)
    plan_json = {
        "schemaVersion": "director_plan.v1",
        "slug": episode.get("slug"),
        "title": episode.get("title"),
        "niche": episode.get("niche"),
        "language": language,
        "platforms": plats,
        "antiSlopAudit": audit,
        "director4Pass": {
            "score": dir_check["score"],
            "maxScore": dir_check["maxScore"],
            "passed": dir_check["passed"],
            "directionSheet": str(dir_sheet_path),
            "checks": dir_check["checks"],
        },
        "storyboardSheet": str(sheet_path),
        "beats": [
            {
                "id": b.get("id"),
                "durationSec": b.get("durationSec"),
                "visualModule": b.get("visualModule"),
                "family": module_to_family(str(b.get("visualModule") or ""), mf),
                "hostMode": b.get("hostMode"),
                "transitionType": b.get("transitionType"),
                "renderEngine": (b.get("visualData") or {}).get("renderEngine", "remotion-v9"),
                "headline": (b.get("typography") or {}).get("headline"),
                "lookStyle3d": (b.get("visualData") or {}).get("lookStyle3d"),
                "moveWeight": (b.get("visualData") or {}).get("moveWeight"),
                "chartVariant": (b.get("visualData") or {}).get("chartVariant"),
                "gsapPreset": (b.get("visualData") or {}).get("gsapPreset"),
            }
            for b in (episode.get("beats") or [])
        ],
    }
    atomic_write_json(out_dir / "director_plan.json", plan_json)

    md_lines = [
        f"# Director Plan & Storyboard — `{episode.get('slug')}`",
        "",
        f"- **Channel / Niche:** `{episode.get('niche')}`",
        f"- **Language:** `{language}` · **Platforms:** `{', '.join(plats)}`",
        f"- **Anti-Slop Audit:** **{audit['verdict']} ({audit['diversityScore']}/100)** · Unique Modules: `{audit['uniqueModules']}` · Families: `{', '.join(audit['familiesUsed'])}`",
        f"- **4-Pass Director Self-Check:** **{'PASS' if dir_check['passed'] else 'FAIL'} ({dir_check['score']}/10)** · Sheet: `{dir_sheet_path}`",
        f"- **Preview Image:** `{sheet_path}`",
        "",
        "| # | Beat | Sec | Family | Module | Host | Extras |",
        "|---:|---|---:|---|---|---|---|",
    ]
    for idx, b in enumerate(plan_json["beats"], 1):
        extras = ", ".join(filter(None, [b["lookStyle3d"], b["moveWeight"], b["chartVariant"], b["gsapPreset"], b["renderEngine"]]))
        md_lines.append(f"| {idx} | `{b['id']}` | {b['durationSec']} | `{b['family']}` | `{b['visualModule']}` | `{b['hostMode']}` | {extras} |")
    if audit["issues"]:
        md_lines.extend(["", "## Anti-Slop Issues (Fix Before Render)"] + [f"- {x}" for x in audit["issues"]])
    if audit["warnings"]:
        md_lines.extend(["", "## Warnings"] + [f"- {x}" for x in audit["warnings"]])
    (out_dir / "director_plan.md").write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    return plan_json


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Generate Director Plan, Anti-Slop Audit & PIL Storyboard Sheet.")
    ap.add_argument("--episode", required=True, type=Path, help="Path to episode.v9.json")
    ap.add_argument("--out-dir", type=Path, default=None, help="Output directory (defaults to <ep_dir>/plan)")
    ap.add_argument("--lang", default="hinglish", choices=("hinglish", "hi", "en"))
    ap.add_argument("--platforms", default="youtube_long", help="Comma-separated platforms (youtube_long,youtube_shorts,instagram_reels,facebook_reels)")
    ap.add_argument("--strict", action="store_true", help="Exit 1 if anti-slop verdict != PASS")
    ap.add_argument("--compact", "-q", action="store_true")
    args = ap.parse_args(argv)

    ep = load_json(args.episode)
    out_dir = args.out_dir or (args.episode.parent / "plan")
    plats = [x.strip() for x in args.platforms.split(",") if x.strip()]
    plan = build_storyboard_plan(ep, out_dir, language=args.lang, platforms=plats)
    if args.compact:
        print(json.dumps({
            "verdict": plan["antiSlopAudit"]["verdict"],
            "score": plan["antiSlopAudit"]["diversityScore"],
            "uniqueModules": plan["antiSlopAudit"]["uniqueModules"],
            "families": plan["antiSlopAudit"]["familiesUsed"],
            "sheet": plan["storyboardSheet"],
        }))
    else:
        print(f"STORYBOARD READY -> {plan['storyboardSheet']}  [{plan['antiSlopAudit']['verdict']} {plan['antiSlopAudit']['diversityScore']}/100]")
    if args.strict and plan["antiSlopAudit"]["verdict"] != "PASS":
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
