#!/usr/bin/env python3
"""Generate 100,000+ MeiGen-Blueprint professional design prompts locally and search/export
the bundled 1,309 curated MeiGen trending prompts without live web scraping.

Reads data/meigen-blueprint-taxonomy.json (single source of truth shared with worker.js).
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
PLUGIN_ROOT = SCRIPT_DIR.parent
DEFAULT_TAXONOMY = PLUGIN_ROOT / "data" / "meigen-blueprint-taxonomy.json"
DEFAULT_TRENDING = PLUGIN_ROOT / "data" / "meigen-trending-prompts.json"
DEFAULT_OUT = Path.home() / "meigen-prompts-library" / "meigen_design_100k.jsonl"


def bijective_stride(space_size: int, seed: int) -> int:
    if space_size <= 1:
        return 1
    step = (int(space_size * 0.6180339887) ^ (abs(seed) + 1)) % space_size
    if step < 1:
        step = 1
    while math.gcd(step, space_size) != 1:
        step = (step + 1) % space_size or 1
    return step


def safe_zone_for_aspect(aspect_ratio: str) -> str:
    ar = aspect_ratio.strip()
    if ar == "9:16":
        return (
            "Keep center 60% vertical band crystal-clear; leave top 14% and bottom-right edge "
            "uncluttered for vertical feed overlays."
        )
    if ar == "16:9":
        return (
            "Keep bottom-right corner dark, clean, and free of text or bright detail so YouTube "
            "duration timestamp badges never overlap."
        )
    return "Maintain generous 10% edge safe margins with balanced focal hierarchy and zero visual clutter."


def decode_item(
    seq: int,
    step: int,
    space_size: int,
    seed: int,
    axes: list[list[Any]],
    aspect_ratio: str,
    safe_zone: str,
    custom_topic: str = "",
    custom_hook: str = "",
) -> dict[str, Any]:
    code = (seq * step + (abs(seed) % space_size)) % space_size
    picks: list[Any] = [None] * len(axes)
    for ax in range(len(axes) - 1, -1, -1):
        arr = axes[ax]
        picks[ax] = arr[code % len(arr)]
        code //= len(arr)

    import re
    arch, style, optic, lighting, palette, material, theme = picks
    topic_text = custom_topic or theme["topic"]
    hook_text = (custom_hook or theme["hook"]).upper()
    clean_palette = re.sub(r"\s{2,}", " ", re.sub(r"\s*,\s*", ", ", re.sub(r"#[0-9A-Fa-f]{3,8}\b", "", str(palette or "")))).strip(" ,")

    prompt = re.sub(r"\s{2,}", " ", " ".join([
        f"Agency-grade professional visual composite in {aspect_ratio} composition.",
        f"{style['render_spec']}, {optic}.",
        f'Hero scene for "{topic_text}": {theme["visual"]}, staged with {arch["foreground"]}, layered over {arch["midground"]}, and set against {arch["background"]}.',
        f"Lighting and surfaces: {lighting}; {style['lighting_bias']}; rich {material} with cinematic palette of {clean_palette}.",
        f'Integrated 3D display lettering "{hook_text}" ({arch["typography"]}), bold dimensional contrast and shadow depth. {safe_zone}',
    ])).strip()

    return {
        "id": f"mg_bp_{seq + 1:06d}",
        "index": seq,
        "category": arch["category"],
        "archetype": arch["id"],
        "style_mode": style["id"],
        "aspect_ratio": aspect_ratio,
        "topic": topic_text,
        "title_hook": hook_text,
        "prompt": prompt,
    }


def export_combinatorial(args: argparse.Namespace) -> None:
    taxonomy = json.loads(Path(args.taxonomy).read_text(encoding="utf-8"))
    archetypes = taxonomy["archetypes"]
    if args.category and args.category != "all":
        filtered_arch = [a for a in archetypes if a["category"].lower() == args.category.lower()]
        if filtered_arch:
            archetypes = filtered_arch
    styles = taxonomy["style_modes"]
    if args.style_mode:
        filtered_styles = [s for s in styles if s["id"] == args.style_mode]
        if filtered_styles:
            styles = filtered_styles

    axes: list[list[Any]] = [
        archetypes,
        styles,
        taxonomy["camera_optics"],
        taxonomy["lighting_rigs"],
        taxonomy["color_palettes"],
        taxonomy["material_physics"],
        taxonomy["subject_themes"],
    ]
    space_size = 1
    for arr in axes:
        space_size *= len(arr)

    total = min(args.count, space_size - args.offset)
    step = bijective_stride(space_size, args.seed)
    safe_zone = safe_zone_for_aspect(args.aspect_ratio)

    out_path = Path(args.out).expanduser()
    out_path.parent.mkdir(parents=True, exist_ok=True)

    if args.chunk_size > 0:
        written = 0
        chunk_idx = 0
        stem = out_path.stem
        suffix = out_path.suffix or ".jsonl"
        files = []
        while written < total:
            batch_n = min(args.chunk_size, total - written)
            chunk_idx += 1
            part_path = out_path.parent / f"{stem}_part{chunk_idx:03d}{suffix}"
            with part_path.open("w", encoding="utf-8") as fh:
                for i in range(batch_n):
                    rec = decode_item(
                        args.offset + written + i,
                        step,
                        space_size,
                        args.seed,
                        axes,
                        args.aspect_ratio,
                        safe_zone,
                        args.topic,
                        args.title_hook,
                    )
                    fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
            files.append(str(part_path))
            written += batch_n
        print(json.dumps({
            "success": True,
            "mode": "chunked_batches",
            "total_generated": written,
            "chunk_size": args.chunk_size,
            "chunks_written": chunk_idx,
            "combinatorial_space": space_size,
            "first_chunk": files[0] if files else None,
            "last_chunk": files[-1] if files else None,
        }, indent=2))
        return

    with out_path.open("w", encoding="utf-8") as fh:
        for i in range(total):
            rec = decode_item(
                args.offset + i,
                step,
                space_size,
                args.seed,
                axes,
                args.aspect_ratio,
                safe_zone,
                args.topic,
                args.title_hook,
            )
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")

    print(json.dumps({
        "success": True,
        "mode": "single_jsonl",
        "total_generated": total,
        "combinatorial_space": space_size,
        "output_path": str(out_path),
        "size_bytes": out_path.stat().st_size,
    }, indent=2))


def export_trending_copy(args: argparse.Namespace) -> None:
    trending = json.loads(Path(args.trending).read_text(encoding="utf-8"))
    query_tokens = [t.lower() for t in args.query.split() if t.strip()]
    cat = (args.category or "").strip().lower()

    matched = []
    for row in trending:
        if cat and cat != "all":
            cats = [str(c).lower() for c in row.get("categories", [])]
            if not any(cat in c for c in cats):
                continue
        if query_tokens:
            hay = f"{row.get('prompt', '')} {' '.join(row.get('categories', []))} {row.get('model', '')}".lower()
            if not all(t in hay for t in query_tokens):
                continue
        matched.append(row)

    out_path = Path(args.out).expanduser()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    limit = min(args.count, len(matched)) if args.count > 0 else len(matched)
    with out_path.open("w", encoding="utf-8") as fh:
        for row in matched[:limit]:
            fh.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(json.dumps({
        "success": True,
        "mode": "trending_dataset",
        "total_source": len(trending),
        "exported": limit,
        "output_path": str(out_path),
        "size_bytes": out_path.stat().st_size,
    }, indent=2))


def main() -> None:
    parser = argparse.ArgumentParser(description="Export MeiGen trending + 100k Blueprint design prompts")
    parser.add_argument("--source", choices=["blueprint", "trending"], default="blueprint")
    parser.add_argument("--count", type=int, default=100000)
    parser.add_argument("--offset", type=int, default=0)
    parser.add_argument("--chunk-size", type=int, default=0, help="Optional batch file split size (e.g. 1000)")
    parser.add_argument("--aspect-ratio", default="16:9")
    parser.add_argument("--category", default="all")
    parser.add_argument("--style-mode", default="")
    parser.add_argument("--topic", default="")
    parser.add_argument("--title-hook", default="")
    parser.add_argument("--query", default="")
    parser.add_argument("--seed", type=int, default=7919)
    parser.add_argument("--taxonomy", default=str(DEFAULT_TAXONOMY))
    parser.add_argument("--trending", default=str(DEFAULT_TRENDING))
    parser.add_argument("--out", default=str(DEFAULT_OUT))
    args = parser.parse_args()

    if args.source == "trending":
        export_trending_copy(args)
    else:
        export_combinatorial(args)


if __name__ == "__main__":
    main()
