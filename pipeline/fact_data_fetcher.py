#!/usr/bin/env python3
"""Zero-Dependency Live Fact, Science, Economy, 3D-CC0 & SVG Icon Fetcher (`pipeline/fact_data_fetcher.py`).

Backed strictly by the 30 live-verified HTTP 200 OK zero-key APIs in
`config/VERIFIED_PUBLIC_APIS.json` (cherry-picked from `public-apis/public-apis @ 3a41692`,
excluding dead 410/403/401/timeout endpoints, APILayer promos, and x402/RapidAPI spam).

Usage:
  python3 pipeline/fact_data_fetcher.py --list
  python3 pipeline/fact_data_fetcher.py --provider world_bank --query IND:NY.GDP.MKTP.CD --limit 5
  python3 pipeline/fact_data_fetcher.py --provider openalex --query "gps relativity" --emit-claim
  python3 pipeline/fact_data_fetcher.py --provider iconify --query satellite --svg-out icon.svg
  python3 pipeline/fact_data_fetcher.py --provider 3dtexel --query concrete --limit 4
  python3 pipeline/fact_data_fetcher.py --provider logoapi --query stripe.com --svg-out stripe.svg
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import ipaddress
import json
import os
import re
import socket
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
REGISTRY_PATH = PROJECT_ROOT / "config" / "VERIFIED_PUBLIC_APIS.json"
USER_AGENT = "doc-engine-v9-fact-fetcher/1.0 (+https://github.com/aizootv1-star/doc-engine-v9)"
_RETRYABLE_HTTP = frozenset({429, 500, 502, 503, 504})
_DOI_RE = re.compile(r"^10\.\d{4,9}/\S+$", re.I)


def load_registry(path: Path = REGISTRY_PATH) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def _utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def _allowed_hosts_from_registry(reg: dict[str, Any] | None = None) -> set[str]:
    hosts: set[str] = {"api.iconify.design", "logoapi.sh", "api.openalex.org", "api.crossref.org", "api.worldbank.org"}
    data = reg or (load_registry() if REGISTRY_PATH.is_file() else {})
    for meta in (data.get("apis") or {}).values():
        h = (urllib.parse.urlparse(str(meta.get("url") or "")).hostname or "").lower()
        if h:
            hosts.add(h)
    return hosts


def _assert_safe_url(url: str, allowed_hosts: set[str] | None = None, *, resolve_dns: bool = True) -> None:
    """SSRF guard: HTTPS-only, optional registry host allowlist, block private/loopback/link-local IPs."""
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme.lower() != "https":
        raise ValueError(f"SSRF_BLOCKED: non-https scheme '{parsed.scheme}' in {url}")
    host = (parsed.hostname or "").lower().rstrip(".")
    if not host:
        raise ValueError(f"SSRF_BLOCKED: missing hostname in {url}")
    # Direct IP literal check (works offline too)
    try:
        ip = ipaddress.ip_address(host)
        if not ip.is_global:
            raise ValueError(f"SSRF_BLOCKED: non-global IP literal '{host}'")
    except ValueError as exc:
        if "SSRF_BLOCKED" in str(exc):
            raise
    if allowed_hosts is not None and not any(host == ah or host.endswith(f".{ah}") for ah in allowed_hosts):
        raise ValueError(f"SSRF_BLOCKED: host '{host}' not in VERIFIED_PUBLIC_APIS allowlist")
    if resolve_dns:
        try:
            for info in socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM):
                resolved = ipaddress.ip_address(info[4][0])
                if not resolved.is_global:
                    raise ValueError(f"SSRF_BLOCKED: host '{host}' resolved to non-global IP '{resolved}'")
        except socket.gaierror:
            pass


def _http_get_bytes(url: str, timeout: int = 12, *, max_attempts: int = 3, allowed_hosts: set[str] | None = None) -> bytes:
    _assert_safe_url(url, allowed_hosts=allowed_hosts, resolve_dns=True)
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/json,image/svg+xml,application/atom+xml,*/*",
    }
    last_exc: Exception | None = None
    for attempt in range(max_attempts):
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                rem = resp.headers.get("X-RateLimit-Remaining-USD")
                if rem is not None and float(rem or 0) < 0.05:
                    print(f"[fact_data_fetcher] WARN OpenAlex remaining budget=${rem}", file=sys.stderr)
                return resp.read()
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code not in _RETRYABLE_HTTP or attempt == max_attempts - 1:
                if exc.code == 429 and "api.openalex.org" in url:
                    raise RuntimeError("OPENALEX_RATE_LIMIT_429: budget exhausted; fallback to crossref, pubmed, or arxiv (or set single OPENALEX_API_KEY env var).") from exc
                raise
            ra = exc.headers.get("Retry-After") if exc.headers else None
            delay = min(15.0, float(ra)) if (ra and ra.isdigit()) else min(15.0, float(2 ** attempt))
            time.sleep(delay)
        except Exception as exc:
            last_exc = exc
            if attempt == max_attempts - 1:
                raise
            time.sleep(min(4.0, float(2 ** attempt)))
    raise RuntimeError(f"HTTP fetch failed after {max_attempts} attempts: {last_exc}")


def _http_get_json(url: str, timeout: int = 12) -> Any:
    return json.loads(_http_get_bytes(url, timeout=timeout).decode("utf-8"))


def _provenance(provider: str, url: str, reg: dict[str, Any]) -> dict[str, Any]:
    meta = (reg.get("apis") or {}).get(provider) or {}
    return {
        "provider": provider,
        "sourceUrl": url,
        "license": str(meta.get("license") or "Verify terms"),
        "commercialSafe": bool(meta.get("commercialSafe", False)),
        "retrievedUtc": _utc_now(),
    }


def fetch_provider(
    provider: str,
    query: str = "",
    limit: int = 5,
    commercial_only: bool = True,
    registry: dict[str, Any] | None = None,
) -> dict[str, Any]:
    reg = registry or load_registry()
    apis = reg.get("apis") or {}
    if provider not in apis:
        raise ValueError(f"Unknown or unverified provider '{provider}'. Valid: {sorted(apis)}")
    if commercial_only and not apis[provider].get("commercialSafe"):
        raise ValueError(f"Provider '{provider}' is flagged non-commercial ({apis[provider].get('license')}).")

    q = query.strip()
    lim = max(1, min(int(limit), 25))

    if provider == "3dtexel":
        url = f"https://3dtexel.com/wp-json/3dtexel-api/v1/assets/search?{urllib.parse.urlencode({'q': q or 'concrete', 'limit': lim})}"
        raw = _http_get_json(url)
        items = (raw.get("items") or [])[:lim]
        return {"provenance": _provenance(provider, url, reg), "total": raw.get("total", len(items)), "items": items}

    if provider == "iconify":
        url = f"https://api.iconify.design/search?{urllib.parse.urlencode({'query': q or 'satellite', 'limit': lim})}"
        raw = _http_get_json(url)
        icons = (raw.get("icons") or [])[:lim]
        return {
            "provenance": _provenance(provider, url, reg),
            "icons": [
                {"id": ic, "svgUrl": f"https://api.iconify.design/{ic.replace(':', '/')}.svg"}
                for ic in icons
                if ":" in ic
            ],
        }

    if provider == "logoapi":
        dom = q or "apple.com"
        url = f"https://logoapi.sh/{urllib.parse.quote(dom, safe='.')}"
        svg_bytes = _http_get_bytes(url)
        return {
            "provenance": _provenance(provider, url, reg),
            "domain": dom,
            "svgBytes": svg_bytes.decode("utf-8", errors="replace"),
            "sha256": hashlib.sha256(svg_bytes).hexdigest(),
        }

    if provider == "world_bank":
        # Query format: "IND:NY.GDP.MKTP.CD" (default India GDP)
        country, _, ind = (q if ":" in q else f"IND:{q or 'NY.GDP.MKTP.CD'}").partition(":")
        url = f"https://api.worldbank.org/v2/country/{urllib.parse.quote(country)}/indicator/{urllib.parse.quote(ind)}?format=json&per_page={lim}"
        raw = _http_get_json(url)
        rows = raw[1] if isinstance(raw, list) and len(raw) > 1 and isinstance(raw[1], list) else []
        chart_items = [
            {"label": str(r.get("date")), "value": str(round(float(r["value"]), 2)), "rawValue": float(r["value"])}
            for r in rows[:lim]
            if r.get("value") is not None
        ]
        return {"provenance": _provenance(provider, url, reg), "country": country, "indicator": ind, "items": chart_items}

    if provider == "openalex":
        oa_key = os.environ.get("OPENALEX_API_KEY", "").strip()
        q_val = q or "gps relativity"
        if _DOI_RE.match(q_val):
            # Single DOI lookup is $0 under OpenAlex Dec 2026 quota policy.
            params = {"api_key": oa_key} if oa_key else {}
            qs = f"?{urllib.parse.urlencode(params)}" if params else ""
            url = f"https://api.openalex.org/works/doi:{urllib.parse.quote(q_val, safe='/')}{qs}"
            w = _http_get_json(url)
            return {
                "provenance": _provenance(provider, url.split("?api_key=")[0], reg),
                "items": [{"title": w.get("title"), "year": w.get("publication_year"), "doi": w.get("doi"), "citedByCount": w.get("cited_by_count")}],
            }
        params_s: dict[str, Any] = {"search": q_val, "per-page": lim}
        if oa_key:
            params_s["api_key"] = oa_key
        url = f"https://api.openalex.org/works?{urllib.parse.urlencode(params_s)}"
        raw = _http_get_json(url)
        items = [
            {
                "title": w.get("title"),
                "year": w.get("publication_year"),
                "doi": w.get("doi"),
                "citedByCount": w.get("cited_by_count"),
            }
            for w in (raw.get("results") or [])[:lim]
        ]
        safe_url = re.sub(r"([?&])api_key=[^&]+&?", r"\1", url).rstrip("?&")
        return {"provenance": _provenance(provider, safe_url, reg), "items": items}

    if provider == "arxiv":
        term = q or "relativity"
        url = f"https://export.arxiv.org/api/query?{urllib.parse.urlencode({'search_query': f'all:{term}', 'max_results': lim})}"
        xml_bytes = _http_get_bytes(url)
        root = ET.fromstring(xml_bytes)
        ns = {"a": "http://www.w3.org/2005/Atom"}
        items = []
        for entry in root.findall("a:entry", ns)[:lim]:
            items.append({
                "title": " ".join((entry.findtext("a:title", "", ns)).split()),
                "published": entry.findtext("a:published", "", ns),
                "id": entry.findtext("a:id", "", ns),
            })
        return {"provenance": _provenance(provider, url, reg), "items": items}

    if provider == "crossref":
        url = f"https://api.crossref.org/works?{urllib.parse.urlencode({'query': q or 'gps relativity', 'rows': lim})}"
        raw = _http_get_json(url)
        items = [
            {"title": (it.get("title") or [""])[0], "doi": it.get("DOI"), "type": it.get("type")}
            for it in ((raw.get("message") or {}).get("items") or [])[:lim]
        ]
        return {"provenance": _provenance(provider, url, reg), "items": items}

    if provider == "pubmed":
        url = f"https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?{urllib.parse.urlencode({'db': 'pubmed', 'term': q or 'honey', 'retmode': 'json', 'retmax': lim})}"
        raw = _http_get_json(url)
        ids = (raw.get("esearchresult") or {}).get("idlist") or []
        return {"provenance": _provenance(provider, url, reg), "pmids": ids[:lim]}

    if provider == "rcsb_pdb":
        pdb_id = (q or "4HHB").upper()
        url = f"https://data.rcsb.org/rest/v1/core/entry/{urllib.parse.quote(pdb_id)}"
        raw = _http_get_json(url)
        return {
            "provenance": _provenance(provider, url, reg),
            "pdbId": pdb_id,
            "title": (raw.get("struct") or {}).get("title"),
            "cifUrl": f"https://files.rcsb.org/download/{pdb_id}.cif",
        }

    if provider == "usgs_quakes":
        min_mag = q if q else "5"
        url = f"https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&limit={lim}&minmagnitude={urllib.parse.quote(min_mag)}"
        raw = _http_get_json(url)
        items = [
            {"place": (f.get("properties") or {}).get("place"), "mag": (f.get("properties") or {}).get("mag"), "coords": (f.get("geometry") or {}).get("coordinates")}
            for f in (raw.get("features") or [])[:lim]
        ]
        return {"provenance": _provenance(provider, url, reg), "items": items}

    if provider == "frankfurter_fx":
        base, _, syms = (q if ":" in q else f"USD:{q or 'INR,EUR'}").partition(":")
        url = f"https://api.frankfurter.dev/v1/latest?{urllib.parse.urlencode({'base': base.upper(), 'symbols': syms.upper()})}"
        raw = _http_get_json(url)
        return {"provenance": _provenance(provider, url, reg), "data": raw}

    if provider == "hormuz_ais":
        url = "https://hormuz.data-tracking.net/api/summary?hours=24"
        return {"provenance": _provenance(provider, url, reg), "data": _http_get_json(url)}

    if provider == "wikipedia_rest":
        title = (q or "Global_Positioning_System").replace(" ", "_")
        url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(title)}"
        raw = _http_get_json(url)
        return {"provenance": _provenance(provider, url, reg), "title": raw.get("title"), "extract": raw.get("extract")}

    if provider == "wikidata":
        url = f"https://www.wikidata.org/w/api.php?{urllib.parse.urlencode({'action': 'wbsearchentities', 'search': q or 'Einstein', 'language': 'en', 'format': 'json', 'limit': lim})}"
        raw = _http_get_json(url)
        return {"provenance": _provenance(provider, url, reg), "items": (raw.get("search") or [])[:lim]}

    if provider == "tle_satellites":
        url = f"https://tle.ivanstanojevic.me/api/tle/?{urllib.parse.urlencode({'search': q or 'ISS', 'page-size': lim})}"
        raw = _http_get_json(url)
        return {"provenance": _provenance(provider, url, reg), "items": (raw.get("member") or [])[:lim]}

    if provider == "spaceflight_news":
        url = f"https://api.spaceflightnewsapi.net/v4/articles/?limit={lim}"
        raw = _http_get_json(url)
        return {"provenance": _provenance(provider, url, reg), "items": (raw.get("results") or [])[:lim]}

    if provider == "thecolorapi":
        hx = (q or "C8321A").lstrip("#")
        url = f"https://www.thecolorapi.com/id?hex={urllib.parse.quote(hx)}"
        return {"provenance": _provenance(provider, url, reg), "data": _http_get_json(url)}

    if provider == "pickshade":
        col = q or "#C8321A"
        url = f"https://pickshade.com/api/v1/parse-color?{urllib.parse.urlencode({'color': col})}"
        return {"provenance": _provenance(provider, url, reg), "data": _http_get_json(url)}

    if provider == "restcountries":
        code = (q or "IND").upper()
        url = f"https://restcountries.com/v3.1/alpha/{urllib.parse.quote(code)}?fields=name,population,area,capital"
        return {"provenance": _provenance(provider, url, reg), "data": _http_get_json(url)}

    # Generic fallback for remaining verified JSON endpoints (launch_library2, nasa_power, open_meteo, noaa_coops, us_treasury, bls, defillama, open_library, nobel, macrostrat, opensky)
    raw_url = str(apis[provider]["url"])
    if "{series_id}" in raw_url:
        raw_url = raw_url.replace("{series_id}", urllib.parse.quote(q or "CUUR0000SA0"))
    elif provider == "nasa_power":
        raw_url += "?parameters=T2M&community=RE&longitude=77.2&latitude=28.6&start=20250101&end=20250103&format=JSON"
    elif provider == "open_meteo":
        raw_url += "?latitude=28.6&longitude=77.2&current_weather=true"
    elif provider == "noaa_coops":
        raw_url += "?date=latest&station=8518750&product=water_level&datum=MLLW&time_zone=gmt&units=metric&format=json"
    elif provider == "us_treasury":
        raw_url += f"?page[size]={lim}"
    elif provider == "open_library":
        raw_url += f"?{urllib.parse.urlencode({'q': q or 'science', 'limit': lim})}"
    elif provider == "nobel":
        raw_url += f"?limit={lim}"
    elif provider == "macrostrat":
        raw_url += "?lat=28.6&lng=77.2&response=short"
    elif provider == "launch_library2":
        raw_url += f"?limit={lim}"
    return {"provenance": _provenance(provider, raw_url, reg), "data": _http_get_json(raw_url)}


def to_claim_ledger_entry(
    result: dict[str, Any],
    claim_id: str,
    statement: str,
    *,
    claim_category: str = "evergreen_science_anatomy",
    domain: str = "general",
    confidence: str = "medium",
    sensitive: bool = False,
    evidence_quote: str = "",
) -> dict[str, Any]:
    """Emit canonical `claim_gate.py` v2 entry (plus backward-compatible aliases for legacy readers)."""
    prov = result.get("provenance") or {}
    src_url = str(prov.get("sourceUrl") or "")
    provider = str(prov.get("provider") or "public_api")
    lic = str(prov.get("license") or "Verify terms")
    retrieved_utc = str(prov.get("retrievedUtc") or _utc_now())
    retrieved_iso = retrieved_utc[:10] if re.match(r"^\d{4}-\d{2}-\d{2}", retrieved_utc) else dt.datetime.now(dt.timezone.utc).date().isoformat()
    host = (urllib.parse.urlparse(src_url).hostname or "").lower().removeprefix("www.")
    items = result.get("items") or []
    val = str(items[0].get("value")) if (items and isinstance(items[0], dict) and items[0].get("value") is not None) else ""
    safe_statement = statement if len(statement.strip()) >= 8 else f"{statement.strip()} ({provider})"
    ev = evidence_quote.strip() or (f"{provider} returned structured dataset record for {safe_statement[:80]}" if items else f"Fetched directly from {provider} API endpoint.")

    return {
        "id": claim_id,
        "text": safe_statement,
        "type": "fact",
        "claimCategory": claim_category,
        "domain": domain,
        "value": val,
        "framing": "fact",
        "sensitive": sensitive,
        "confidence": confidence,
        "crossVerified": False,
        "evidenceQuote": ev,
        "sources": [
            {
                "title": f"{provider} ({lic})",
                "url": src_url,
                "domain": host,
                "retrieved": retrieved_iso,
                "license": lic,
            }
        ],
        # Legacy aliases kept so existing tests/callers reading `source_url` or `commercial_safe` keep passing.
        "status": "NEEDS_REVIEW",
        "source_url": src_url,
        "provider": provider,
        "license": lic,
        "commercial_safe": bool(prov.get("commercialSafe", False)),
        "retrieved_utc": retrieved_utc,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Live-verified public data / CC0 3D / SVG fetcher for doc-engine-v9.")
    ap.add_argument("--list", action="store_true", help="List all 30 verified zero-key providers")
    ap.add_argument("--provider", default=None)
    ap.add_argument("--query", default="")
    ap.add_argument("--limit", type=int, default=5)
    ap.add_argument("--commercial-only", action="store_true", default=True, help="Default ON: block non-commercial providers (open_meteo, opensky).")
    ap.add_argument("--allow-non-commercial", action="store_true", help="Explicit R&D override to permit non-commercial APIs.")
    ap.add_argument("--out", type=Path, default=None)
    ap.add_argument("--svg-out", type=Path, default=None, help="Download first Iconify or Logoapi SVG directly")
    ap.add_argument("--emit-claim", default=None, help="Wrap provenance as claim_ledger.json entry with this claim ID")
    args = ap.parse_args(argv)

    reg = load_registry()
    if args.list:
        apis = reg.get("apis") or {}
        print(f"VERIFIED PUBLIC APIS: {len(apis)} live-probed HTTP 200 OK (source: public-apis@{reg.get('sourceCommit')})")
        for k, v in sorted(apis.items()):
            tag = "COMMERCIAL_OK" if v.get("commercialSafe") else "NON_COMMERCIAL"
            print(f"  - {k:20s} [{v['category']:18s}] [{tag}] {v['docEngineUse']}")
        return 0

    if not args.provider:
        ap.error("Provide --list or --provider <name>")

    res = fetch_provider(args.provider, query=args.query, limit=args.limit, commercial_only=not args.allow_non_commercial, registry=reg)

    if args.svg_out:
        svg_txt = ""
        if args.provider == "logoapi":
            svg_txt = str(res.get("svgBytes") or "")
        elif args.provider == "iconify":
            icons = res.get("icons") or []
            if icons:
                svg_txt = _http_get_bytes(icons[0]["svgUrl"]).decode("utf-8", errors="replace")
        if not svg_txt or "<svg" not in svg_txt.lower():
            print("ERROR: No valid SVG returned for --svg-out", file=sys.stderr)
            return 2
        args.svg_out.parent.mkdir(parents=True, exist_ok=True)
        args.svg_out.write_text(svg_txt, encoding="utf-8")
        print(f"Wrote SVG ({len(svg_txt)} bytes) -> {args.svg_out}")

    payload = to_claim_ledger_entry(res, args.emit_claim, args.query or args.provider) if args.emit_claim else res
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote JSON -> {args.out}")
    else:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
