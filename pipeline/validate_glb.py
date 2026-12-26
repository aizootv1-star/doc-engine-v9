#!/usr/bin/env python3
"""Deep Binary glTF 2.0 (.GLB) Inspection Gate (100% Python stdlib).

Verifies beyond the 4-byte 'glTF' header:
  - Binary version == 2 and declared length matches file bytes
  - JSON chunk (0x4E4F534A) parses cleanly
  - At least 1 mesh & non-zero triangle count (indices or POSITION accessor)
  - Presence of NORMAL & TEXCOORD_0 vertex attributes (warns if missing)
  - PBR material & embedded texture counts
"""

from __future__ import annotations

import argparse
import json
import struct
import sys
from pathlib import Path
from typing import Any

GLB_MAGIC = b"glTF"
CHUNK_JSON = 0x4E4F534A


def validate_glb(path: Path, min_triangles: int = 1, require_normals: bool = False, require_uvs: bool = False) -> dict[str, Any]:
    issues: list[str] = []
    warnings: list[str] = []

    if not path.is_file():
        return {"ok": False, "path": str(path), "issues": [f"File missing: {path}"], "warnings": []}

    raw_size = path.stat().st_size
    if raw_size < 20:
        return {"ok": False, "path": str(path), "sizeBytes": raw_size, "issues": ["File too small (<20 bytes) for GLB header"], "warnings": []}

    with path.open("rb") as f:
        header = f.read(12)
        magic, version, declared_len = struct.unpack("<4sII", header)
        if magic != GLB_MAGIC:
            return {"ok": False, "path": str(path), "issues": [f"Invalid GLB magic header: {magic!r}"], "warnings": []}
        if version != 2:
            issues.append(f"Unsupported glTF binary version: {version} (expected 2)")
        if declared_len > raw_size:
            issues.append(f"Truncated GLB: declared={declared_len} bytes, actual={raw_size} bytes")

        chunk_hdr = f.read(8)
        if len(chunk_hdr) < 8:
            return {"ok": False, "path": str(path), "issues": ["Missing GLB JSON chunk header"], "warnings": []}
        chunk_len, chunk_type = struct.unpack("<II", chunk_hdr)
        if chunk_type != CHUNK_JSON:
            return {"ok": False, "path": str(path), "issues": [f"First chunk is not JSON (0x{chunk_type:08X})"], "warnings": []}
        if chunk_len > raw_size - 20:
            return {"ok": False, "path": str(path), "issues": ["JSON chunk length exceeds file size"], "warnings": []}
        json_bytes = f.read(chunk_len)

    try:
        doc = json.loads(json_bytes.decode("utf-8"))
    except Exception as exc:
        return {"ok": False, "path": str(path), "issues": [f"Invalid GLB JSON chunk: {exc}"], "warnings": []}

    accessors = doc.get("accessors") or []
    meshes = doc.get("meshes") or []
    materials = doc.get("materials") or []
    textures = doc.get("textures") or []
    images = doc.get("images") or []
    animations = doc.get("animations") or []
    ext_used = [str(e) for e in (doc.get("extensionsUsed") or [])]
    ext_req = [str(e) for e in (doc.get("extensionsRequired") or [])]
    req_meshopt = "EXT_meshopt_compression" in ext_req or "EXT_meshopt_compression" in ext_used
    req_draco = "KHR_draco_mesh_compression" in ext_req or "KHR_draco_mesh_compression" in ext_used
    req_ktx2 = "KHR_texture_basisu" in ext_req or "KHR_texture_basisu" in ext_used
    unsupported_loaders: list[str] = []
    if req_draco:
        unsupported_loaders.append("KHR_draco_mesh_compression (DRACOLoader not wired)")
    if req_ktx2:
        unsupported_loaders.append("KHR_texture_basisu (KTX2Loader not wired)")

    total_tris = 0
    has_normals = False
    has_uvs = False
    has_pbr = any("pbrMetallicRoughness" in m for m in materials if isinstance(m, dict))
    prim_count = 0

    for mesh in meshes:
        if not isinstance(mesh, dict):
            continue
        for prim in mesh.get("primitives") or []:
            if not isinstance(prim, dict):
                continue
            prim_count += 1
            mode = int(prim.get("mode", 4))  # 4 = TRIANGLES
            attrs = prim.get("attributes") or {}
            if "NORMAL" in attrs:
                has_normals = True
            if "TEXCOORD_0" in attrs:
                has_uvs = True
            if mode != 4:
                continue
            if "indices" in prim:
                acc_idx = int(prim["indices"])
                if 0 <= acc_idx < len(accessors):
                    total_tris += int(accessors[acc_idx].get("count") or 0) // 3
            elif "POSITION" in attrs:
                acc_idx = int(attrs["POSITION"])
                if 0 <= acc_idx < len(accessors):
                    total_tris += int(accessors[acc_idx].get("count") or 0) // 3

    if not meshes or prim_count == 0:
        issues.append("GLB contains zero meshes/primitives")
    if total_tris < min_triangles:
        issues.append(f"Triangle count {total_tris} < min_triangles {min_triangles}")
    if not has_normals:
        (issues if require_normals else warnings).append("Missing NORMAL vertex attribute")
    if not has_uvs:
        (issues if require_uvs else warnings).append("Missing TEXCOORD_0 UV attribute")
    if unsupported_loaders:
        warnings.append(f"Loader mismatch for doc-engine-v9: {'; '.join(unsupported_loaders)}")

    return {
        "ok": len(issues) == 0,
        "path": str(path),
        "sizeBytes": raw_size,
        "version": version,
        "meshes": len(meshes),
        "primitives": prim_count,
        "triangles": total_tris,
        "hasNormals": has_normals,
        "hasUVs": has_uvs,
        "materials": len(materials),
        "hasPBR": has_pbr,
        "textures": len(textures),
        "images": len(images),
        "animations": len(animations),
        "extensionsUsed": ext_used,
        "extensionsRequired": ext_req,
        "requiresMeshopt": req_meshopt,
        "requiresDraco": req_draco,
        "requiresKtx2": req_ktx2,
        "unsupportedLoaders": unsupported_loaders,
        "issues": issues,
        "warnings": warnings,
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Deep binary glTF 2.0 (.glb) validator.")
    ap.add_argument("glb", type=Path, help="Path to .glb file")
    ap.add_argument("--min-triangles", type=int, default=1)
    ap.add_argument("--require-normals", action="store_true")
    ap.add_argument("--require-uvs", action="store_true")
    args = ap.parse_args(argv)

    rep = validate_glb(
        args.glb,
        min_triangles=args.min_triangles,
        require_normals=args.require_normals,
        require_uvs=args.require_uvs,
    )
    print(json.dumps(rep, indent=2))
    return 0 if rep["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
