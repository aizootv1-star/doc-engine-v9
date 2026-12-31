#!/usr/bin/env python3
"""Zero-Dependency Gemini REST Client (`pipeline/gemini_client_v9.py`).

Uses Python stdlib `urllib.request` ONLY (no `google.genai` package required on Termux/Cloud/Colab).
- Reads `GEMINI_API_KEYS` (8-key rotation pool) + `GEMINI_API_KEY` from env or `.env` (never prints keys!).
- Reads official model IDs from `config/models.toml`.
- Enforces `QuotaGuard` + deterministic SHA-256 disk caching so re-runs cost 0 calls.
- Supports both structured JSON text generation (`generate_json`) and multimodal Vision critique (`critique_images`).
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import mimetypes
import os
import re
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from quota_guard import QuotaGuard
from v9_common import PROJECT_ROOT, load_models_config

_LAST_GOOD_KEY_IDX = 0
_CACHE_DIR = PROJECT_ROOT / "episodes" / ".creative_cache"
_REQ_LOCK = threading.Lock()
_MIN_REQ_INTERVAL_S = float(os.environ.get("GEMINI_MIN_INTERVAL_S", "4.0"))  # max 15 RPM safe default, 1 req at a time
_RATE_STATE_FILE = _CACHE_DIR / ".last_req_ts"


def _throttle_wait(min_interval_s: float = _MIN_REQ_INTERVAL_S) -> None:
    """Serialize outgoing Gemini requests (concurrency=1, min spacing across runs)."""
    with _REQ_LOCK:
        wall_now = time.time()
        last_wall = 0.0
        if _RATE_STATE_FILE.is_file():
            try:
                last_wall = float(_RATE_STATE_FILE.read_text(encoding="utf-8").strip())
            except ValueError:
                last_wall = 0.0
        elapsed = wall_now - last_wall
        if 0.0 <= elapsed < min_interval_s:
            time.sleep(min_interval_s - elapsed)
        _RATE_STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
        _RATE_STATE_FILE.write_text(f"{time.time():.3f}\n", encoding="utf-8")


class MissingGeminiKeyError(RuntimeError):
    """Raised cleanly when no GEMINI_API_KEY / GEMINI_API_KEYS are configured."""


def load_gemini_keys(repo_root: Path = PROJECT_ROOT) -> list[str]:
    """Load deduplicated Gemini API keys from environment and repo `.env` without logging values."""
    keys: list[str] = []
    for var in ("GEMINI_API_KEY", "GEMINI_API_KEYS"):
        raw = os.environ.get(var, "").strip()
        if not raw:
            continue
        parts = raw.split(",") if var.endswith("KEYS") else [raw]
        for p in parts:
            clean = p.strip().strip('"').strip("'")
            if clean and clean not in keys:
                keys.append(clean)

    env_file = repo_root / ".env"
    if env_file.is_file():
        for line in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
            stripped = line.strip()
            if stripped.startswith("#") or "=" not in stripped:
                continue
            name, val = stripped.split("=", 1)
            name = name.strip()
            if name not in {"GEMINI_API_KEY", "GEMINI_API_KEYS"}:
                continue
            parts = val.split(",") if name.endswith("KEYS") else [val]
            for p in parts:
                clean = p.strip().strip('"').strip("'")
                if clean and clean not in keys:
                    keys.append(clean)
    return keys


def extract_json_object(raw_text: str) -> dict[str, Any]:
    """Extract the first valid JSON object from plain JSON or fenced markdown output."""
    txt = raw_text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", txt, flags=re.S)
    if fence:
        txt = fence.group(1)
    else:
        start = txt.find("{")
        end = txt.rfind("}")
        if start >= 0 and end > start:
            txt = txt[start : end + 1]
    obj = json.loads(txt)
    if not isinstance(obj, dict):
        raise ValueError(f"Expected JSON object from Gemini, got {type(obj).__name__}")
    return obj


def _extract_response_text(body: dict[str, Any]) -> str:
    # Support both `/v1beta/interactions` and classic `:generateContent` response envelopes
    cands = body.get("candidates")
    if isinstance(cands, list) and cands:
        parts = ((cands[0] or {}).get("content") or {}).get("parts") or []
        texts = [str(p.get("text", "")) for p in parts if isinstance(p, dict) and p.get("text")]
        if texts:
            return "\n".join(texts)
    steps = body.get("steps")
    if isinstance(steps, list):
        for step in reversed(steps):
            if isinstance(step, dict) and step.get("type") == "model_output":
                texts = [str(c.get("text", "")) for c in (step.get("content") or []) if isinstance(c, dict) and c.get("type") == "text"]
                if texts:
                    return "\n".join(texts)
    if isinstance(body.get("output_text"), str):
        return body["output_text"]
    raise RuntimeError(f"Unable to parse Gemini text response keys={sorted(body.keys())}")


def _post_with_rotation(
    model_id: str,
    payload: dict[str, Any],
    *,
    quota_bucket: str = "gemini_llm_calls",
    timeout_s: int = 30,
    repo_root: Path = PROJECT_ROOT,
) -> dict[str, Any]:
    """Call modern `/v1beta/interactions` REST API with 8-key rotation & 503 model fallback."""
    global _LAST_GOOD_KEY_IDX
    keys = load_gemini_keys(repo_root)
    if not keys:
        raise MissingGeminiKeyError("GEMINI_API_KEY / GEMINI_API_KEYS missing in environment and .env")

    guard = QuotaGuard()
    guard.check_and_consume(quota_bucket, 1, dry_run=True)

    url = "https://generativelanguage.googleapis.com/v1beta/interactions"
    model_chain: list[str] = [model_id]
    for fb in ("gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"):
        if fb not in model_chain:
            model_chain.append(fb)

    n_keys = len(keys)
    start_idx = _LAST_GOOD_KEY_IDX % n_keys
    last_err: Exception | None = None

    for active_model in model_chain:
        attempt_payload = {**payload, "model": active_model}
        raw_data = json.dumps(attempt_payload).encode("utf-8")
        for offset in range(n_keys):
            idx = (start_idx + offset) % n_keys
            req = urllib.request.Request(
                url,
                data=raw_data,
                headers={
                    "Content-Type": "application/json",
                    "Api-Revision": "2026-05-20",
                    "x-goog-api-key": keys[idx],
                },
                method="POST",
            )
            try:
                _throttle_wait()
                with urllib.request.urlopen(req, timeout=timeout_s) as resp:
                    body = json.loads(resp.read().decode("utf-8"))
                _LAST_GOOD_KEY_IDX = idx
                guard.check_and_consume(quota_bucket, 1)
                return body
            except urllib.error.HTTPError as exc:
                detail = exc.read().decode("utf-8", errors="replace")
                dl = detail.lower()
                last_err = RuntimeError(f"Gemini {active_model} HTTP {exc.code} (slot #{idx + 1}/{n_keys}): {detail[:300]}")
                if exc.code == 503 and "high demand" in dl:
                    # Model-wide 503 spike -> immediately try next model in chain instead of burning all 8 keys
                    break
                retryable = exc.code in {429, 500, 502, 503, 504} or (
                    exc.code == 403 and any(k in dl for k in ("quota", "rate", "resource_exhausted"))
                )
                if retryable and offset + 1 < n_keys:
                    continue
                if exc.code in {404, 503}:
                    break
                raise last_err from exc
            except (TimeoutError, urllib.error.URLError) as exc:
                last_err = RuntimeError(f"Gemini {active_model} network/timeout (slot #{idx + 1}/{n_keys}): {exc}")
                # Model-wide latency spike or transient socket timeout -> advance cleanly to next fallback model
                break
    assert last_err is not None
    raise last_err


def _cache_read(cache_key: str, cache_dir: Path) -> dict[str, Any] | None:
    p = cache_dir / f"{cache_key}.json"
    if p.is_file():
        return json.loads(p.read_text(encoding="utf-8"))
    return None


def _cache_write(cache_key: str, cache_dir: Path, data: dict[str, Any]) -> None:
    cache_dir.mkdir(parents=True, exist_ok=True)
    (cache_dir / f"{cache_key}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def generate_json(
    prompt: str,
    *,
    system_instruction: str = "",
    model_id: str | None = None,
    temperature: float = 0.65,
    use_cache: bool = True,
    cache_dir: Path = _CACHE_DIR,
    repo_root: Path = PROJECT_ROOT,
) -> dict[str, Any]:
    """Call Gemini `/v1beta/interactions` expecting a JSON object, with 8-key rotation + 503 model fallback."""
    resolved_model = model_id or load_models_config()["llm"]["reasoning_deep"]
    temp = max(0.0, min(1.0, float(temperature)))
    ck = hashlib.sha256(f"json|{resolved_model}|{temp}|{system_instruction}|{prompt}".encode("utf-8")).hexdigest()[:20]
    if use_cache:
        cached = _cache_read(ck, cache_dir)
        if cached is not None:
            return cached

    full_prompt = f"{system_instruction.strip()}\n\n{prompt}" if system_instruction.strip() else prompt
    payload: dict[str, Any] = {
        "model": resolved_model,
        "input": [{"type": "text", "text": f"{full_prompt}\n\nReturn ONLY a valid JSON object (no prose)."}],
        "generation_config": {"temperature": temp},
    }

    body = _post_with_rotation(resolved_model, payload, repo_root=repo_root)
    parsed = extract_json_object(_extract_response_text(body))
    if use_cache:
        _cache_write(ck, cache_dir, parsed)
    return parsed


def critique_images(
    prompt: str,
    image_paths: list[Path],
    *,
    system_instruction: str = "",
    model_id: str | None = None,
    temperature: float = 0.25,
    use_cache: bool = True,
    cache_dir: Path = _CACHE_DIR,
    repo_root: Path = PROJECT_ROOT,
) -> dict[str, Any]:
    """Send 1+ local PNG/JPG images + prompt to Gemini Vision `/v1beta/interactions` expecting JSON critique."""
    resolved_model = model_id or load_models_config()["llm"]["reasoning_deep"]
    temp = max(0.0, min(1.0, float(temperature)))
    hasher = hashlib.sha256(f"vlm|{resolved_model}|{temp}|{system_instruction}|{prompt}".encode("utf-8"))
    items: list[dict[str, Any]] = []
    if system_instruction.strip():
        items.append({"type": "text", "text": system_instruction.strip()})
    for ip in image_paths:
        raw = ip.read_bytes()
        hasher.update(raw)
        mime = mimetypes.guess_type(ip.name)[0] or "image/png"
        items.append({"type": "text", "text": f"[IMAGE: {ip.name}]"})
        items.append({"type": "image", "data": base64.b64encode(raw).decode("ascii"), "mime_type": mime})
    items.append({"type": "text", "text": f"{prompt}\n\nReturn ONLY a valid JSON object (no prose)."})

    ck = hasher.hexdigest()[:20]
    if use_cache:
        cached = _cache_read(ck, cache_dir)
        if cached is not None:
            return cached

    payload: dict[str, Any] = {
        "model": resolved_model,
        "input": items,
        "generation_config": {"temperature": temp},
    }

    body = _post_with_rotation(resolved_model, payload, quota_bucket="gemini_llm_calls", repo_root=repo_root)
    parsed = extract_json_object(_extract_response_text(body))
    if use_cache:
        _cache_write(ck, cache_dir, parsed)
    return parsed


def probe_gemini_client(repo_root: Path = PROJECT_ROOT) -> dict[str, Any]:
    keys = load_gemini_keys(repo_root)
    cfg = load_models_config()
    return {
        "ready": len(keys) > 0,
        "keySlots": len(keys),
        "defaultModel": cfg["llm"]["reasoning_deep"],
        "endpoint": "/v1beta/interactions",
        "apiRevision": "2026-05-20",
        "fallbackModels": ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
        "transport": "stdlib_urllib_rest",
        "maxConcurrency": 1,
        "minIntervalSec": _MIN_REQ_INTERVAL_S,
        "maxRpmCeiling": round(60.0 / max(0.5, _MIN_REQ_INTERVAL_S), 1),
        "requiresGoogleGenaiPkg": False,
        "cacheDir": str(_CACHE_DIR),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Zero-dependency Gemini 8-key REST client probe.")
    ap.add_argument("--probe", action="store_true")
    ns = ap.parse_args(argv)
    if ns.probe or True:
        print(json.dumps(probe_gemini_client(), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
