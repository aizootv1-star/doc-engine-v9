#!/usr/bin/env python3
"""Automatic Need-Driven Public API Router & Enricher (`pipeline/auto_data_enricher.py`).

Connects all 30 live-verified zero-key APIs (`config/VERIFIED_PUBLIC_APIS.json` via
`pipeline/fact_data_fetcher.py`) straight into `doc-engine-v9`'s episode pipeline:
  1. ZERO-NETWORK routing (`suggest_public_apis`) called during `visual_script_v10.py` Pass 1.
  2. Automatic, cached live enrichment (`enrich_episode_data`) called via `factory.py plan --fetch-data`,
     `factory.py enrich`, or `run_episode_v9.py --fetch-data`:
       - Fetches real commercial-safe data ONLY for beats that need citations, numbers, SVGs, or telemetry.
       - Caches responses per episode (`data_cache/` — 24h TTL live feeds, 30d archival).
       - Merges valid provenance sources into `claim_ledger.json` (never auto-sets `crossVerified: true`).
       - Downloads crisp SVG icons (`iconify`) & brand logos (`logoapi`) to `assets_raw/svg/`.
       - Never crashes offline CI / Termux without internet (records `skipped_offline` in `data_manifest.json`).
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import time
from pathlib import Path
from typing import Any

from claim_gate import _parse_iso_date, validate_claim_ledger
from fact_data_fetcher import _http_get_bytes, fetch_provider, load_registry, to_claim_ledger_entry
from v9_common import PROJECT_ROOT, atomic_write_json, load_json

LIVE_TTL_SEC = 24 * 3600
ARCHIVAL_TTL_SEC = 30 * 24 * 3600
LIVE_PROVIDERS = frozenset({"hormuz_ais", "usgs_quakes", "frankfurter_fx", "defillama", "launch_library2", "spaceflight_news", "noaa_coops", "opensky", "open_meteo", "tle_satellites"})

DOMAIN_API_RULES: list[tuple[re.Pattern[str], list[str]]] = [
    (re.compile(r"\b(gdp|economy|economic|inflation|cpi|world bank|trade|population growth|poverty|per capita)\b|(?:अर्थव्यवस्था|महंगाई|जीडीपी|व्यापार)", re.I), ["world_bank", "bls"]),
    (re.compile(r"\b(debt|treasury|deficit|bond|dollar|usd|rupee|inr|euro|eur|currency|forex|fx|exchange rate)\b|(?:रुपया|रुपये|डॉलर|कर्ज)", re.I), ["us_treasury", "frankfurter_fx"]),
    (re.compile(r"\b(crypto|bitcoin|ethereum|defi|blockchain|tvl|token|stablecoin|solana)\b", re.I), ["defillama"]),
    (re.compile(r"\b(hormuz|tanker|crude|vessel|maritime|shipping|chokepoint|strait|oil export|cargo ship|subsea)\b|(?:समुद्र|बंदरगाह|जहाज|तेल)", re.I), ["hormuz_ais", "noaa_coops"]),
    (re.compile(r"\b(satellite|gps|orbit|iss|starlink|tle|telemetry|constellation)\b|(?:उपग्रह|अंतरिक्ष)", re.I), ["tle_satellites", "launch_library2"]),
    (re.compile(r"\b(rocket|launch|spacex|isro|nasa|moon|mars|spacecraft|spaceflight|orbit)\b|(?:रॉकेट|चंद्रमा|मंगल)", re.I), ["launch_library2", "spaceflight_news"]),
    (re.compile(r"\b(earthquake|quake|seismic|tectonic|fault|tsunami|volcano|geolog|rock layer|strata)\b|(?:भूकंप|ज्वालामुखी|सुनामी)", re.I), ["usgs_quakes", "macrostrat"]),
    (re.compile(r"\b(solar|radiation|climate|temperature|heatwave|monsoon|weather|tide|ocean current|sea level)\b|(?:मौसम|मानसून|जलवायु)", re.I), ["nasa_power", "noaa_coops"]),
    (re.compile(r"\b(protein|dna|rna|molecule|enzyme|virus|cell|hemoglobin|amino|biology|medical|heart|lung|brain|organ|health)\b|(?:दिल|हृदय|दिमाग|फेफड़ा|खून|धमनी|नस|बीमारी)", re.I), ["rcsb_pdb", "pubmed"]),
    (re.compile(r"\b(study|research|paper|physics|quantum|relativity|einstein|algorithm|neural|ai|theorem|equation|nobel|scientist)\b|(?:शोध|अध्ययन|विज्ञान|भौतिकी)", re.I), ["openalex", "arxiv", "crossref", "nobel"]),
    (re.compile(r"\b(country|capital|nation|border|india|china|usa|japan|germany|area|continent)\b", re.I), ["restcountries", "wikidata"]),
    (re.compile(r"\b(book|author|history|ancient|empire|century|war|treaty|origin|timeline|encyclopedia)\b", re.I), ["wikipedia_rest", "open_library", "wikidata"]),
    (re.compile(r"\b(apple|google|microsoft|nvidia|stripe|tesla|meta|amazon|intel|tsmc|asml|openai)\b", re.I), ["logoapi"]),
    (re.compile(r"\b(flight|aviation|aircraft|airplane|airport|adsb|airspace)\b", re.I), ["opensky"]),
    (re.compile(r"\b(pbr|material|texture|hdri|concrete|metal|stone|3d model)\b", re.I), ["3dtexel"]),
]

MODULE_DEFAULT_APIS: dict[str, list[str]] = {
    "ChartDataRaceStage": ["world_bank", "iconify"],
    "GlobeChokepoint3D": ["tle_satellites", "usgs_quakes", "iconify"],
    "GeoLayers3DFlight": ["restcountries", "wikidata"],
    "TerrainMap3D": ["usgs_quakes", "macrostrat"],
    "AnatomyXRay3D": ["pubmed", "rcsb_pdb"],
    "GsapMotionStage": ["iconify"],
    "CodeIdeStage": ["iconify"],
    "RealisticStage3D": ["3dtexel"],
    "StudioHero3D": ["3dtexel"],
}

KNOWN_BRAND_DOMAINS: dict[str, str] = {
    "apple": "apple.com",
    "google": "google.com",
    "microsoft": "microsoft.com",
    "nvidia": "nvidia.com",
    "stripe": "stripe.com",
    "tesla": "tesla.com",
    "meta": "meta.com",
    "amazon": "amazon.com",
    "intel": "intel.com",
    "tsmc": "tsmc.com",
    "asml": "asml.com",
    "openai": "openai.com",
}


def suggest_public_apis(
    text: str,
    visual_module: str = "",
    domain: str = "",
    visual_mode: str = "",
    max_items: int = 4,
    commercial_only: bool = True,
) -> list[str]:
    """Zero-network deterministic recommender mapping any beat -> verified live public APIs."""
    reg = load_registry()
    apis = reg.get("apis") or {}
    picked: list[str] = []

    def _add(name: str) -> None:
        if name in apis and name not in picked:
            if commercial_only and not apis[name].get("commercialSafe"):
                return
            picked.append(name)

    blob = f"{text} {domain.replace('_', ' ')}".strip()
    for pat, provs in DOMAIN_API_RULES:
        if pat.search(blob):
            for pr in provs:
                _add(pr)
    for pr in MODULE_DEFAULT_APIS.get(visual_module, []):
        _add(pr)
    if visual_mode in {"2D", "UI"} and not picked:
        _add("iconify")
    if not picked and re.search(r"\d+(?:\.\d+)?\s*(?:%|x|km|mm|usd|crore|lakh|billion|million)", blob, re.I):
        _add("openalex")
        _add("wikipedia_rest")
    return picked[:max_items]


def _pick_query_for_provider(provider: str, text: str) -> str:
    low = text.lower()
    if provider == "logoapi":
        for brand, dom in KNOWN_BRAND_DOMAINS.items():
            if brand in low:
                return dom
        return "apple.com"
    if provider == "world_bank":
        if "usa" in low or "america" in low:
            return "USA:NY.GDP.MKTP.CD"
        if "china" in low:
            return "CHN:NY.GDP.MKTP.CD"
        if "inflation" in low:
            return "IND:FP.CPI.TOTL.ZG"
        return "IND:NY.GDP.MKTP.CD"
    if provider == "restcountries":
        for name, code in (("china", "CHN"), ("usa", "USA"), ("america", "USA"), ("japan", "JPN"), ("germany", "DEU"), ("uk", "GBR")):
            if name in low:
                return code
        return "IND"
    if provider == "tle_satellites":
        if "gps" in low or "navstar" in low:
            return "GPS"
        if "starlink" in low:
            return "STARLINK"
        return "ISS"
    if provider == "iconify":
        for kw in ("satellite", "chip", "cpu", "globe", "ship", "anchor", "chart", "clock", "brain", "heart", "rocket", "dollar", "lock", "shield", "atom", "dna"):
            if kw in low:
                return kw
        return "sparkles"
    if provider == "rcsb_pdb":
        return "4HHB"
    if provider == "usgs_quakes":
        return "5"
    # Clean short keyword query (max 4 alphanumeric words) for scholarly/encyclopedia APIs
    clean = re.sub(r"\[CLAIM:[^\]]+\]", "", text)
    toks = [w for w in re.findall(r"[A-Za-z0-9]{3,}", clean) if w.lower() not in {"the", "and", "for", "with", "that", "this", "from", "hai", "nahi", "kya", "aur", "par", "bhi", "se", "ke", "ka", "ki"}][:4]
    return " ".join(toks) if toks else "science"


def _cache_path(cache_dir: Path, provider: str, query: str) -> Path:
    digest = hashlib.sha256(f"{provider}:{query}".encode("utf-8")).hexdigest()[:12]
    return cache_dir / f"{provider}_{digest}.json"


def _read_fresh_cache(path: Path, provider: str) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    ttl = LIVE_TTL_SEC if provider in LIVE_PROVIDERS else ARCHIVAL_TTL_SEC
    if (time.time() - path.stat().st_mtime) > ttl:
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None


def _ensure_ledger(ledger_path: Path, slug: str) -> dict[str, Any]:
    if ledger_path.is_file():
        data = load_json(ledger_path)
        if isinstance(data.get("claims"), list):
            return data
    return {"schemaVersion": "claim_ledger.v9", "slug": slug, "crossVerified": False, "claims": []}


def enrich_episode_data(
    episode_path: Path,
    commercial_only: bool = True,
    max_beats: int = 8,
    force: bool = False,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Enrich an episode automatically using verified zero-key APIs (cached + offline-safe)."""
    ep = load_json(episode_path)
    ep_dir = episode_path.parent
    slug = str(ep.get("slug") or ep_dir.name)
    cache_dir = ep_dir / "data_cache"
    svg_dir = ep_dir / "assets_raw" / "svg"
    ledger_path = ep_dir / "claim_ledger.json"
    manifest_path = ep_dir / "data_manifest.json"
    reg = load_registry()
    apis = reg.get("apis") or {}
    today_iso = dt.date.today().isoformat()

    ledger = _ensure_ledger(ledger_path, slug)
    existing_claim_ids = {str(c.get("id") or "") for c in ledger["claims"]}
    manifest_entries: list[dict[str, Any]] = []
    ep_dirty = False
    ledger_dirty = False
    beats_processed = 0

    for beat in ep.get("beats") or []:
        if beats_processed >= max_beats:
            break
        bid = str(beat.get("id") or f"b{beats_processed + 1:03d}")
        narr = str(beat.get("narration") or "")
        vd = beat.setdefault("visualData", {})
        mod = str(beat.get("visualModule") or "")
        suggested = list(vd.get("recommendedPublicApis") or [])
        if not suggested:
            suggested = suggest_public_apis(
                narr,
                visual_module=mod,
                visual_mode=str(vd.get("visualMode") or ""),
                commercial_only=commercial_only,
            )
            if suggested:
                vd["recommendedPublicApis"] = suggested
                ep_dirty = True
        if not suggested:
            continue

        # Only fetch up to 2 highest-priority providers per beat to keep runs super fast & clean
        needs_chart = mod == "ChartDataRaceStage" and not vd.get("items")
        target_provs = suggested[:2]
        did_any = False

        for prov in target_provs:
            meta = apis.get(prov)
            if not meta:
                continue
            if commercial_only and not meta.get("commercialSafe"):
                manifest_entries.append({"beatId": bid, "provider": prov, "status": "skipped_non_commercial"})
                continue
            q = _pick_query_for_provider(prov, narr)
            if dry_run:
                manifest_entries.append({"beatId": bid, "provider": prov, "query": q, "status": "planned_dry_run"})
                did_any = True
                continue

            cache_dir.mkdir(parents=True, exist_ok=True)
            cp = _cache_path(cache_dir, prov, q)
            res = None if force else _read_fresh_cache(cp, prov)
            status = "cached"
            if res is None:
                try:
                    res = fetch_provider(prov, query=q, limit=3, commercial_only=commercial_only, registry=reg)
                    atomic_write_json(cp, res)
                    status = "fetched"
                except Exception as exc:
                    manifest_entries.append({"beatId": bid, "provider": prov, "query": q, "status": "skipped_offline", "error": str(exc)[:140]})
                    continue

            did_any = True
            prov_info = res.get("provenance") or {}
            src_url = str(prov_info.get("sourceUrl") or meta.get("url") or "")

            # 1. SVG icon/logo asset download
            if prov in {"iconify", "logoapi"}:
                svg_txt = ""
                if prov == "logoapi":
                    svg_txt = str(res.get("svgBytes") or "")
                elif res.get("icons"):
                    svg_file = svg_dir / f"{bid}_{prov}.svg"
                    if not svg_file.is_file() or force:
                        try:
                            svg_txt = _http_get_bytes(res["icons"][0]["svgUrl"], timeout=10).decode("utf-8", errors="replace")
                        except Exception:
                            svg_txt = ""
                    else:
                        vd.setdefault("autoSvgPath", str(svg_file.relative_to(PROJECT_ROOT)) if PROJECT_ROOT in svg_file.parents else str(svg_file))
                if svg_txt and "<svg" in svg_txt.lower():
                    svg_dir.mkdir(parents=True, exist_ok=True)
                    svg_file = svg_dir / f"{bid}_{prov}.svg"
                    svg_file.write_text(svg_txt, encoding="utf-8")
                    vd["autoSvgPath"] = str(svg_file.relative_to(PROJECT_ROOT)) if PROJECT_ROOT in svg_file.parents else str(svg_file)
                    ep_dirty = True

            # 2. Populate ChartDataRaceStage ONLY with real World Bank numbers (zero fake metrics, L037!)
            if needs_chart and prov == "world_bank" and res.get("items"):
                vd["items"] = [{"label": it["label"], "value": it["value"], "highlight": idx == 0} for idx, it in enumerate(res["items"][:4])]
                needs_chart = False
                ep_dirty = True

            # 3. Record canonical v2 claim source via fact_data_fetcher.to_claim_ledger_entry() (keeps crossVerified=False)
            cid = f"API-{bid}-{prov}".upper()
            if cid not in existing_claim_ids and src_url.startswith("http") and prov not in {"iconify", "logoapi", "3dtexel"}:
                entry = to_claim_ledger_entry(
                    res,
                    cid,
                    f"Auto-fetched supporting dataset from {prov} for beat {bid} ({q})",
                    claim_category="live_market_fx_news" if prov in LIVE_PROVIDERS else "evergreen_science_anatomy",
                    domain="medical" if prov in {"pubmed", "rcsb_pdb"} else "general",
                )
                entry["value"] = q
                entry["sources"][0]["retrieved"] = today_iso if _parse_iso_date(today_iso) else entry["sources"][0]["retrieved"]
                ledger["claims"].append(entry)
                existing_claim_ids.add(cid)
                ledger_dirty = True

            manifest_entries.append({
                "beatId": bid,
                "provider": prov,
                "query": q,
                "status": status,
                "sourceUrl": src_url,
                "license": prov_info.get("license") or meta.get("license"),
            })

        if did_any:
            beats_processed += 1

    if not dry_run:
        if ep_dirty:
            atomic_write_json(episode_path, ep)
        if ledger_dirty and not validate_claim_ledger(ledger, strict=False):
            atomic_write_json(ledger_path, ledger)
        atomic_write_json(manifest_path, {
            "schemaVersion": "data_manifest.v1",
            "slug": slug,
            "updatedUtc": dt.datetime.now(dt.timezone.utc).isoformat(),
            "commercialOnly": commercial_only,
            "entries": manifest_entries,
        })

    return {
        "ok": True,
        "slug": slug,
        "dryRun": dry_run,
        "beatsProcessed": beats_processed,
        "entriesCount": len(manifest_entries),
        "fetched": sum(1 for e in manifest_entries if e["status"] == "fetched"),
        "cached": sum(1 for e in manifest_entries if e["status"] == "cached"),
        "skippedOffline": sum(1 for e in manifest_entries if e["status"] == "skipped_offline"),
        "ledgerUpdated": ledger_dirty and not dry_run,
        "entries": manifest_entries,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Auto-route & enrich episode.v9.json with live verified public APIs.")
    ap.add_argument("--episode", required=True, type=Path)
    ap.add_argument("--include-non-commercial", action="store_true")
    ap.add_argument("--max-beats", type=int, default=8)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args(argv)

    rep = enrich_episode_data(
        args.episode,
        commercial_only=not args.include_non_commercial,
        max_beats=args.max_beats,
        force=args.force,
        dry_run=args.dry_run,
    )
    print(json.dumps(rep, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
