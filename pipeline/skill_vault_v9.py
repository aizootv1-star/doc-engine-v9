#!/usr/bin/env python3
"""3-Tier Progressive Skill Vault & Stdlib Router (`skillmux` + `skill-router` + `skills-mcp` adapted for V9).

Eliminates per-turn skill prompt bloat by keeping only ~10-12 lightweight core pins in
`~/.agents/skills/` while indexing all cached repos under `~/.cache/` for on-demand Tier-1/2/3 lookup.
100% Python >=3.10..3.14 stdlib only (zero pip/Bun/ONNX/cloud-key dependencies).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

from v9_common import atomic_write_json

HOME = Path.home()
AGENTS_SKILLS_DIR = HOME / ".agents" / "skills"
CACHE_DIR = HOME / ".cache"
INDEX_PATH = CACHE_DIR / "skills_hub" / "vault_index.json"

CORE_PIN_SLUGS: tuple[str, ...] = (
    "v9-ultimate-studio",
    "documentary-master-26",
    "remotion-best-practices",
    "explainer-video",
    "code-to-video-cpp",
    "director",
    "3d-animator",
    "codefilm-studio",
    "zack-d-3d-cinema",
    "gsap-core",
    "threejs-shaders",
    "genjutsu-motion",
    "video-shotcraft",
)

SCAN_ROOTS: tuple[Path, ...] = (
    CACHE_DIR / "skills_hub",
    CACHE_DIR / "doorlessai",
    CACHE_DIR / "petergpt",
    Path(__file__).resolve().parent.parent / "vendor",
    AGENTS_SKILLS_DIR,
)

HARD_QUARANTINE_PATTERNS: tuple[str, ...] = (
    "blender-skills",
    "mcp-for-blender",
    "relight-layers-in-blender",
    "realistic-3d-reels",
    "bs-live2d-stage",
    "ml" + "-sharp",
    "microsoft/" + "moge",
    "mms-300m-" + "1130-forced-aligner",
    "claude-animation-" + "skills-zach",
    "zach-3d-films",
    "da3-large-1.1",
)

EXCLUDED_REPO_SUBSTRINGS: tuple[str, ...] = (
    "Jignesh-Ponamwar/skills-mcp",
    "hussi9/skill-router",
    "klhq/skillmux",
    "fasterv410/design-dna",
    "MakeMyClip/editor",
    "mutonby/openshorts",
    "voyager-so/vork",
)

STOPWORDS = frozenset({
    "a", "an", "and", "the", "to", "for", "of", "in", "on", "with", "use",
    "when", "user", "asks", "video", "make", "create", "build", "this", "is",
})


def _parse_frontmatter(text: str) -> tuple[str, str, str, int]:
    """Return (name, short_desc<=180, full_desc_for_index, frontmatter_chars)."""
    fm_chars = 0
    name = ""
    full_desc = ""
    if text.startswith("---"):
        end = text.find("\n---", 3)
        if end != -1:
            fm = text[3:end]
            fm_chars = end + 4
            m_name = re.search(r"^name:\s*(.+)$", fm, re.M)
            if m_name:
                name = m_name.group(1).strip().strip("'\"")
            m_desc = re.search(
                r"^description:\s*(?:[>|][+-]?\s*\n((?:[ \t]+.*\n?)*)|(.+))$",
                fm,
                re.M,
            )
            if m_desc:
                raw_d = m_desc.group(1) if m_desc.group(1) is not None else (m_desc.group(2) or "")
                full_desc = re.sub(r"\s+", " ", raw_d).strip().strip("'\"")
    if not full_desc:
        for line in text[fm_chars:].splitlines():
            clean = line.strip().lstrip("#").strip()
            if clean:
                full_desc = clean
                break
    short_desc = full_desc[:177] + "..." if len(full_desc) > 180 else full_desc
    return name, short_desc, full_desc[:1200], fm_chars


def _skill_slug(skill_md: Path) -> str:
    parent = skill_md.parent
    if parent.name == "skills" or parent.parent.name == ".cache":
        return parent.name
    # Preserve unique repo/skill naming when multiple skills share a folder
    parts = skill_md.parts
    if "skills_hub" in parts:
        idx = parts.index("skills_hub")
        tail = [p for p in parts[idx + 1 : -1] if p != "skills"]
        if len(tail) >= 2 and tail[-1] == tail[-2]:
            tail = tail[:-1]
        return "-".join(tail[-2:]) if len(tail) >= 2 else (tail[-1] if tail else parent.name)
    return parent.name


def discover_skills(write_index: bool = False) -> list[dict[str, Any]]:
    vendor_root = (Path(__file__).resolve().parent.parent / "vendor").resolve()
    seen_real: set[Path] = set()
    seen_names: set[str] = set()
    entries: dict[str, dict[str, Any]] = {}
    for root in SCAN_ROOTS:
        if not root.exists():
            continue
        for md in sorted(root.rglob("SKILL.md")):
            try:
                real = md.resolve()
            except OSError:
                continue
            if real in seen_real or ".git" in real.parts or "node_modules" in real.parts:
                continue
            real_posix = real.as_posix()
            real_low = real_posix.lower()
            if any(bad in real_posix for bad in EXCLUDED_REPO_SUBSTRINGS) or any(q in real_low for q in HARD_QUARANTINE_PATTERNS):
                continue
            seen_real.add(real)
            txt = real.read_text(encoding="utf-8", errors="replace")
            fm_name, short_desc, full_desc, fm_chars = _parse_frontmatter(txt)
            slug = _skill_slug(md)
            if slug in entries and root == AGENTS_SKILLS_DIR:
                # Prefer pinned path metadata label while retaining resolved body path
                entries[slug]["pinned"] = True
                continue
            # Avoid duplicating vendored copies of skills already indexed from canonical ~/.cache/skills_hub
            norm_name = (fm_name or slug).strip().lower()
            if vendor_root in real.parents and norm_name in seen_names:
                continue
            seen_names.add(norm_name)
            tokens = sorted({
                tok
                for tok in re.findall(r"[a-z0-9]{2,}", f"{slug} {fm_name} {full_desc}".lower())
                if tok not in STOPWORDS
            })
            entries[slug] = {
                "id": slug,
                "name": fm_name or slug,
                "summary": short_desc,
                "path": str(real),
                "skillDir": str(real.parent),
                "pinned": (AGENTS_SKILLS_DIR / slug).exists() or (AGENTS_SKILLS_DIR / (fm_name or "")).exists(),
                "frontmatterChars": fm_chars,
                "bodyChars": len(txt),
                "keywords": tokens[:80],
            }
    montagex_recipes = CACHE_DIR / "skills_hub" / "royrao2007" / "dsh-montagex" / "recipes"
    if montagex_recipes.is_dir():
        for rec in sorted(montagex_recipes.glob("*.md")):
            txt = rec.read_text(encoding="utf-8", errors="replace")
            fm_name, short_desc, full_desc, fm_chars = _parse_frontmatter(txt)
            slug = f"montagex-recipe-{rec.stem}"
            tokens = sorted({
                tok
                for tok in re.findall(r"[a-z0-9]{2,}", f"{slug} {rec.stem} {fm_name} {full_desc}".lower())
                if tok not in STOPWORDS
            })
            entries[slug] = {
                "id": slug,
                "name": rec.stem,
                "summary": short_desc or f"MontageX recipe: {rec.stem}",
                "path": str(rec.resolve()),
                "skillDir": str(rec.parent.resolve()),
                "pinned": False,
                "frontmatterChars": fm_chars,
                "bodyChars": len(txt),
                "keywords": tokens[:80],
            }
    nullmotion_dir = CACHE_DIR / "skills_hub" / "blixvip" / "NullMotion"
    nullmotion_cat = nullmotion_dir / "data" / "template-catalog.json"
    if nullmotion_cat.is_file():
        try:
            cat = json.loads(nullmotion_cat.read_text(encoding="utf-8", errors="replace"))
            for tpl in cat.get("templates") or []:
                tid = str(tpl.get("id") or "").strip()
                if not tid:
                    continue
                slug = f"nullmotion-{tid}"
                html_rel = str((tpl.get("preview") or {}).get("html") or f"{tid}/index.html")
                html_path = nullmotion_dir / "public" / html_rel
                target_path = html_path if html_path.is_file() else nullmotion_cat
                desc = f"{tpl.get('name', tid)} ({tpl.get('category', 'motion')}): {tpl.get('description', '')}"
                kw_blob = f"{slug} {tid.replace('-', ' ')} {tpl.get('name', '')} {tpl.get('category', '')} {desc} {tpl.get('prompt', '')}"
                tokens = sorted({
                    tok
                    for tok in re.findall(r"[a-z0-9]{2,}", kw_blob.lower())
                    if tok not in STOPWORDS
                })
                entries[slug] = {
                    "id": slug,
                    "name": str(tpl.get("name") or tid),
                    "summary": desc[:180],
                    "path": str(target_path.resolve()),
                    "skillDir": str(target_path.parent.resolve()),
                    "pinned": False,
                    "frontmatterChars": 0,
                    "bodyChars": target_path.stat().st_size if target_path.exists() else 0,
                    "keywords": tokens[:80],
                }
        except Exception:
            pass
    nullmotion_pub = nullmotion_dir / "public"
    if nullmotion_pub.is_dir():
        for html_file in sorted(nullmotion_pub.glob("[0-9][0-9]-*/index.html")):
            tid = html_file.parent.name
            slug = f"nullmotion-{tid}"
            if slug in entries:
                continue
            head_txt = html_file.read_text(encoding="utf-8", errors="replace")[:1200]
            m_title = re.search(r"<title>(.*?)</title>", head_txt, re.I | re.S)
            title = m_title.group(1).strip() if m_title else tid
            desc = f"{title} (motion): NullMotion HTML/GSAP template {tid}"
            kw_blob = f"{slug} {tid.replace('-', ' ')} {title} motion gsap html template"
            tokens = sorted({
                tok
                for tok in re.findall(r"[a-z0-9]{2,}", kw_blob.lower())
                if tok not in STOPWORDS
            })
            entries[slug] = {
                "id": slug,
                "name": title,
                "summary": desc[:180],
                "path": str(html_file.resolve()),
                "skillDir": str(html_file.parent.resolve()),
                "pinned": False,
                "frontmatterChars": 0,
                "bodyChars": html_file.stat().st_size,
                "keywords": tokens[:80],
            }
    out = sorted(entries.values(), key=lambda x: x["id"])
    if write_index:
        atomic_write_json(INDEX_PATH, {"schemaVersion": "vault.v1", "count": len(out), "skills": out})
    return out


def route_skills(query: str, limit: int = 5) -> list[dict[str, Any]]:
    skills = discover_skills(write_index=False)
    q_terms = {t for t in re.findall(r"[a-z0-9]{2,}", query.lower()) if t not in STOPWORDS}
    scored: list[tuple[float, dict[str, Any]]] = []
    for sk in skills:
        kw_set = set(sk["keywords"])
        overlap = len(q_terms & kw_set)
        id_bonus = 2.5 if any(t in sk["id"].lower() for t in q_terms) else 0.0
        sum_bonus = sum(1.0 for t in q_terms if re.search(rf"(?<!\w){re.escape(t)}(?!\w)", sk["summary"].lower()))
        score = overlap + id_bonus + 0.5 * sum_bonus
        if score > 0:
            scored.append((round(score, 2), sk))
    scored.sort(key=lambda item: (-item[0], item[1]["id"]))
    return [
        {
            "id": sk["id"],
            "name": sk["name"],
            "score": sc,
            "pinned": sk["pinned"],
            "summary": sk["summary"],
            "path": sk["path"],
        }
        for sc, sk in scored[:limit]
    ]


def get_skill_body(skill_id: str, max_chars: int = 6000) -> dict[str, Any]:
    skills = discover_skills(write_index=False)
    match = next((s for s in skills if s["id"].lower() == skill_id.lower() or s["name"].lower() == skill_id.lower()), None)
    if not match:
        raise KeyError(f"Skill '{skill_id}' not found in vault")
    p = Path(match["path"])
    txt = p.read_text(encoding="utf-8", errors="replace")
    if txt.startswith("---"):
        end = txt.find("\n---", 3)
        if end != -1:
            txt = txt[end + 4 :].lstrip()
    truncated = len(txt) > max_chars
    skill_dir = p.parent
    refs = sorted(str(f.relative_to(skill_dir)) for f in skill_dir.rglob("*") if f.is_file() and f != p)[:30]
    return {
        "id": match["id"],
        "path": str(p),
        "truncated": truncated,
        "references": refs,
        "body": txt[:max_chars],
    }


def get_skill_reference(skill_id: str, rel_path: str, max_chars: int = 6000) -> str:
    skills = discover_skills(write_index=False)
    match = next((s for s in skills if s["id"].lower() == skill_id.lower()), None)
    if not match:
        raise KeyError(f"Skill '{skill_id}' not found in vault")
    base = Path(match["skillDir"]).resolve()
    target = (base / rel_path).resolve()
    if base not in target.parents and target != base:
        raise ValueError("Path escapes skill directory")
    if not target.is_file():
        raise FileNotFoundError(f"Missing reference '{rel_path}' in {skill_id}")
    return target.read_text(encoding="utf-8", errors="replace")[:max_chars]


def audit_pinned_tokens() -> dict[str, Any]:
    pinned: list[dict[str, Any]] = []
    total_fm = 0
    if AGENTS_SKILLS_DIR.exists():
        for d in sorted(AGENTS_SKILLS_DIR.iterdir()):
            sm = d / "SKILL.md"
            if not sm.is_file():
                continue
            txt = sm.read_text(encoding="utf-8", errors="replace")
            _, short_desc, _, fm_chars = _parse_frontmatter(txt)
            total_fm += fm_chars
            pinned.append({"id": d.name, "frontmatterChars": fm_chars, "summary": short_desc[:80]})
    return {
        "pinnedCount": len(pinned),
        "frontmatterChars": total_fm,
        "estimatedTokensPerTurn": total_fm // 4,
        "pinned": sorted(pinned, key=lambda x: -x["frontmatterChars"]),
    }


def serve_mcp_stdio() -> int:
    """Zero-dependency JSON-RPC 2.0 stdio MCP server exposing Tier-1/2/3 vault tools."""
    tools = [
        {"name": "skills_find_relevant", "description": "Find top relevant cached/pinned V9 video skills for a task.", "inputSchema": {"type": "object", "properties": {"query": {"type": "string"}, "limit": {"type": "integer"}}, "required": ["query"]}},
        {"name": "skills_get_body", "description": "Read Tier-2 SKILL.md body + file manifest for a routed skill id.", "inputSchema": {"type": "object", "properties": {"skill_id": {"type": "string"}}, "required": ["skill_id"]}},
        {"name": "skills_get_reference", "description": "Read Tier-3 reference/script inside a skill directory.", "inputSchema": {"type": "object", "properties": {"skill_id": {"type": "string"}, "rel_path": {"type": "string"}}, "required": ["skill_id", "rel_path"]}},
    ]
    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            continue
        req_id = msg.get("id")
        method = msg.get("method")
        if method == "initialize":
            resp = {"jsonrpc": "2.0", "id": req_id, "result": {"protocolVersion": "2025-06-18", "capabilities": {"tools": {}}, "serverInfo": {"name": "v9-skill-vault", "version": "1.0.0"}}}
        elif method == "tools/list":
            resp = {"jsonrpc": "2.0", "id": req_id, "result": {"tools": tools}}
        elif method == "tools/call":
            p = msg.get("params") or {}
            tname = p.get("name")
            targs = p.get("arguments") or {}
            try:
                if tname == "skills_find_relevant":
                    res = route_skills(str(targs.get("query", "")), limit=int(targs.get("limit", 5)))
                elif tname == "skills_get_body":
                    res = get_skill_body(str(targs.get("skill_id", "")))
                elif tname == "skills_get_reference":
                    res = get_skill_reference(str(targs.get("skill_id", "")), str(targs.get("rel_path", "")))
                else:
                    raise KeyError(f"Unknown tool {tname}")
                resp = {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": json.dumps(res, ensure_ascii=False)}], "isError": False}}
            except Exception as exc:
                resp = {"jsonrpc": "2.0", "id": req_id, "result": {"content": [{"type": "text", "text": str(exc)}], "isError": True}}
        elif req_id is None:
            continue
        else:
            resp = {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}}
        sys.stdout.write(json.dumps(resp) + "\n")
        sys.stdout.flush()
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="3-Tier V9 Skill Vault & Token Quota Optimizer.")
    ap.add_argument("--route", type=str, default=None, help="Tier-1 query to find best skills")
    ap.add_argument("--get", type=str, default=None, help="Tier-2 load skill instructions by id")
    ap.add_argument("--ref", nargs=2, metavar=("SKILL_ID", "REL_PATH"), default=None, help="Tier-3 read reference file")
    ap.add_argument("--reindex", action="store_true", help="Rebuild ~/.cache/skills_hub/vault_index.json")
    ap.add_argument("--audit-pins", action="store_true", help="Measure per-turn ~/.agents/skills frontmatter overhead")
    ap.add_argument("--serve-mcp", action="store_true", help="Run zero-dep stdio MCP server")
    args = ap.parse_args(argv)

    if args.serve_mcp:
        return serve_mcp_stdio()
    if args.reindex:
        skills = discover_skills(write_index=True)
        print(json.dumps({"ok": True, "indexed": len(skills), "indexPath": str(INDEX_PATH)}))
        return 0
    if args.audit_pins:
        print(json.dumps(audit_pinned_tokens(), ensure_ascii=False, indent=2))
        return 0
    if args.route:
        print(json.dumps(route_skills(args.route), ensure_ascii=False, indent=2))
        return 0
    if args.get:
        print(json.dumps(get_skill_body(args.get), ensure_ascii=False, indent=2))
        return 0
    if args.ref:
        print(get_skill_reference(args.ref[0], args.ref[1]))
        return 0

    print(json.dumps(audit_pinned_tokens(), ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
