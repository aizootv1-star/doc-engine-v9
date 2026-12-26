#!/usr/bin/env python3
"""Verification suite for Lemo-Opuscar MIT Extras (`vendor/lemo_extras/`, `lemo_qa_bridge.py`, `lemoFxShaders.ts`)."""

from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "pipeline"))


def _load_py(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class TestLemoExtrasIntegration(unittest.TestCase):
    def test_01_vendor_hygiene_zero_nc_clawd_ibtracs_odbl(self) -> None:
        vdir = ROOT / "vendor" / "lemo_extras"
        self.assertTrue((vdir / "PROVENANCE.txt").is_file())
        self.assertTrue((vdir / "LICENSE-MIT.txt").is_file())
        self.assertEqual(list(vdir.rglob("*.md")), [], "Zero CC BY-NC Markdown docs permitted")
        files = [p for p in vdir.rglob("*") if p.is_file()]
        self.assertGreaterEqual(len(files), 40)
        for p in files:
            if p.name == "PROVENANCE.txt":
                continue
            txt = p.read_text(encoding="utf-8", errors="ignore").lower()
            for banned in ("clawd", "yagi_cma_track", "ibtracs", "zangnan", "aksai chin", "admin_0_countries_chn", "opus 5.5"):
                self.assertNotIn(banned, txt, f"Banned token {banned!r} in {p.relative_to(vdir)}")

    def test_02_python_and_js_syntax_clean(self) -> None:
        vdir = ROOT / "vendor" / "lemo_extras"
        for py in sorted(vdir.rglob("*.py")):
            res = subprocess.run([sys.executable, "-m", "py_compile", str(py)], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, f"Syntax error in {py}: {res.stderr}")
        for js in sorted(vdir.rglob("*.mjs")):
            res = subprocess.run(["node", "--check", str(js)], capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, f"JS syntax error in {js}: {res.stderr}")

    def test_03_solar_position_and_shadow_bake(self) -> None:
        bridge = _load_py("lemo_qa_bridge", ROOT / "pipeline" / "lemo_qa_bridge.py")
        alt, az = bridge.solar_position(2026, 3, 20, 12.0, 0.0, 0.0)
        self.assertGreater(alt, 85.0, f"Expected near-zenith equinox noon at equator, got {alt}")
        vec = bridge.solar_to_three_vec(alt, az)
        mag = sum(c * c for c in vec) ** 0.5
        self.assertAlmostEqual(mag, 1.0, places=3)

        with tempfile.TemporaryDirectory(dir=os.environ.get("TMPDIR")) as td:
            h_png = Path(td) / "dem.png"
            s_png = Path(td) / "shadow.png"
            arr = np.zeros((64, 64), dtype=np.uint8)
            arr[20:44, 24:36] = 220  # ridge casting a clear shadow
            Image.fromarray(arr).save(h_png)
            rep = bridge.bake_terrain_shadows(h_png, s_png, width_km=10.0, height_km=10.0, reach_km=8.0)
            self.assertTrue(rep["ok"])
            self.assertTrue(s_png.is_file())
            self.assertGreater(rep["shadowed_ratio"], 0.01)

    def test_04_sdf_and_skeleton_tools_work_natively(self) -> None:
        sdf = _load_py("lemo_sdf", ROOT / "vendor" / "lemo_extras" / "tools" / "sdf.py")
        xs = np.linspace(-2.0, 2.0, 41)
        ys = np.linspace(-2.0, 2.0, 41)
        X, Y = np.meshgrid(xs, ys)
        F = sdf.smin(sdf.sd_circle(X, Y, (-0.5, 0.0), 0.7), sdf.sd_circle(X, Y, (0.5, 0.0), 0.7), 0.25)
        loops = sdf.marching(F, -2.0, -2.0, 0.1)
        self.assertGreaterEqual(len(loops), 1)
        rdp_pts = sdf.rdp(loops[0], 0.05)
        self.assertGreaterEqual(len(rdp_pts), 4)

        skel = _load_py("lemo_skel", ROOT / "vendor" / "lemo_extras" / "tools" / "skeleton.py")
        img = np.zeros((40, 40), dtype=bool)
        img[8:32, 16:24] = True  # vertical bar
        thinned = skel.thin(img)
        self.assertTrue(thinned.any())
        self.assertLess(int(thinned.sum()), int(img.sum()))
        strokes = skel.trace(thinned)
        self.assertGreaterEqual(len(strokes), 1)

    def test_05_analyze_mp4_end_to_end(self) -> None:
        with tempfile.TemporaryDirectory(dir=os.environ.get("TMPDIR")) as td:
            mp4 = Path(td) / "synth.mp4"
            # Generate real 2.5s moving test video + 440Hz tone via ffmpeg (zero installs!)
            cmd = [
                "ffmpeg", "-y", "-v", "error",
                "-f", "lavfi", "-i", "testsrc=duration=2.5:size=320x180:rate=24",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=2.5",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(mp4),
            ]
            subprocess.run(cmd, check=True)
            res = subprocess.run(
                [sys.executable, str(ROOT / "pipeline" / "lemo_qa_bridge.py"), "analyze-mp4", str(mp4), "--json"],
                capture_output=True, text=True, check=True,
            )
            rep = json.loads(res.stdout)
            self.assertTrue(rep["ok"], rep)
            self.assertAlmostEqual(rep["fps"], 24.0, delta=0.5)
            self.assertGreater(rep["motion"]["mean"], 0.3)
            self.assertTrue(rep["audio"]["has_audio"])
            self.assertTrue(rep["audio"]["sub_bass"]["has_audio"])

            # Verify flat-stretch detector truly catches a 3.0s frozen frame video!
            flat_mp4 = Path(td) / "frozen.mp4"
            subprocess.run([
                "ffmpeg", "-y", "-v", "error",
                "-f", "lavfi", "-i", "color=c=black:s=320x180:r=24:d=3.0",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", str(flat_mp4),
            ], check=True)
            res_flat = subprocess.run(
                [sys.executable, str(ROOT / "pipeline" / "lemo_qa_bridge.py"), "analyze-mp4", str(flat_mp4), "--json"],
                capture_output=True, text=True,
            )
            self.assertEqual(res_flat.returncode, 1, "Frozen 3.0s video must fail >2.2s flat-stretch check")
            rep_flat = json.loads(res_flat.stdout)
            self.assertGreaterEqual(len(rep_flat["motion"]["flat_stretches_gt_max"]), 1)
            self.assertFalse(rep_flat["audio"]["has_audio"])

    def test_06_qa_wall_doctor_rag_and_lessons(self) -> None:
        from qa_wall_v9 import run_qa_wall
        from doctor_v9 import run_doctor
        from local_skill_rag import search_hub
        from lessons_ledger import run_lessons_checks
        from skill_vault_v9 import audit_pinned_tokens

        # Build a tiny temp episode.v9.json and confirm WALL-09 runs cleanly
        with tempfile.TemporaryDirectory(dir=os.environ.get("TMPDIR")) as td:
            ep_p = Path(td) / "episode.v9.json"
            ep_p.write_text(json.dumps({
                "slug": "tmp-lemo-check",
                "beats": [{"id": "b001", "durationSec": 3.0, "visualModule": "StudioHero3D", "narration": "Test"}],
            }), encoding="utf-8")
            wall = run_qa_wall(ep_p)
            gate_names = [g["gate"] for g in wall["gates"]]
            self.assertIn("WALL-09-LEMO-RHYTHM-FLICKER", gate_names)
            g9 = next(g for g in wall["gates"] if g["gate"] == "WALL-09-LEMO-RHYTHM-FLICKER")
            self.assertNotEqual(g9["status"], "FAIL", g9)

        doc = run_doctor()
        self.assertTrue(doc["engines"]["lemo_extras_ready"])
        self.assertTrue(doc["engines"]["lemo_qa_bridge_ready"])
        self.assertTrue(doc["engines"]["lemo_fx_shaders_ready"])

        res = search_hub("thermal camera infrared xray shader", source="lemo_mit", top_k=5)
        titles = [h["title"].lower() for h in res["hits"]]
        self.assertTrue(any("thermal" in t or "xray" in t for t in titles), f"Expected thermal/xray in {titles}")

        ll = run_lessons_checks(ROOT)
        self.assertTrue(ll["ok"], f"Failed lessons: {[r for r in ll['results'] if not r['pass']]}")
        self.assertGreaterEqual(ll["total"], 45)

        pin = audit_pinned_tokens()
        self.assertLessEqual(pin["estimatedTokensPerTurn"], 2000)


if __name__ == "__main__":
    unittest.main(verbosity=2)
