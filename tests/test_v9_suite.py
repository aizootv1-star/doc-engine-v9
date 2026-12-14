#!/usr/bin/env python3
"""Complete Offline V9-ULTIMATE Verification Suite (0 LLM/TTS/Image quota, 0 Remotion video renders)."""

from __future__ import annotations

import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ROOT_DIR = Path(__file__).resolve().parent.parent
PIPELINE_DIR = ROOT_DIR / "pipeline"
if str(PIPELINE_DIR) not in sys.path:
    sys.path.insert(0, str(PIPELINE_DIR))

from ad_safety_gate import validate_ad_safety, validate_midroll_breaks
from audio_master_v9 import build_audio_master
from claim_gate import validate_claim_ledger, validate_episode_claims
from color_conform_v9 import build_conform_command
from cutout_depth_prep import prepare_depth_layers
from cutout_gate import audit_cutout_png
from package_youtube_v9 import build_packaging
from qa_suite_v9 import run_qa_suite
from quota_guard import QuotaExceededError, QuotaGuard
from v9_common import EPISODES_DIR, atomic_write_json, load_json, load_models_config
from v9_dag import V9DagRunner
from v9_draft import build_offline_scaffold
from validate_schema import validate_episode_schema


class V9UltimateSuiteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.sample_dir = EPISODES_DIR / "sample-imec"
        cls.ledger_path = cls.sample_dir / "claim_ledger.json"
        cls.ledger = load_json(cls.ledger_path)

    def test_01_models_config_verified_ids(self) -> None:
        cfg = load_models_config()
        self.assertEqual(cfg["tts"]["production"], "gemini-3.8-flash-tts")
        self.assertEqual(cfg["image"]["production"], "gemini-nano-banana-2.1")
        self.assertTrue((ROOT_DIR / cfg["depth_and_matting"]["depth_onnx"]).exists())

    def test_02_offline_draft_dag_and_schema(self) -> None:
        ep = build_offline_scaffold("sample-imec", "geopolitics", self.ledger)
        ep_path = self.sample_dir / "episode.v9.json"
        dag = V9DagRunner(self.sample_dir)

        r1 = dag.run_stage(
            "test_scaffold",
            inputs=[self.ledger_path],
            outputs=[ep_path],
            fn=lambda: atomic_write_json(ep_path, ep) or {"beats": len(ep["beats"])},
            force=True,
        )
        self.assertEqual(r1["status"], "executed")
        r2 = dag.run_stage(
            "test_scaffold",
            inputs=[self.ledger_path],
            outputs=[ep_path],
            fn=lambda: {"should_not_run": True},
        )
        self.assertEqual(r2["status"], "cached")

        errs, _ = validate_episode_schema(ep)
        self.assertEqual(errs, [], f"Schema errors: {errs}")
        claim_errs = validate_episode_claims(ep, self.ledger)
        self.assertEqual(claim_errs, [], f"Claim errors: {claim_errs}")

    def test_03_schema_and_devanagari_guards(self) -> None:
        ep = build_offline_scaffold("sample-imec", "geopolitics", self.ledger)
        # Violate snappy curve cap (>42f) & Hindi uppercase rule
        bad = copy.deepcopy(ep)
        bad["beats"][0]["enterFrames"] = 60
        bad["beats"][0]["narration"] = "भारत का समुद्री व्यापार [CLAIM:C01]"
        bad["beats"][0]["typography"] = {"headline": "बड़ा बदलाव", "textTransform": "uppercase", "letterSpacing": 2}
        errs, _ = validate_episode_schema(bad)
        joined = "\n".join(errs)
        self.assertIn("exceeds <= 42f", joined)
        self.assertIn("textTransform='uppercase' forbidden", joined)
        self.assertIn("positive letterSpacing forbidden", joined)

    def test_04_claim_gate_blocks_placeholders_and_weak_sensitive(self) -> None:
        bad_ledger = copy.deepcopy(self.ledger)
        bad_ledger["claims"][0]["sensitive"] = True  # only 1 source!
        bad_ledger["claims"][0]["text"] = "Fake $22B PEAK placeholder claim."
        errs = validate_claim_ledger(bad_ledger)
        joined = "\n".join(errs)
        self.assertIn("$22b peak", joined)
        self.assertIn(">= 2 independent sources", joined)

    def test_05_packaging_and_valet_midroll_safety(self) -> None:
        ep = build_offline_scaffold("long-test", "geopolitics", self.ledger)
        # Extend episode > 240s with clean chapter resets so mid-roll breaks are triggered and checked
        base_beats = copy.deepcopy(ep["beats"])
        ep["beats"] = []
        for loop in range(8):
            for idx, b in enumerate(base_beats):
                nb = copy.deepcopy(b)
                nb["id"] = f"b_{loop}_{idx}"
                nb["chapterReset"] = idx == len(base_beats) - 1
                nb["voPauseAfterMs"] = 600 if nb["chapterReset"] else 200
                ep["beats"].append(nb)

        pkg = build_packaging(ep, self.ledger)
        self.assertEqual(len(pkg["variants"]), 3)
        self.assertEqual(pkg["testAndCompareGoal"], "WatchTimeShare")
        self.assertGreaterEqual(len(pkg["midRollBreaksSec"]), 1)
        self.assertEqual(validate_ad_safety(ep, pkg), [])

        # Confirm interruptive mid-roll inside intro is rejected
        bad_errs = validate_midroll_breaks(ep, [35.0])
        self.assertTrue(any("intro protection" in e for e in bad_errs))

        # Write real packaging.json for sample-imec
        sample_ep = load_json(self.sample_dir / "episode.v9.json")
        sample_pkg = build_packaging(sample_ep, self.ledger)
        atomic_write_json(self.sample_dir / "packaging.json", sample_pkg)

    def test_06_quota_guard_enforces_daily_limits(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            q = QuotaGuard(ledger_path=Path(td) / "quota.json")
            res = q.check_and_consume("youtube_videos_insert", 1)
            self.assertEqual(res["used"], 1)
            self.assertEqual(res["cap"], 100)
            with self.assertRaises(QuotaExceededError):
                q.check_and_consume("hero_video_calls", 1)

    def test_07_offline_audio_master_and_vo_rig_on_sample_wav(self) -> None:
        vo_raw = self.sample_dir / "audio" / "vo_raw.wav"
        self.assertTrue(vo_raw.exists(), "Sample vo_raw.wav missing")
        ep_json = self.sample_dir / "episode.v9.json"

        meta = build_audio_master(
            vo_raw=vo_raw,
            out_dir=self.sample_dir / "audio",
            bgm_stem="bgm_tension.mp3",
            episode_json=ep_json,
            fps=30,
        )
        self.assertTrue(-15.2 <= meta["lufs"] <= -13.2, f"Bad LUFS: {meta['lufs']}")
        self.assertLessEqual(meta["truePeakDb"], -0.8, f"Bad TP: {meta['truePeakDb']}")
        self.assertGreater(meta["rigFrames"], 1800)

        rig = load_json(Path(meta["voRigPath"]))
        visemes = {row["viseme"] for row in rig["frames"]}
        self.assertTrue(visemes.issubset({"M0", "M1", "M2", "M3", "M4"}))
        self.assertGreaterEqual(len(visemes), 3)

    def test_08_cutout_gate_and_depth_prep(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tdir = Path(td)
            # Valid isolated subject cutout (~35% occupancy)
            arr = np.zeros((200, 200, 4), dtype=np.uint8)
            arr[40:180, 60:140] = [180, 120, 90, 255]
            arr[38:42, 60:140, 3] = 128
            cut_ok = tdir / "host_cutout.png"
            Image.fromarray(arr, mode="RGBA").save(cut_ok)
            res_ok = audit_cutout_png(cut_ok, apply_despill=True)
            self.assertTrue(res_ok["passed"], res_ok)

            # Invalid solid unremoved box (100% alpha occupancy)
            solid = np.full((200, 200, 4), 255, dtype=np.uint8)
            cut_bad = tdir / "solid_bad.png"
            Image.fromarray(solid, mode="RGBA").save(cut_bad)
            res_bad = audit_cutout_png(cut_bad)
            self.assertFalse(res_bad["passed"])

            # Depth prep & static DOF mips
            bg = np.full((160, 240, 3), 120, dtype=np.uint8)
            bg[30:130, 70:170] = [245, 240, 225]
            bg_p = tdir / "scene_bg.jpg"
            Image.fromarray(bg, mode="RGB").save(bg_p)
            dres = prepare_depth_layers(bg_p, tdir / "depth_out")
            self.assertTrue(Path(dres["depthMap"]).exists())
            self.assertTrue(Path(dres["disocclusionMask"]).exists())
            self.assertTrue(Path(dres["mips"]["far"]).exists())

    def test_09_color_conform_flags(self) -> None:
        cmd = build_conform_command(
            raw_video=Path("raw.mp4"),
            master_audio=Path("master_v9.wav"),
            out_mp4=Path("final_1440p.mp4"),
            exact_duration_sec=70.2,
        )
        cmd_str = " ".join(cmd)
        self.assertIn("scale=2560:1440:flags=lanczos:in_range=full:out_color_matrix=bt709:out_range=tv", cmd_str)
        self.assertIn("noise=c0s=3:c0f=t+u:c1s=0:c2s=0:all_seed=42", cmd_str)
        self.assertIn("-colorspace bt709", cmd_str)
        self.assertIn("-color_range tv", cmd_str)
        self.assertNotIn("-shortest", cmd_str)

    def test_10_full_9_gate_pre_cloud_qa(self) -> None:
        report = run_qa_suite(
            episode_path=self.sample_dir / "episode.v9.json",
            ledger_path=self.ledger_path,
            packaging_path=self.sample_dir / "packaging.json",
            master_wav=self.sample_dir / "audio" / "master_v9.wav",
        )
        failed = [g for g in report["gates"] if g["status"] == "FAIL"]
        self.assertEqual(failed, [], f"QA gates failed: {json.dumps(failed, indent=2)}")
        self.assertTrue(report["passed"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
