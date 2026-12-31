#!/usr/bin/env python3
"""Zero-SaaS Local BM25/RAG Search (`build-your-own-x` RAG from Scratch pattern).

Searches locally (0 API calls, 0 extra pinned tokens, works offline on Termux) across:
  1. skills : `~/.cache/skills_hub/vault_index.json` (383 indexed vault skills, 8-pack SKILL_PACK_MAP.json)
  2. byox   : `~/.cache/skills_hub/codecrafters-io/build-your-own-x/README.md` (390 links, 31 categories)
  3. topics : `config/byox_topic_bank.json` (evergreen high-RPM series bank)
  4. facts  : `episodes/*/research.json` (verified episode fact ledgers)

Usage:
  python3 pipeline/local_skill_rag.py --query "underwater ocean water shader" --top 6
  python3 pipeline/local_skill_rag.py --query "ray tracing refraction" --source byox --json
  python3 pipeline/local_skill_rag.py --query "database index" --source topics --json
"""

from __future__ import annotations

import argparse
import json
import math
import re
from collections import Counter
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
SKILLS_HUB = Path.home() / ".cache" / "skills_hub"
VAULT_INDEX = SKILLS_HUB / "vault_index.json"
BYOX_README = SKILLS_HUB / "codecrafters-io" / "build-your-own-x" / "README.md"
TOPIC_BANK = ROOT_DIR / "config" / "byox_topic_bank.json"
SKILL_PACK_MAP = ROOT_DIR / "config" / "SKILL_PACK_MAP.json"
EPISODES_DIR = ROOT_DIR / "episodes"


def _load_pack_lookup() -> tuple[dict[str, str], set[str]]:
    """Return (rel_or_suffix -> pack_name, quarantined_rel_or_suffix_set) from SKILL_PACK_MAP.json."""
    if not SKILL_PACK_MAP.is_file():
        return {}, set()
    try:
        data = json.loads(SKILL_PACK_MAP.read_text(encoding="utf-8"))
    except Exception:
        return {}, set()
    pack_map: dict[str, str] = {}
    quarantined: set[str] = set()
    for pack_name, rels in (data.get("domainPacks") or {}).items():
        for r in rels or []:
            pack_map[str(r).lower()] = str(pack_name)
    for rels in (data.get("quarantine") or {}).values():
        for r in rels or []:
            quarantined.add(str(r).lower())
    for pin_name in data.get("pinnedSkills") or []:
        pack_map[f"pin:{str(pin_name).lower()}"] = "pinned_power_pack"
    return pack_map, quarantined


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


def is_quarantined_skill(path_str: str, title: str = "") -> bool:
    blob = f"{path_str} {title}".replace("\\", "/").lower()
    return any(pat in blob for pat in HARD_QUARANTINE_PATTERNS)


def _classify_path(path_str: str, title: str, pack_map: dict[str, str], quarantined: set[str]) -> tuple[str, bool]:
    if is_quarantined_skill(path_str, title):
        return "quarantined", True
    norm = path_str.replace("\\", "/").lower()
    if "/files/home/" in norm:
        rel = norm.split("/files/home/", 1)[1]
    else:
        rel = norm
    if rel in quarantined or any(rel.endswith(q) or q.endswith(rel) for q in quarantined if len(q) > 10):
        return "quarantined", True
    if rel in pack_map:
        return pack_map[rel], False
    for q_rel, pname in pack_map.items():
        if not q_rel.startswith("pin:") and len(q_rel) > 10 and (rel.endswith(q_rel) or q_rel.endswith(rel)):
            return pname, False
    norm_title = title.strip().lower().replace("_", "-")
    if f"pin:{norm_title}" in pack_map or f"pin:{title.strip().lower()}" in pack_map:
        return "pinned_power_pack", False
    return "general_video", False

TOKEN_RE = re.compile(r"[A-Za-z0-9\u0900-\u097F+#]+")
STOP = {
    "the", "a", "an", "of", "for", "to", "in", "on", "and", "or", "is", "are",
    "with", "your", "from", "by", "as", "at", "it", "how", "build", "own",
}


def tokenize(text: str) -> list[str]:
    from style_decision_engine import DEVANAGARI_CONCEPT_MAP  # type: ignore

    out: list[str] = []
    for t in TOKEN_RE.findall(text):
        tl = t.lower()
        if len(tl) > 1 and tl not in STOP:
            out.append(tl)
            if tl in DEVANAGARI_CONCEPT_MAP:
                out.append(DEVANAGARI_CONCEPT_MAP[tl])
    return out


def load_skill_docs(pack_filter: str | None = None) -> list[dict[str, Any]]:
    docs: list[dict[str, Any]] = []
    seen_titles: set[str] = set()
    pack_map, quarantined = _load_pack_lookup()
    # Exclude non-video coding/devops/admin skills so video recipes stay 100% filmmaking/motion/audio craft!
    excluded_non_video = (
        "test-driven-development", "code-review-and-quality", "systematic-debugging",
        "a11y-debugging", "cookie-debugging", "memory-leak-debugging", "firebase",
        "firestore", "xcode-", "android-", "git-", "pr-review", "security-rules",
        "career-ops", "supabase", "prisma", "docker", "gstack", "bmad", "gsd-",
        "debug-optimize-lcp", "chrome-devtools", "inspect-in-devtools", "troubleshooting",
        "setup-", "deploy-", "backend-", "sql-", "auth-",
    )
    if VAULT_INDEX.is_file():
        try:
            raw = json.loads(VAULT_INDEX.read_text(encoding="utf-8"))
        except Exception:
            raw = {}
        entries = raw.get("skills") or raw.get("entries") or raw if isinstance(raw, dict) else raw
        if isinstance(entries, dict):
            entries = list(entries.values())
        for e in entries if isinstance(entries, list) else []:
            if not isinstance(e, dict):
                continue
            title = str(e.get("name") or e.get("id") or "")
            tl = title.strip().lower()
            if any(bad in tl for bad in excluded_non_video):
                continue
            path = str(e.get("path") or "")
            dpack, is_q = _classify_path(path, title, pack_map, quarantined)
            if is_q:
                continue
            if pack_filter and dpack != pack_filter:
                continue
            desc = str(e.get("description") or e.get("summary") or "")
            repo = str(e.get("repo") or e.get("source") or "")
            text = f"{title} {dpack.replace('_', ' ')} {repo} {desc}"
            seen_titles.add(tl)
            docs.append({
                "source": "skills",
                "title": title,
                "category": repo,
                "domainPack": dpack,
                "snippet": desc[:220],
                "ref": path,
                "text": text,
            })
    # Cloud/CI fallback: always scan git-tracked docs/skills + vendored SKILL.md even when ~/.cache/skills_hub is absent!
    for scan_root, cat_name in ((ROOT_DIR / "docs" / "skills", "repo_docs"), (ROOT_DIR / "vendor", "vendor")):
        if not scan_root.is_dir():
            continue
        for sm in sorted(scan_root.rglob("SKILL.md")):
            parent = sm.parent.name
            if parent.lower() in seen_titles:
                continue
            rel_ref = str(sm.relative_to(ROOT_DIR))
            dpack, is_q = _classify_path(str(sm), parent, pack_map, quarantined)
            if is_q:
                continue
            if pack_filter and dpack != pack_filter:
                continue
            head = sm.read_text(encoding="utf-8", errors="replace")[:900]
            clean_head = re.sub(r"\s+", " ", head.replace("---", " ")).strip()
            seen_titles.add(parent.lower())
            docs.append({
                "source": "skills",
                "title": parent,
                "category": cat_name,
                "domainPack": dpack,
                "snippet": clean_head[:220],
                "ref": rel_ref,
                "text": f"{parent.replace('-', ' ').replace('_', ' ')} {dpack.replace('_', ' ')} {clean_head[:600]}",
            })
    return docs


def load_hf_block_docs() -> list[dict[str, Any]]:
    """Index the 29 curated vendored HyperFrames registry blocks so visual scripts attach them automatically."""
    bdir = ROOT_DIR / "vendor" / "hyperframes_motion" / "blocks"
    if not bdir.is_dir():
        return []
    docs: list[dict[str, Any]] = []
    for sub in sorted(bdir.iterdir()):
        if not sub.is_dir():
            continue
        meta_p = sub / "registry-item.json"
        desc = ""
        title = sub.name
        if meta_p.is_file():
            try:
                meta = json.loads(meta_p.read_text(encoding="utf-8"))
                title = str(meta.get("title") or meta.get("name") or sub.name)
                desc = str(meta.get("description") or "")
            except Exception:
                pass
        htmls = sorted(sub.glob("*.html"))
        ref_path = str((htmls[0] if htmls else (meta_p if meta_p.is_file() else sub)).relative_to(ROOT_DIR))
        slug_words = sub.name.replace("-", " ")
        docs.append({
            "source": "hf_blocks",
            "title": title,
            "category": "hyperframes_block",
            "snippet": (desc or f"HyperFrames block {sub.name}")[:220],
            "ref": ref_path,
            "text": f"{slug_words} {title} {desc} hyperframes motion block",
        })
    return docs


def load_byox_docs() -> list[dict[str, Any]]:
    if not BYOX_README.is_file():
        return []
    lines = BYOX_README.read_text(encoding="utf-8", errors="replace").splitlines()
    category = "General"
    docs: list[dict[str, Any]] = []
    link_re = re.compile(r"\[([^\]]+)\]\((https?://[^)]+)\)")
    for ln in lines:
        m_cat = re.match(r"^####\s+(.+)$", ln.strip())
        if m_cat:
            category = m_cat.group(1).replace("Build your own ", "").strip("` ")
            continue
        stripped = ln.strip()
        if (stripped.startswith("* ") or stripped.startswith("- ")) and "](http" in stripped:
            links = link_re.findall(stripped)
            clean_txt = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", stripped[2:])
            clean_txt = re.sub(r"[*_`]", "", clean_txt)
            url = links[0][1] if links else ""
            docs.append({
                "source": "byox",
                "title": clean_txt[:140],
                "category": category,
                "snippet": f"[{category}] {clean_txt[:200]}",
                "ref": url,
                "text": f"{category} {clean_txt}",
            })
    return docs


def load_topic_docs() -> list[dict[str, Any]]:
    if not TOPIC_BANK.is_file():
        return []
    try:
        data = json.loads(TOPIC_BANK.read_text(encoding="utf-8"))
    except Exception:
        return []
    docs: list[dict[str, Any]] = []
    for item in data.get("series", []):
        title = item.get("episode_title", "")
        cat = item.get("category", "")
        hook = item.get("hinglish_hook", "")
        track = item.get("recommended_track", "")
        refs = item.get("reference_urls", [])
        docs.append({
            "source": "topics",
            "title": title,
            "category": cat,
            "snippet": f"[{track}] {hook}",
            "ref": refs[0] if refs else "",
            "text": f"{cat} {title} {hook} {track} {' '.join(item.get('keywords', []))}",
        })
    return docs


def load_fact_docs() -> list[dict[str, Any]]:
    if not EPISODES_DIR.is_dir():
        return []
    docs: list[dict[str, Any]] = []
    for rp in sorted(EPISODES_DIR.glob("*/research.json")):
        try:
            data = json.loads(rp.read_text(encoding="utf-8"))
        except Exception:
            continue
        ep = rp.parent.name
        facts = data.get("facts") or data.get("claims") or []
        for idx, f in enumerate(facts):
            if isinstance(f, dict):
                txt = str(f.get("claim") or f.get("fact") or f.get("text") or "")
                src = str(f.get("source") or f.get("url") or str(rp))
            else:
                txt = str(f)
                src = str(rp)
            if txt.strip():
                docs.append({
                    "source": "facts",
                    "title": f"{ep}#fact-{idx + 1}",
                    "category": ep,
                    "snippet": txt[:220],
                    "ref": src,
                    "text": f"{ep} {txt}",
                })
    return docs


def bm25_search(query: str, docs: list[dict[str, Any]], top_k: int = 8, k1: float = 1.5, b: float = 0.75) -> list[dict[str, Any]]:
    q_toks = tokenize(query)
    if not q_toks or not docs:
        return []

    doc_tokens = [tokenize(d["text"]) for d in docs]
    doc_lens = [len(t) for t in doc_tokens]
    avgdl = sum(doc_lens) / max(1, len(doc_lens))
    N = len(docs)

    df: Counter[str] = Counter()
    for toks in doc_tokens:
        for t in set(toks):
            df[t] += 1

    scored: list[tuple[float, dict[str, Any]]] = []
    for d, toks, dl in zip(docs, doc_tokens, doc_lens):
        if dl == 0:
            continue
        tf = Counter(toks)
        score = 0.0
        for qt in q_toks:
            freq = tf.get(qt, 0)
            if freq == 0:
                continue
            idf = math.log(1.0 + (N - df[qt] + 0.5) / (df[qt] + 0.5))
            denom = freq + k1 * (1.0 - b + b * dl / max(1.0, avgdl))
            score += idf * (freq * (k1 + 1.0)) / denom
        if score > 0:
            scored.append((score, {k: v for k, v in d.items() if k != "text"} | {"score": round(score, 4)}))

    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in scored[:top_k]]


def load_lemo_extras_docs() -> list[dict[str, Any]]:
    """Index MIT-only `vendor/lemo_extras/` QA, tools, archival, audio & shader refs (0 pinned tokens)."""
    ldir = ROOT_DIR / "vendor" / "lemo_extras"
    if not ldir.is_dir():
        return []
    desc_map = {
        "qa": "QA motion rhythm flicker camcheck rescheck holdcheck mixcheck audiocheck lowcheck sub-bass onset",
        "tools": "geometry vision SDF marching squares Zhang-Suen skeleton handwriting SVG font foley grain shadow bake solar sun homography thermal heatloss",
        "archival": "Wikimedia Commons archival documentary PDF video excerpt license credit fetcher",
        "music_tools": "optional librosa beat-jump music loop editor analyze self-similarity",
        "core_audio": "sampled real instruments orchestra folk plucked strings physical modeling Karplus-Strong procedural foley 48kHz",
        "shader_refs": "shader WebGL Three.js dual-energy X-ray thermal camera infrared ironbow Bayer 1-bit dither woodcut hatching engraving burin whiteboard stroke wind flow-field agent simulation",
    }
    docs: list[dict[str, Any]] = []
    for sub in ("qa", "tools", "archival", "music_tools", "core_audio", "shader_refs"):
        sdir = ldir / sub
        if not sdir.is_dir():
            continue
        for p in sorted(sdir.iterdir()):
            if not p.is_file() or p.suffix.lower() not in (".py", ".js", ".mjs"):
                continue
            head = p.read_text(encoding="utf-8", errors="replace")[:500]
            clean_head = re.sub(r"\s+", " ", head).strip()
            slug = f"lemo-{sub}-{p.stem}"
            docs.append({
                "source": "lemo_mit",
                "title": f"{sub}/{p.name}",
                "category": f"lemo_extras/{sub}",
                "snippet": clean_head[:200],
                "ref": str(p.relative_to(ROOT_DIR)),
                "text": f"{slug.replace('-', ' ').replace('_', ' ')} {p.stem.replace('_', ' ')} {desc_map[sub]} {clean_head[:400]}",
            })
    return docs


def search_hub(query: str, source: str = "all", top_k: int = 8, pack: str | None = None) -> dict[str, Any]:
    docs: list[dict[str, Any]] = []
    if source in ("all", "skills"):
        docs.extend(load_skill_docs(pack_filter=pack))
    if not pack and source in ("all", "hf_blocks"):
        docs.extend(load_hf_block_docs())
    if not pack and source in ("all", "lemo_mit"):
        docs.extend(load_lemo_extras_docs())
    if not pack and source in ("all", "byox"):
        docs.extend(load_byox_docs())
    if not pack and source in ("all", "topics"):
        docs.extend(load_topic_docs())
    if not pack and source in ("all", "facts"):
        docs.extend(load_fact_docs())
    hits = bm25_search(query, docs, top_k=top_k)
    return {
        "query": query,
        "source": source,
        "pack": pack,
        "corpus_size": len(docs),
        "hits_count": len(hits),
        "hits": hits,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Local BM25 RAG across skills, build-your-own-x, topics, and fact ledgers")
    ap.add_argument("--query", "-q", required=True, help="Search query")
    ap.add_argument("--source", choices=["all", "skills", "hf_blocks", "lemo_mit", "byox", "topics", "facts"], default="all")
    ap.add_argument("--pack", default=None, help="Filter skills by domainPack from config/SKILL_PACK_MAP.json")
    ap.add_argument("--top", type=int, default=8)
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    res = search_hub(args.query, source=args.source, top_k=args.top, pack=args.pack)
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        print(f"Query: {res['query']!r} | corpus={res['corpus_size']} | hits={res['hits_count']}")
        for i, h in enumerate(res["hits"], 1):
            print(f"  {i}. [{h['source']}:{h['score']:.2f}] {h['title']}")
            if h.get("snippet"):
                print(f"     {h['snippet'][:140]}")
            if h.get("ref"):
                print(f"     ref: {h['ref']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
