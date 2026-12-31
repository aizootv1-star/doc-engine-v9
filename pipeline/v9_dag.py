#!/usr/bin/env python3
"""Deterministic SHA-256 DAG stage caching for zero wasted re-runs."""

from __future__ import annotations

import hashlib
import json
import sys
import time
from pathlib import Path
from typing import Any, Callable

from v9_common import atomic_write_json, load_json

_DIR_FULL_HASH_LIMIT = 8 * 1024 * 1024
_SLICE_BYTES = 1 * 1024 * 1024


def _hash_file_digest(fp: Path, h: "hashlib._Hash") -> None:
    st = fp.stat()
    h.update(str(st.st_size).encode("utf-8"))
    if st.st_size <= _DIR_FULL_HASH_LIMIT:
        with fp.open("rb") as f:
            while chunk := f.read(65536):
                h.update(chunk)
    else:
        # Fast 3-slice content digest for >8MB binaries catches same-size mutations without slow full reads
        h.update(str(st.st_mtime_ns).encode("utf-8"))
        with fp.open("rb") as f:
            h.update(f.read(_SLICE_BYTES))
            f.seek(max(0, (st.st_size // 2) - (_SLICE_BYTES // 2)))
            h.update(f.read(_SLICE_BYTES))
            f.seek(max(0, st.st_size - _SLICE_BYTES))
            h.update(f.read(_SLICE_BYTES))


def _hash_value(val: Any, h: "hashlib._Hash") -> None:
    if isinstance(val, Path):
        h.update(f"PATH:{val.as_posix()}".encode("utf-8"))
        if val.is_file():
            with val.open("rb") as f:
                while chunk := f.read(65536):
                    h.update(chunk)
        elif val.is_dir():
            for child in sorted(val.rglob("*")):
                if not child.is_file():
                    continue
                if child.name == ".dag_state.json" or child.name.startswith(".dag_state.corrupt.") or "__pycache__" in child.parts:
                    continue
                h.update(child.relative_to(val).as_posix().encode("utf-8"))
                _hash_file_digest(child, h)
    elif isinstance(val, dict):
        h.update(b"{")
        for k in sorted(val.keys()):
            h.update(str(k).encode("utf-8"))
            _hash_value(val[k], h)
        h.update(b"}")
    elif isinstance(val, (list, tuple)):
        h.update(b"[")
        for item in val:
            _hash_value(item, h)
        h.update(b"]")
    else:
        h.update(json.dumps(val, sort_keys=True, ensure_ascii=False).encode("utf-8"))


def compute_stage_fingerprint(stage_name: str, inputs: list[Any], params: dict[str, Any]) -> str:
    h = hashlib.sha256()
    h.update(stage_name.encode("utf-8"))
    _hash_value(inputs, h)
    _hash_value(params, h)
    return h.hexdigest()


class V9DagRunner:
    """Tracks immutable stage fingerprints per episode inside `.dag_state.json`."""

    def __init__(self, episode_dir: Path) -> None:
        self.episode_dir = episode_dir
        self.state_path = episode_dir / ".dag_state.json"
        if self.state_path.exists():
            try:
                loaded = load_json(self.state_path)
                self.state = loaded if isinstance(loaded, dict) and isinstance(loaded.get("stages"), dict) else {"version": "v9", "stages": {}}
            except (json.JSONDecodeError, OSError, TypeError, ValueError) as exc:
                bak = self.state_path.with_name(f".dag_state.corrupt.{int(time.time())}.bak")
                try:
                    self.state_path.replace(bak)
                except OSError:
                    pass
                print(f"WARN: quarantined corrupt dag_state -> {bak.name} ({exc})", file=sys.stderr)
                self.state = {"version": "v9", "stages": {}}
        else:
            self.state = {"version": "v9", "stages": {}}

    def is_up_to_date(
        self,
        stage_name: str,
        inputs: list[Any],
        outputs: list[Path],
        params: dict[str, Any] | None = None,
    ) -> tuple[bool, str]:
        fp = compute_stage_fingerprint(stage_name, inputs, params or {})
        entry = self.state.get("stages", {}).get(stage_name)
        if not entry or entry.get("fingerprint") != fp:
            return False, fp
        if not all(p.exists() and (p.is_dir() or p.stat().st_size > 0) for p in outputs):
            return False, fp
        return True, fp

    def run_stage(
        self,
        stage_name: str,
        inputs: list[Any],
        outputs: list[Path],
        fn: Callable[[], dict[str, Any] | None],
        params: dict[str, Any] | None = None,
        force: bool = False,
    ) -> dict[str, Any]:
        up_to_date, fp = self.is_up_to_date(stage_name, inputs, outputs, params)
        if up_to_date and not force:
            return {
                "stage": stage_name,
                "status": "cached",
                "fingerprint": fp[:12],
                "outputs": [str(p) for p in outputs],
            }

        t0 = time.monotonic()
        meta = fn() or {}
        elapsed = round(time.monotonic() - t0, 3)

        missing = [str(p) for p in outputs if not p.exists()]
        if missing:
            raise RuntimeError(f"DAG stage '{stage_name}' did not produce expected outputs: {missing}")

        self.state.setdefault("stages", {})[stage_name] = {
            "fingerprint": fp,
            "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "elapsed_sec": elapsed,
            "outputs": [str(p) for p in outputs],
            "meta": meta,
        }
        atomic_write_json(self.state_path, self.state)
        return {
            "stage": stage_name,
            "status": "executed",
            "fingerprint": fp[:12],
            "elapsed_sec": elapsed,
            "outputs": [str(p) for p in outputs],
            "meta": meta,
        }
