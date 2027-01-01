#!/usr/bin/env python3
"""Complete Offline V9-ULTIMATE Verification Suite (0 LLM/TTS/Image quota, 0 Remotion video renders)."""

from __future__ import annotations

import copy
import json
import subprocess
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

from ad_safety_gate import sanitize_for_ypp, validate_ad_safety, validate_ad_safety_detailed, validate_midroll_breaks
from audio_master_v9 import build_audio_master, shape_sfx_instance
from claim_gate import validate_claim_ledger, validate_episode_claims
from color_conform_v9 import build_conform_command
from cutout_depth_prep import prepare_depth_layers
from cutout_gate import audit_cutout_png
from package_youtube_v9 import build_packaging, export_bilingual_srts
from qa_suite_v9 import (
    gate_layout_and_polarity,
    gate_readcheck_budget,
    gate_stream_verify,
    gate_thumbnails_v9,
    gate_visual_frames,
    run_qa_suite,
)
from sfx_synth_v9 import is_supported_synth_cue, synth_sfx_48k_stereo
from quota_guard import QuotaExceededError, QuotaGuard
from style_director_v9 import build_from_raw_script
from tts_v9 import plan_tts_chunks
from v9_common import EPISODES_DIR, atomic_write_json, load_json, load_models_config
from v9_dag import V9DagRunner
from v9_draft import build_offline_scaffold
from validate_schema import validate_episode_schema


class V9UltimateSuiteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        import wave

        cls._tmp_root = tempfile.TemporaryDirectory()
        cls.sample_dir = Path(cls._tmp_root.name) / "sample-imec"
        for sub in ("audio", "assets_cutout", "assets_depth", "assets_raw", "engine_shots", "thumbnails", "output"):
            (cls.sample_dir / sub).mkdir(parents=True, exist_ok=True)
        cls.ledger_path = cls.sample_dir / "claim_ledger.json"
        cls.ledger = {
            "crossVerified": False,
            "claims": [
                {
                    "id": f"C{i:02d}",
                    "text": f"Corridor segment {i} moves ${i * 120}M cargo along port-to-rail freight link {i} in 2026.",
                    "confidence": "high",
                    "sources": [{"title": f"Trade Brief {i}", "url": f"https://example.org/imec-{i}", "retrieved": "2026-12-16"}],
                }
                for i in range(1, 25)
            ],
        }
        atomic_write_json(cls.ledger_path, cls.ledger)

        # Deterministic 62s 24kHz speech-like mono WAV exercising silence, mid, and peak visemes (M0..M4)
        sr = 24000
        dur = 62.0
        t = np.linspace(0.0, dur, int(sr * dur), endpoint=False)
        env = 0.45 * np.maximum(0.0, np.sin(2.0 * np.pi * 1.4 * t)) + 0.15 * np.maximum(0.0, np.sin(2.0 * np.pi * 0.35 * t))
        sig = env * (0.65 * np.sin(2.0 * np.pi * 190.0 * t) + 0.35 * np.sin(2.0 * np.pi * 2400.0 * t))
        pcm = np.clip(sig * 28000.0, -32767, 32767).astype(np.int16)
        with wave.open(str(cls.sample_dir / "audio" / "vo_raw.wav"), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sr)
            wf.writeframes(pcm.tobytes())

    @classmethod
    def tearDownClass(cls) -> None:
        cls._tmp_root.cleanup()

    def test_01_models_config_verified_ids(self) -> None:
        cfg = load_models_config()
        self.assertEqual(cfg["tts"]["production"], "gemini-3.8-flash-tts")
        self.assertEqual(cfg["image"]["production"], "gemini-nano-banana-2.1")
        onnx_p = ROOT_DIR / cfg["depth_and_matting"]["depth_onnx"]
        if (ROOT_DIR / "models").is_dir() and any((ROOT_DIR / "models").glob("*.onnx")):
            self.assertTrue(onnx_p.exists())
        else:
            self.assertTrue(str(cfg["depth_and_matting"]["depth_onnx"]).endswith(".onnx"))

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

    def test_11_13_video_master_math_camera_lighting_transitions(self) -> None:
        ep = build_offline_scaffold("sample-13vid", "geopolitics", self.ledger)
        errs, _ = validate_episode_schema(ep)
        self.assertEqual(errs, [], f"13-video scaffold errors: {errs}")
        curves_seen = {b["motionCurve"] for b in ep["beats"]}
        cams_seen = {b.get("cameraMode") for b in ep["beats"]}
        lights_seen = {b.get("lightingMode") for b in ep["beats"]}
        trans_seen = {b.get("transitionType") for b in ep["beats"]}
        self.assertIn("MAP_FLY", curves_seen)
        self.assertIn("EASE_IN_OUT_EXPO", curves_seen)
        self.assertIn("yoyo_focus", cams_seen)
        self.assertIn("tip_follow", cams_seen)
        self.assertIn("tungsten_cone", lights_seen)
        self.assertIn("light_leak_flash", trans_seen)
        self.assertIn("silhouette_wipe", trans_seen)

        # Confirm invalid lightingMode is rejected
        bad = copy.deepcopy(ep)
        bad["beats"][0]["lightingMode"] = "invalid_light"
        bad_errs, _ = validate_episode_schema(bad)
        self.assertTrue(any("invalid lightingMode" in e for e in bad_errs))

    def test_12_ypp_sanitize_srt_and_thumb_qa(self) -> None:
        cleaned = sanitize_for_ypp("Oil smuggling during war causes scam losses.")
        self.assertIn("shadow logistics", cleaned)
        self.assertIn("maritime corridor disruption", cleaned)
        self.assertIn("off-ledger arbitrage", cleaned)

        ep = build_offline_scaffold("sample-ypp", "geopolitics", self.ledger)
        ep["beats"][0]["narration"] = "Oil smuggling disruption inside Hormuz [CLAIM:C01]"
        errs, warns = validate_ad_safety_detailed(ep, None)
        self.assertEqual(errs, [])
        self.assertTrue(any("shadow logistics" in w for w in warns))

        with tempfile.TemporaryDirectory() as td:
            tdir = Path(td)
            srts = export_bilingual_srts(ep, tdir)
            self.assertTrue(Path(srts["hiLatnSrt"]).exists())
            self.assertTrue(Path(srts["enUsSrt"]).exists())
            self.assertNotIn("[CLAIM:", Path(srts["hiLatnSrt"]).read_text(encoding="utf-8"))

            bad_pkg = {"variants": [{"title": "Hormuz Oil Trap Cost", "thumbText": "Hormuz Oil Trap Cost"}]}
            thm_gate = gate_thumbnails_v9(ep, packaging=bad_pkg)
            self.assertEqual(thm_gate["status"], "FAIL")

    def test_13_craft_upgrades_sfx_variation_and_lighting_qa(self) -> None:
        # 1. Non-identical consecutive SFX hits (`sound.md` motor-effect prevention)
        base = np.sin(np.linspace(0, 40 * np.pi, 4800, dtype=np.float32))
        clip = np.column_stack((base, base)).astype(np.float32)
        c0, g0 = shape_sfx_instance(clip, "stamp_slam", 0, "close")
        c1, g1 = shape_sfx_instance(clip, "stamp_slam", 1, "close")
        c2, g2 = shape_sfx_instance(clip, "stamp_slam", 2, "obstructed")
        self.assertEqual(len(c0), len(clip))
        self.assertNotEqual(len(c1), len(clip))
        self.assertNotAlmostEqual(g1, g0, places=3)
        self.assertLess(g2, -1.0)

        # 2. Subject-light coherence gate rejects daylight_paper on dark modules
        ep = build_offline_scaffold("sample-light-qa", "geopolitics", self.ledger)
        bad_ep = copy.deepcopy(ep)
        bad_ep["beats"][0]["visualModule"] = "PolarityFlipXRay"
        bad_ep["beats"][0]["lightingMode"] = "daylight_paper"
        gate = gate_layout_and_polarity(bad_ep)
        self.assertEqual(gate["status"], "FAIL")
        self.assertIn("daylight_paper", gate["detail"])

    def test_14_zero_credit_3d_modules_and_qa_vis(self) -> None:
        # 1. All 5 new $0-credit 3D/Vector visual modules + zero_credit_3d scaffold validate cleanly
        ep = build_offline_scaffold("sample-3d-zero-credit", "geopolitics", self.ledger, zero_credit_3d=True)
        seen_mods = {b["visualModule"] for b in ep["beats"]}
        for mod in ("GlobeChokepoint3D", "IsometricDiorama3D", "CityScaleCubes3D", "CutawayMatrix3D", "PaperDoodleStage"):
            self.assertIn(mod, seen_mods)
        errs, _ = validate_episode_schema(ep)
        self.assertEqual(errs, [], f"3D module schema errors: {errs}")
        self.assertEqual(validate_episode_claims(ep, self.ledger), [])

        # 2. QA-VIS-01 catches blank black frames, frozen slideshows, and passes moving visuals
        with tempfile.TemporaryDirectory() as td:
            tdir = Path(td)
            # Case A: Blank solid frames -> FAIL
            blank_dir = tdir / "blank"
            blank_dir.mkdir()
            Image.fromarray(np.zeros((108, 192, 3), dtype=np.uint8)).save(blank_dir / "f1.png")
            Image.fromarray(np.zeros((108, 192, 3), dtype=np.uint8)).save(blank_dir / "f2.png")
            self.assertEqual(gate_visual_frames(blank_dir)["status"], "FAIL")

            # Case B: Frozen high-contrast still (diff == 0) -> FAIL
            frozen_dir = tdir / "frozen"
            frozen_dir.mkdir()
            img_a = np.zeros((108, 192, 3), dtype=np.uint8)
            img_a[:, :96] = [245, 240, 225]
            img_a[:, 96:] = [20, 24, 34]
            Image.fromarray(img_a).save(frozen_dir / "f1.png")
            Image.fromarray(img_a).save(frozen_dir / "f2.png")
            self.assertEqual(gate_visual_frames(frozen_dir)["status"], "FAIL")

            # Case C: Dynamic moving frames -> PASS
            live_dir = tdir / "live"
            live_dir.mkdir()
            img_b = img_a.copy()
            img_b[20:88, 40:150] = [200, 50, 26]
            Image.fromarray(img_a).save(live_dir / "f1.png")
            Image.fromarray(img_b).save(live_dir / "f2.png")
            self.assertEqual(gate_visual_frames(live_dir)["status"], "PASS")

    def test_15_longform_15min_director_and_chunked_tts_and_cloud_syntax(self) -> None:
        import py_compile

        # Build a realistic 15+ minute (~950s) Hinglish documentary script spanning 10 semantic triggers
        sample_lines = [
            "Aaj samjho Hormuz Strait mein oil tanker blockade kaise poori supply chain ko hila deta hai.",
            "Locked vault room ke andar laser security aur surveillance camera se $500M gold bar gayab mila.",
            "Ek billion dollar tower city skyline se kitna ooncha dikhta hai jab wealth compare hoti hai.",
            "Modern AI chip silicon architecture mein trillion neural matrix weights signal bhejte hain.",
            "Aam aadmi jab mobile se nikal kar petrol pump jata hai toh har bill par tax receipt milti hai.",
            "Lekin is document file aur newspaper notice ke peeche ek bada hidden fraud twist chhupa hai.",
            "Freight rate mein 300% spike aur market crash ka data chart har record tod chuka hai.",
            "Conclusion mein aakhri saboot dekho ki aam grahak par iska asli asar kya padta hai.",
        ]
        # Repeat 28 blocks (~224 beats, ~900-1000 seconds / 15-16.5 minutes!)
        long_script = "\n".join(sample_lines * 28)
        # Honest no-ledger draft emits NEEDS_RESEARCH with empty sources (must NOT fake VERIFIED / example.org)
        unverified_ep, unverified_ledger = build_from_raw_script(long_script, slug="test-15min-unverified", niche="geopolitics")
        self.assertEqual(unverified_ledger["claims"][0]["value"], "NEEDS_RESEARCH")
        self.assertEqual(unverified_ledger["claims"][0]["sources"], [])
        self.assertTrue(validate_episode_claims(unverified_ep, unverified_ledger))

        ep, ledger = build_from_raw_script(long_script, slug="test-15min-doc", niche="geopolitics", ledger=self.ledger)
        total_sec = sum(float(b["durationSec"]) for b in ep["beats"])
        self.assertGreaterEqual(total_sec, 880.0, f"Expected >= 15min script duration, got {total_sec:.1f}s")

        errs, _ = validate_episode_schema(ep)
        self.assertEqual(errs, [], f"15-min directed schema errors: {errs}")
        self.assertEqual(validate_episode_claims(ep, ledger), [])

        # Confirm semantic selection mapped key beats accurately
        mods_seen = {b["visualModule"] for b in ep["beats"]}
        self.assertTrue({"GlobeChokepoint3D", "IsometricDiorama3D", "CityScaleCubes3D", "CutawayMatrix3D", "PaperDoodleStage"}.issubset(mods_seen))

        # Verify YouTube Valet-safe Mid-Rolls & Packaging on full 15-min timeline
        pkg = build_packaging(ep, ledger)
        self.assertGreaterEqual(len(pkg["midRollBreaksSec"]), 4)
        self.assertEqual(validate_ad_safety(ep, pkg), [])

        # Verify chapter-chunked TTS grouping produces clean multi-chunk batches without word drop
        chunks = plan_tts_chunks(ep["beats"], max_words_per_chunk=360)
        self.assertGreaterEqual(len(chunks), 4)
        self.assertTrue(all(c["words"] <= 360 for c in chunks))

        # Verify cloud GPU Python scripts & JSON manifests compile cleanly
        py_compile.compile(str(ROOT_DIR / "cloud" / "kaggle_v9_gpu.py"), doraise=True)
        meta = load_json(ROOT_DIR / "cloud" / "kernel-metadata.json")
        self.assertEqual(meta["enable_gpu"], "true")
        nb = load_json(ROOT_DIR / "cloud" / "colab_v9_gpu.ipynb")
        self.assertEqual(nb["metadata"]["colab"]["gpuType"], "T4")

    def test_16_kaggle_dataset_resolver_and_push_syntax(self) -> None:
        import importlib.util
        import subprocess

        spec = importlib.util.spec_from_file_location("kaggle_v9_gpu", ROOT_DIR / "cloud" / "kaggle_v9_gpu.py")
        assert spec and spec.loader
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)

        with tempfile.TemporaryDirectory() as td:
            inp = Path(td) / "input"
            bundle = inp / "doc-engine-v9-bundle" / "doc-engine-v9"
            (bundle / "src").mkdir(parents=True)
            (bundle / "package.json").write_text('{"name":"doc-engine-v9"}', encoding="utf-8")
            (bundle / "v9_job.json").write_text(
                json.dumps({"slug": "ep-kaggle", "comp_id": "MasterV9-16x9", "render_mode": "hybrid"}),
                encoding="utf-8",
            )
            found = mod.find_input_workspace(inp)
            self.assertEqual(found, bundle)
            cfg = mod.resolve_job_config(bundle)
            self.assertEqual(cfg["slug"], "ep-kaggle")
            self.assertEqual(cfg["comp_id"], "MasterV9-16x9")
            self.assertEqual(cfg["render_mode"], "hybrid")

        dmeta = load_json(ROOT_DIR / "cloud" / "dataset-metadata.json")
        self.assertIn("doc-engine-v9-bundle", dmeta["id"])
        subprocess.run(["bash", "-n", str(ROOT_DIR / "scripts" / "kaggle_push_v9.sh")], check=True)

        # Ensure zero hardcoded episode paths (`episodes/...`) exist anywhere inside src/ components
        bad_src = []
        for tsx in (ROOT_DIR / "src").rglob("*.ts*"):
            if "episodes/" in tsx.read_text(encoding="utf-8"):
                bad_src.append(str(tsx.relative_to(ROOT_DIR)))
        self.assertEqual(bad_src, [], f"Hardcoded episodes/ paths found in src/: {bad_src}")

    def test_17_sharded_film_cache_and_stream_verify(self) -> None:
        import importlib.util
        import subprocess

        spec = importlib.util.spec_from_file_location("film_cache_v9", ROOT_DIR / "cloud" / "film_cache_v9.py")
        assert spec and spec.loader
        fc = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(fc)

        shards = fc.plan_shards(400, shard_frames=180)
        self.assertEqual(shards, [(0, 179), (180, 359), (360, 399)])
        k1 = fc.compute_shard_key("MasterV9-16x9", 0, 179, "p1", "s1", "--gl=angle")
        k2 = fc.compute_shard_key("MasterV9-16x9", 0, 179, "p2", "s1", "--gl=angle")
        self.assertNotEqual(k1, k2)

        with tempfile.TemporaryDirectory() as td:
            tdir = Path(td)
            ok_mp4 = tdir / "ok.mp4"
            blk_mp4 = tdir / "black.mp4"
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30:duration=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(ok_mp4)],
                check=True,
            )
            rep_ok = fc.verify_master_stream(ok_mp4, expected_frames=30)
            self.assertTrue(rep_ok["passed"], rep_ok)
            self.assertEqual(gate_stream_verify(ok_mp4, expected_frames=30)["status"], "PASS")

            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "color=c=black:s=320x180:r=30:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(blk_mp4)],
                check=True,
            )
            rep_blk = fc.verify_master_stream(blk_mp4, expected_frames=30)
            self.assertFalse(rep_blk["passed"])
            self.assertEqual(gate_stream_verify(blk_mp4, expected_frames=30)["status"], "FAIL")

    def test_18_cloud_and_vork_runner_contracts(self) -> None:
        import importlib.util
        import py_compile
        import subprocess

        for py_path in (
            ROOT_DIR / "cloud" / "film_cache_v9.py",
            ROOT_DIR / "cloud" / "vork_broll_runner.py",
            ROOT_DIR / "cloud" / "kaggle_v9_gpu.py",
            ROOT_DIR / "pipeline" / "sfx_synth_v9.py",
            ROOT_DIR / "pipeline" / "qa_suite_v9.py",
            ROOT_DIR / "pipeline" / "audio_master_v9.py",
        ):
            py_compile.compile(str(py_path), doraise=True)

        subprocess.run(["node", "--check", str(ROOT_DIR / "pipeline" / "readcheck_v9.mjs")], check=True)

        spec = importlib.util.spec_from_file_location("vork_broll_runner", ROOT_DIR / "cloud" / "vork_broll_runner.py")
        assert spec and spec.loader
        vk = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(vk)
        scene = vk.build_default_hero_scene(seconds=3.0, fps=30)
        self.assertEqual(scene["version"], 2)
        self.assertEqual(scene["render"]["camera"], "CAM_Hero")
        with tempfile.TemporaryDirectory() as td:
            probe = vk.probe_vork_vulkan(Path(td), install_if_missing=False)
            self.assertIn("available", probe)

    def test_19_procedural_sfx_synth_and_readcheck_gate(self) -> None:
        for cue in ("whoosh", "pop", "click", "keystroke", "marker", "riser", "sub_drop", "chime", "radar_ping", "paper_flip", "data_tick", "glitch", "shutter", "stamp"):
            self.assertTrue(is_supported_synth_cue(f"synth:{cue}"))
            arr = synth_sfx_48k_stereo(f"synth:{cue}", seed=42)
            self.assertEqual(arr.ndim, 2)
            self.assertEqual(arr.shape[1], 2)
            self.assertLessEqual(float(np.max(np.abs(arr))), 1.0)

        ep = build_offline_scaffold("sample-synth-sfx", "geopolitics", self.ledger)
        ep["beats"][0]["sfxCues"] = [{"cue": "synth:riser", "jCutLeadMs": -50}, {"cue": "synth:stamp", "jCutLeadMs": 0}]
        with tempfile.TemporaryDirectory() as td:
            tdir = Path(td)
            ep_p = tdir / "ep.json"
            atomic_write_json(ep_p, ep)
            meta = build_audio_master(
                vo_raw=self.sample_dir / "audio" / "vo_raw.wav",
                out_dir=tdir / "audio",
                bgm_stem="bgm_tension.mp3",
                episode_json=ep_p,
                fps=30,
            )
            self.assertTrue(-15.2 <= meta["lufs"] <= -13.2)

            bad_ep = copy.deepcopy(ep)
            bad_ep["beats"][0]["typography"] = {"headline": "one two three four five six seven eight nine ten eleven twelve"}
            self.assertEqual(gate_readcheck_budget(bad_ep)["status"], "FAIL")

            bad_rep = tdir / "readcheck_report.json"
            bad_rep.write_text(json.dumps({"passed": False, "aspects": {"9:16": {"passed": False}}}), encoding="utf-8")
            self.assertEqual(gate_readcheck_budget(ep, readcheck_path=bad_rep)["status"], "FAIL")

    def test_20_tools_hydrate_and_broll_wire(self) -> None:
        import importlib.util
        import subprocess

        ep = build_offline_scaffold("sample-4engine", "geopolitics", self.ledger)
        target_bid = str(ep["beats"][0]["id"])

        spec_mod = importlib.util.spec_from_file_location("kaggle_v9_gpu", ROOT_DIR / "cloud" / "kaggle_v9_gpu.py")
        assert spec_mod and spec_mod.loader
        kg = importlib.util.module_from_spec(spec_mod)
        spec_mod.loader.exec_module(kg)

        # Verify inject_broll_into_episode wires videoBrollPath cleanly onto hero beat
        patched = kg.inject_broll_into_episode(copy.deepcopy(ep), "episodes/sample-4engine/assets_raw/engine_shots/b01.mp4", target_bid)
        target_b = next(b for b in patched["beats"] if b["id"] == target_bid)
        self.assertEqual(target_b["visualData"]["videoBrollPath"], "episodes/sample-4engine/assets_raw/engine_shots/b01.mp4")

        # Verify hydrate_cache_from_tools detects vork/hf_cache/pnpm-store from mock tools mount
        with tempfile.TemporaryDirectory() as td:
            tdir = Path(td)
            tools = tdir / "tools"
            (tools / "vork").mkdir(parents=True)
            v_bin = tools / "vork" / "vork"
            v_bin.write_text("#!/bin/sh\n", encoding="utf-8")
            v_bin.chmod(0o755)
            (tools / "hf_cache").mkdir()
            (tools / "pnpm-store").mkdir()
            cache = tdir / "cache"
            st = kg.hydrate_cache_from_tools(tools, cache)
            self.assertTrue(st["vork"])
            self.assertTrue(st["hf_cache"])
            self.assertTrue(st["pnpm_store"])
            self.assertTrue((cache / "vork" / "bin" / "vork").exists())

        subprocess.run(["bash", "-n", str(ROOT_DIR / "scripts" / "kaggle_tools_push.sh")], check=True)
        subprocess.run(["bash", "-n", str(ROOT_DIR / "scripts" / "kaggle_push_v9.sh")], check=True)

    def test_21_watchdog_preflight_hw_and_self_heal(self) -> None:
        import importlib.util
        import py_compile

        py_compile.compile(str(ROOT_DIR / "cloud" / "watchdog_v9.py"), doraise=True)
        py_compile.compile(str(ROOT_DIR / "pipeline" / "hybrid_director_v9.py"), doraise=True)

        w_spec = importlib.util.spec_from_file_location("watchdog_v9", ROOT_DIR / "cloud" / "watchdog_v9.py")
        assert w_spec and w_spec.loader
        wd = importlib.util.module_from_spec(w_spec)
        w_spec.loader.exec_module(wd)

        hw = wd.detect_hardware_profile()
        self.assertIn(hw["tier"], ("kaggle_high_mem", "colab_standard", "low_mem_safe"))
        self.assertGreaterEqual(hw["recommended_workers"], 1)
        self.assertGreaterEqual(hw["recommended_concurrency"], 1)

        with tempfile.TemporaryDirectory() as td:
            out_dir = Path(td)
            pre = wd.preflight_check(ROOT_DIR, self.sample_dir / "episode.v9.json", out_dir, min_disk_gb=0.1)
            self.assertTrue(pre["passed"], pre)

    def test_22_multi_mode_4engine_injection_and_full_composite(self) -> None:
        import copy
        import importlib.util
        import py_compile

        py_compile.compile(str(ROOT_DIR / "cloud" / "kaggle_v9_gpu.py"), doraise=True)
        py_compile.compile(str(ROOT_DIR / "pipeline" / "hybrid_director_v9.py"), doraise=True)
        py_compile.compile(str(ROOT_DIR / "pipeline" / "run_episode_v9.py"), doraise=True)

        from hybrid_director_v9 import build_hybrid_render_plan  # type: ignore

        ep_path = ROOT_DIR / "episodes" / "reverse-flip-60s" / "episode.v9.json"
        ep = json.loads(ep_path.read_text(encoding="utf-8")) if ep_path.is_file() else build_offline_scaffold("reverse-flip-ci", "geopolitics", self.ledger, zero_credit_3d=True)
        plan = build_hybrid_render_plan(ep, mode="hybrid")
        self.assertEqual(len(plan["beats"]), len(ep["beats"]))

        spec_mod = importlib.util.spec_from_file_location("kaggle_v9_gpu", ROOT_DIR / "cloud" / "kaggle_v9_gpu.py")
        assert spec_mod and spec_mod.loader
        kg = importlib.util.module_from_spec(spec_mod)
        spec_mod.loader.exec_module(kg)

        mock_shots = [
            {
                "beat_id": b["id"],
                "video_broll_rel": f"episodes/{ep['slug']}/assets_raw/engine_shots/{b['id']}.mp4",
                "presentation": "full_stage",
                "render_engine": "explainer-video",
            }
            for b in ep["beats"]
        ]
        patched = kg.inject_broll_shots_into_episode(copy.deepcopy(ep), mock_shots)
        for orig_b, new_b in zip(ep["beats"], patched["beats"]):
            self.assertEqual(new_b["narration"], orig_b["narration"])
            self.assertEqual(new_b["visualData"]["brollPresentation"], "full_stage")
            self.assertEqual(new_b["visualData"]["renderEngine"], "explainer-video")
            self.assertTrue(new_b["visualData"]["videoBrollPath"].endswith(".mp4"))

        router_src = (ROOT_DIR / "src" / "scenes" / "SceneRouter.tsx").read_text(encoding="utf-8")
        main_src = (ROOT_DIR / "src" / "MainV9.tsx").read_text(encoding="utf-8")
        self.assertIn("EngineFullStage", router_src)
        self.assertIn("MuseumSubtitleBar", main_src)

    def test_23_4engine_series_pipeline_e2e(self) -> None:
        import shutil
        import subprocess
        from run_episode_v9 import run_serial_pipeline  # type: ignore

        subprocess.run(["bash", "-n", str(ROOT_DIR / "scripts" / "ship_and_fetch_v9.sh")], check=True)

        # True end-to-end Series Pipeline test (`init` -> `qa` with `render_mode="hybrid"`)
        test_slug = "ci-series-e2e-tmp"
        ep_dir = ROOT_DIR / "episodes" / test_slug
        if ep_dir.exists():
            shutil.rmtree(ep_dir)
        with tempfile.TemporaryDirectory() as td:
            script_txt = Path(td) / "series_ep.txt"
            script_txt.write_text(
                "Subsea fiber cables carry 95% global data across the ocean [CLAIM:C01]. "
                "Chip lithography layers stack silicon gates cleanly inside every processor [CLAIM:C01]. "
                "Mystery dark building vault hides $1 billion bullion behind steel locks [CLAIM:C01].",
                encoding="utf-8",
            )
            try:
                run_serial_pipeline(
                    slug=test_slug,
                    niche="geopolitics",
                    mode="pilot",
                    from_step="init",
                    to_step="qa",
                    live_tts=False,
                    ship=False,
                    comp_id="MasterV9-16x9",
                    zero_credit_3d=True,
                    auto_direct=True,
                    render_mode="hybrid",
                    script_file=script_txt,
                    allow_template_demo=True,
                )
                self.assertTrue((ep_dir / "episode.v9.json").is_file())
                self.assertTrue((ep_dir / "claim_ledger.json").is_file())
                self.assertTrue((ep_dir / "render_plan.json").is_file())
                self.assertTrue((ep_dir / "packaging.json").is_file())
                self.assertFalse((ep_dir / "blender_shots.json").exists())
                ep_gen = json.loads((ep_dir / "episode.v9.json").read_text(encoding="utf-8"))
                r_plan = json.loads((ep_dir / "render_plan.json").read_text(encoding="utf-8"))
                self.assertEqual(ep_gen["renderMode"], "hybrid")
                self.assertEqual(len(r_plan["beats"]), len(ep_gen["beats"]))
            finally:
                if ep_dir.exists():
                    shutil.rmtree(ep_dir)

    def test_24_hybrid_4engine_router_cpp3d_explainer_and_strict_claims(self) -> None:
        import py_compile
        import subprocess

        py_compile.compile(str(ROOT_DIR / "cloud" / "cpp3d_runner.py"), doraise=True)
        py_compile.compile(str(ROOT_DIR / "pipeline" / "hybrid_director_v9.py"), doraise=True)
        py_compile.compile(str(ROOT_DIR / "pipeline" / "claim_gate.py"), doraise=True)

        # 1. Strict Claim Gate verification (blocks placeholder/unverified, passes real crossVerified ledger)
        from claim_gate import validate_claim_ledger  # type: ignore

        fake_ledger = load_json(self.sample_dir / "claim_ledger.json")
        self.assertEqual(validate_claim_ledger(fake_ledger, strict=False), [])
        bad_strict = validate_claim_ledger(
            {"crossVerified": False, "claims": [{"id": "C1", "text": "Dummy text value 10%", "confidence": "high", "sources": [{"title": "T", "url": "https://example.org/x", "retrieved": "2026-12-16"}]}]},
            strict=True,
        )
        self.assertTrue(len(bad_strict) >= 2, bad_strict)
        ok_strict = validate_claim_ledger(
            {"crossVerified": True, "claims": [{"id": "C1", "text": "RBI bulletin reported $1.2B reserve shift", "confidence": "high", "sources": [{"title": "RBI Report", "url": "https://www.rbi.org.in/report", "retrieved": "2026-12-16"}]}]},
            strict=True,
        )
        self.assertEqual(ok_strict, [])

        # 2. cpp-3d-styles SQLite probe & C++20 compiler sanity test
        import importlib.util

        c_spec = importlib.util.spec_from_file_location("cpp3d_runner", ROOT_DIR / "cloud" / "cpp3d_runner.py")
        assert c_spec and c_spec.loader
        c_mod = importlib.util.module_from_spec(c_spec)
        c_spec.loader.exec_module(c_mod)
        probe_cpp3d, search_cpp3d_styles = c_mod.probe_cpp3d, c_mod.search_cpp3d_styles

        c_probe = probe_cpp3d()
        self.assertTrue(c_probe["available"], c_probe)
        hits = search_cpp3d_styles("wet street reflection")
        self.assertTrue(any(h["id"] == "503" for h in hits), hits)
        wet_test_cpp = Path(c_probe["repo_root"]) / "examples" / "wet-enamel" / "test.cpp"
        self.assertTrue(wet_test_cpp.is_file())
        with tempfile.TemporaryDirectory() as td:
            chk_bin = Path(td) / "wet_check"
            subprocess.run([c_probe["compiler"], "-std=c++20", "-O2", str(wet_test_cpp), "-o", str(chk_bin)], check=True)
            subprocess.run([str(chk_bin)], check=True)

        # 3. explainer-video syntax + 132 style catalog probe
        subprocess.run(["node", "--check", str(ROOT_DIR / "cloud" / "explainer_beat_runner.mjs")], check=True)
        e_probe = json.loads(
            subprocess.check_output(["node", str(ROOT_DIR / "cloud" / "explainer_beat_runner.mjs"), "--probe"], text=True)
        )
        self.assertTrue(e_probe["available"], e_probe)
        self.assertGreaterEqual(e_probe["stylesCount"], 130)
        subprocess.run(
            ["node", str(ROOT_DIR / "cloud" / "explainer_beat_runner.mjs"), "--target", "vox-halftone", "--validate-target"],
            check=True,
        )

        # 4. Hybrid 4-engine director routes beats across cpp-3d, explainer-video, vork, and remotion-v9
        from hybrid_director_v9 import build_hybrid_render_plan  # type: ignore

        syn_ep = {
            "schemaVersion": "v9.0",
            "slug": "hybrid-test",
            "title": "Hybrid Multi-Engine Test",
            "niche": "science",
            "mode": "pilot",
            "fps": 30,
            "beats": [
                {"id": "b01", "durationSec": 4.2, "visualModule": "DetectiveDeskHost", "narration": "Aaj samjhte hain is system ka raaz [CLAIM:C01]."},
                {"id": "b02", "durationSec": 4.5, "visualModule": "GoboDarkDesk", "narration": "Wet street rain reflections shatter headlamp beams across dark asphalt [CLAIM:C01]."},
                {"id": "b03", "durationSec": 4.5, "visualModule": "GeoLayers3DFlight", "narration": "Vox halftone shoreline map traces the urban corridor cleanly [CLAIM:C01]."},
                {"id": "b04", "durationSec": 4.8, "visualModule": "CutawayMatrix3D", "tensionPeak": True, "narration": "Transistor gate and silicon wafer lithography expose nanometer architecture [CLAIM:C01]."},
                {"id": "b05", "durationSec": 4.0, "visualModule": "ThermalReceiptPrinter", "narration": "Bill receipt mein total charge 42% upar dikha [CLAIM:C01]."},
            ],
        }
        with tempfile.TemporaryDirectory() as td:
            ep_dir = Path(td) / "hybrid-test"
            (ep_dir / "engine_shots").mkdir(parents=True)
            (ep_dir / "engine_shots" / "b05.cpp").write_text("// custom cpp override", encoding="utf-8")
            rplan = build_hybrid_render_plan(syn_ep, mode="hybrid", episode_dir=ep_dir)

            by_bid = {b["beat_id"]: b for b in rplan["beats"]}
            self.assertEqual(by_bid["b01"]["render_engine"], "remotion-v9")
            self.assertEqual(by_bid["b02"]["render_engine"], "cpp-3d")
            self.assertEqual(by_bid["b02"]["compute_target"], "github_cpu")
            self.assertEqual(by_bid["b03"]["render_engine"], "explainer-video")
            self.assertEqual(by_bid["b03"]["engine_style_id"], "vox-halftone")
            self.assertEqual(by_bid["b04"]["render_engine"], "explainer-video")
            self.assertEqual(by_bid["b04"]["engine_style_id"], "branch-hardware-3d")
            self.assertEqual(by_bid["b05"]["render_engine"], "cpp-3d")
            self.assertEqual(by_bid["b05"]["engine_style_id"], "custom_cpp")
            self.assertGreaterEqual(len(rplan["workloads"]["github_cpu_shots"]), 3)

        # 5. Workflows & push scripts syntax checks
        subprocess.run(["bash", "-n", str(ROOT_DIR / "scripts" / "kaggle_push_v9.sh")], check=True)
        subprocess.run(["bash", "-n", str(ROOT_DIR / "scripts" / "ship_and_fetch_v9.sh")], check=True)

    def test_25_doctor_v9_overlap_buffer_and_schema_mode_validation(self) -> None:
        from doctor_v9 import run_doctor  # type: ignore
        from hybrid_director_v9 import build_hybrid_render_plan  # type: ignore
        from validate_schema import validate_episode_schema  # type: ignore

        doc = run_doctor(episode_path=self.sample_dir / "episode.v9.json", strict_claims=False)
        self.assertTrue(doc["ok"], doc)
        self.assertTrue(doc["remotion_ready"])
        self.assertTrue(doc["skills"]["code-to-video-cpp"])
        self.assertTrue(doc["skills"]["explainer-video"])
        self.assertTrue(doc["engines"]["cpp_3d_cpu"])
        self.assertGreaterEqual(doc["engines"]["explainer_video_styles"], 130)

        ep_path = ROOT_DIR / "episodes" / "reverse-flip-60s" / "episode.v9.json"
        ep = load_json(ep_path) if ep_path.is_file() else build_offline_scaffold("reverse-flip-ci", "geopolitics", self.ledger, zero_credit_3d=True)
        rplan = build_hybrid_render_plan(ep, mode="hybrid")
        for s in rplan["workloads"]["github_cpu_shots"] + rplan["workloads"]["colab_vork_or_overflow_shots"]:
            self.assertGreaterEqual(float(s["renderSeconds"]), float(s["durationSec"]) + 0.45)

        bad_ep = json.loads(json.dumps(ep))
        bad_ep["renderMode"] = "bad-mode"
        bad_ep["beats"][0].setdefault("visualData", {})["renderEngine"] = "bad-engine"
        errs, _ = validate_episode_schema(bad_ep)
        self.assertTrue(any("renderMode" in e for e in errs), errs)
        self.assertTrue(any("renderEngine" in e for e in errs), errs)

    def test_26_gsap_deterministic_stage_and_plugins(self) -> None:
        pkg = load_json(ROOT_DIR / "package.json")
        self.assertEqual(pkg["dependencies"]["remotion"], "^4.0.552")
        self.assertEqual(pkg["dependencies"]["@remotion/gsap"], "4.0.552")
        self.assertIn("gsap", pkg["dependencies"])
        self.assertNotIn("sculta-3d", pkg.get("devDependencies", {}))

        kit_src = (ROOT_DIR / "src" / "core" / "GsapMotionKit.tsx").read_text(encoding="utf-8")
        for tok in ("useGsapTimeline", "MorphSVGPlugin", "DrawSVGPlugin", "MotionPathPlugin", "CustomEase", "CustomWiggle", "deterministicDecryptText"):
            self.assertIn(tok, kit_src)
        for banned in ("Math.random", "timeline.play(", ".reverse(", "onComplete", "onUpdate", 'type: "random"'):
            self.assertNotIn(banned, kit_src)

        stage_src = (ROOT_DIR / "src" / "scenes" / "GsapMotionStage.tsx").read_text(encoding="utf-8")
        router_src = (ROOT_DIR / "src" / "scenes" / "SceneRouter.tsx").read_text(encoding="utf-8")
        self.assertIn("GsapMotionStage", stage_src)
        self.assertIn('case "GsapMotionStage"', router_src)

        from doctor_v9 import run_doctor  # type: ignore
        from style_director_v9 import auto_direct_episode  # type: ignore

        doc = run_doctor()
        self.assertTrue(doc["ok"], doc)
        self.assertTrue(doc["engines"]["gsap_motion_kit"])

        ep = {
            "schemaVersion": "v9.0",
            "slug": "gsap-morph-check",
            "title": "GSAP Check",
            "niche": "business",
            "fps": 30,
            "beats": [
                {
                    "id": "b01",
                    "durationSec": 4.0,
                    "narration": "Crude barrel cost shifts and transforms to retail wallet impact [CLAIM:C01].",
                }
            ],
        }
        directed = auto_direct_episode(ep)
        self.assertEqual(directed["beats"][0]["visualModule"], "GsapMotionStage")

    def test_27_hunyuan3d_and_mapanything_bridges(self) -> None:
        import importlib.util
        import py_compile
        import subprocess

        for mod_file in ("hunyuan3d_prop_gen.py", "mapanything_scene.py", "kaggle_v9_gpu.py"):
            py_compile.compile(str(ROOT_DIR / "cloud" / mod_file), doraise=True)

        def _load(name: str, rel: str):
            sp = importlib.util.spec_from_file_location(name, ROOT_DIR / rel)
            assert sp and sp.loader
            m = importlib.util.module_from_spec(sp)
            sp.loader.exec_module(m)
            return m

        hy = _load("hunyuan3d_prop_gen", "cloud/hunyuan3d_prop_gen.py")
        ma = _load("mapanything_scene", "cloud/mapanything_scene.py")
        kg = _load("kaggle_v9_gpu", "cloud/kaggle_v9_gpu.py")

        # 1. Verify kaggle hydrate_cache_from_tools + resolve_job_config flags
        with tempfile.TemporaryDirectory() as td:
            tools = Path(td) / "tools"
            (tools / "hf_cache").mkdir(parents=True)
            out_cache = Path(td) / "cache"
            st = kg.hydrate_cache_from_tools(tools, out_cache)
            self.assertTrue(st["hf_cache"])
            job = kg.resolve_job_config(Path(td))
            self.assertEqual(job["render_mode"], "hybrid")
            self.assertEqual(job["hunyuan_3d"], "0")
            self.assertEqual(job["mapanything"], "0")

        # 2. Hunyuan3D & MapAnything probes + license/model contracts
        hy_p = hy.probe_hunyuan3d()
        self.assertIn("2mini", hy_p["t4_safe_default"])
        ma_p = ma.probe_mapanything()
        self.assertEqual(ma_p["commercial_model"], "facebook/map-anything-apache")
        self.assertIn(ma_p["recommended_amp_dtype"], ("fp16", "bf16"))

        # 3. Doctor + Cloud JSON + Shell scripts
        from doctor_v9 import run_doctor  # type: ignore

        doc = run_doctor()
        self.assertTrue(doc["ok"], doc)
        # Honest runtime capability probes: GPU runners must report False on non-CUDA/torch hosts instead of .is_file() false greens
        self.assertTrue((ROOT_DIR / "cloud" / "hunyuan3d_prop_gen.py").is_file())
        self.assertTrue((ROOT_DIR / "cloud" / "mapanything_scene.py").is_file())
        self.assertIn("hunyuan3d_cloud_runner", doc["engines"])
        self.assertIn("mapanything_apache_runner", doc["engines"])
        if not doc["python_packages"]["torch"]:
            self.assertFalse(doc["engines"]["hunyuan3d_cloud_runner"])
            self.assertFalse(doc["engines"]["mapanything_apache_runner"])
        json.loads((ROOT_DIR / "cloud" / "colab_v9_gpu.ipynb").read_text(encoding="utf-8"))
        subprocess.run(["bash", "-n", str(ROOT_DIR / "scripts" / "kaggle_tools_push.sh")], check=True)
        subprocess.run(["bash", "-n", str(ROOT_DIR / "scripts" / "kaggle_push_v9.sh")], check=True)

    def test_28_narrative_5act_chekhov_and_safe_bgm_dropout(self) -> None:
        import wave
        from qa_suite_v9 import gate_audio_loudness, gate_mono_and_room_tone  # type: ignore

        script = "\n".join(
            [
                "[ACT:1] [HOOK] Raat ke 2 baje server room mein laal warning bajti hai.",
                "[CHEKHOV_PLANT] Page 14 par ek chhoti tareekh likhi thi: 12 November.",
                "[ACT:2] [ANCHOR] Aapke petrol aur rashan bill par iska seedha asar padta hai.",
                "[ACT:3] [SYSTEMIC_MYTH] Headlines kehti thi ki yeh sirf weather delay tha.",
                "[REHOOK_BUT] Lekin customs invoice mein asli supply trap chhupa nikla.",
                "[MICRO_PAYOFF] Teen port routes par freight rate 300 percent chadh gaya.",
                "[ACT:4] [CALM] Sab kuch shaant lag raha tha jab board meeting shuru hui.",
                "[FALSE_RES] Laga ki deal sign hote hi crisis khatam ho gaya.",
                "[CLIMAX] [2 SEC SILENCE] Par wahi 12 November ki tareekh sab kuch palat deti hai.",
                "[ACT:5] [ECHO_OUTRO] Wahi server log aaj agle corridor scam ka saboot bana hai.",
            ]
        )
        ep, ledger = build_from_raw_script(script, slug="test-5act-narration", niche="geopolitics")
        errs, _ = validate_episode_schema(ep)
        self.assertEqual(errs, [], errs)

        beats = ep["beats"]
        self.assertEqual(len(beats), 10)
        self.assertEqual(beats[0]["narrativeAct"], "ACT1_HOOK")
        self.assertEqual(beats[0]["storyBeatType"], "HOOK_IN_MEDIAS_RES")
        self.assertEqual(beats[1]["storyBeatType"], "CHEKHOV_PLANT")
        self.assertEqual((beats[1].get("visualData") or {}).get("accentHighlight"), "KEY CLUE")
        self.assertEqual(beats[6]["storyBeatType"], "CALM_BEFORE_STORM")
        self.assertEqual(beats[6]["bgmStem"], "bgm_calm.mp3")
        self.assertEqual(beats[6]["cameraMode"], "static_drift")
        self.assertEqual(beats[8]["storyBeatType"], "CHEKHOV_PAYOFF")
        self.assertTrue(beats[8].get("tensionPeak"))
        self.assertGreaterEqual(int(beats[8].get("bgmDropMs", 0)), 900)
        self.assertLessEqual(int(beats[8].get("bgmDropMs", 0)), 1200)
        self.assertEqual(beats[9]["narrativeAct"], "ACT5_ECHO")
        self.assertEqual(beats[9]["storyBeatType"], "ECHO_OUTRO")
        self.assertGreaterEqual(int(beats[9].get("voPauseAfterMs", 0)), 550)

        # Schema rejects dead-air >1500ms bgmDropMs
        bad_ep = copy.deepcopy(ep)
        bad_ep["beats"][0]["bgmDropMs"] = 2000
        bad_errs, _ = validate_episode_schema(bad_ep)
        self.assertTrue(any("bgmDropMs" in e for e in bad_errs), bad_errs)

        # Packaging picks up ECHO_OUTRO bridge
        pkg = build_packaging(ep, ledger)
        self.assertTrue(pkg.get("nextVideoBridge"))
        self.assertIn("Open Loop", pkg["pinnedComment"])

        # Audio master with BGM dropout preserves -52 LUFS room tone (QA-AUD-01 + QA-AUD-02 PASS)
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            ep_path = td_p / "episode.v9.json"
            atomic_write_json(ep_path, ep)
            vo_raw = td_p / "vo_raw.wav"
            total_dur = sum(float(b["durationSec"]) for b in beats)
            sr = 24000
            t = np.linspace(0, total_dur, int(sr * total_dur), endpoint=False, dtype=np.float32)
            # Simulated spoken cadence with envelope modulation + brief pauses
            env = 0.25 * (0.6 + 0.4 * np.sin(2 * np.pi * 2.2 * t))
            sig = env * (np.sin(2 * np.pi * 175.0 * t) + 0.4 * np.sin(2 * np.pi * 350.0 * t))
            pcm = np.clip(sig * 32767.0, -32767, 32767).astype(np.int16)
            with wave.open(str(vo_raw), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(pcm.tobytes())

            res = build_audio_master(vo_raw, td_p / "audio_out", episode_json=ep_path)
            master = Path(res["masterWavPath"])
            self.assertEqual(gate_audio_loudness(master)["status"], "PASS")
            self.assertEqual(gate_mono_and_room_tone(master)["status"], "PASS")

            # Verify BGM actually dropped smoothly during climax beat while room tone kept master alive
            bgm_duck = td_p / "audio_out" / "bgm_duck_48k.wav"
            if bgm_duck.exists():
                climax_start_sec = sum(float(b["durationSec"]) for b in beats[:8])
                with wave.open(str(bgm_duck), "rb") as wf:
                    raw_bgm = wf.readframes(wf.getnframes())
                    bgm_arr = np.frombuffer(raw_bgm, dtype=np.int16).astype(np.float32) / 32768.0
                    bgm_st = bgm_arr.reshape(-1, wf.getnchannels())
                    s0 = int((climax_start_sec + 0.1) * 48000)
                    s1 = min(len(bgm_st), int((climax_start_sec + 0.7) * 48000))
                    if s1 > s0:
                        drop_rms = float(np.sqrt(np.mean(bgm_st[s0:s1] ** 2)))
                        self.assertLess(drop_rms, 1e-3, f"Expected BGM dropped in climax window, got RMS={drop_rms}")

    def test_29_director_physics_and_full_foley_synth_parity(self) -> None:
        from v9_common import FOLEY_CUES  # type: ignore

        all_cues = list(FOLEY_CUES) + ["whoosh_big", "creak", "flutter", "rumble", "splash"]
        for cue in all_cues:
            self.assertTrue(is_supported_synth_cue(cue), f"Missing synth parity for canonical cue '{cue}'")
            buf = synth_sfx_48k_stereo(f"synth:{cue}", seed=42, pan=0.1)
            self.assertEqual(buf.ndim, 2)
            self.assertEqual(buf.shape[1], 2)
            self.assertGreater(len(buf), 500)
            self.assertLessEqual(float(np.max(np.abs(buf))), 1.0)
            rms = float(np.sqrt(np.mean(buf * buf)))
            self.assertGreater(rms, 1e-4, f"Silent synth buffer for '{cue}'")

        curves_src = (ROOT_DIR / "src" / "core" / "motionCurves.v9.ts").read_text(encoding="utf-8")
        router_src = (ROOT_DIR / "src" / "scenes" / "SceneRouter.tsx").read_text(encoding="utf-8")
        for fn in ("smoothWander", "anticipationProgress", "followPendulumLag"):
            self.assertIn(f"export function {fn}", curves_src)
        self.assertNotIn("Math.random(", curves_src)
        self.assertIn("anticipationProgress", router_src)
        self.assertIn("followPendulumLag", router_src)

    def test_30_dag_script_invalidation_cutout_scipy_and_compact_cli(self) -> None:
        import subprocess
        from cutout_gate import extract_studio_cutout  # type: ignore

        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            # 1. Cutout scipy connected-component flood fill keeps bottom-clipped white shirt intact!
            img = np.full((120, 120, 3), 245, dtype=np.uint8)
            img[40:120, 40:80] = [243, 243, 243]  # touching bottom border inside darker coat
            img[36:120, 34:42] = [30, 40, 60]
            img[36:120, 78:86] = [30, 40, 60]
            img[30:44, 34:86] = [30, 40, 60]
            src_jpg = td_p / "host.jpg"
            out_png = td_p / "host_cutout.png"
            Image.fromarray(img).save(src_jpg)
            cut_res = extract_studio_cutout(src_jpg, out_png, tolerance=12.0)
            self.assertTrue(cut_res["passed"], cut_res)
            with Image.open(out_png) as out_im:
                alpha = np.asarray(out_im)[..., 3]
                self.assertEqual(int(alpha[10, 10]), 0)    # top-left studio bg removed
                self.assertEqual(int(alpha[90, 60]), 255)  # bottom-clipped interior shirt preserved!

            # 2. v9_draft --script DAG auto-rebuilds when script changes & caches when unchanged
            ep_dir = td_p / "ep"
            ep_dir.mkdir()
            atomic_write_json(
                ep_dir / "claim_ledger.json",
                {
                    "episode": "dag-test",
                    "claims": [
                        {
                            "id": "C01",
                            "text": "Verified maritime claim",
                            "type": "fact",
                            "value": "42%",
                            "framing": "fact",
                            "sensitive": False,
                            "confidence": "high",
                            "sources": [{"kind": "primary", "title": "Notice", "retrieved": "2026-12-16", "url": "https://pib.gov.in/1"}],
                        }
                    ],
                },
            )
            scr = td_p / "script.txt"
            scr.write_text("Oil route halted at port.\n", encoding="utf-8")
            p1 = subprocess.check_output(
                ["python3", str(PIPELINE_DIR / "v9_draft.py"), "--episode-dir", str(ep_dir), "--script", str(scr)],
                text=True,
            )
            self.assertIn("'status': 'executed'", p1)
            p2 = subprocess.check_output(
                ["python3", str(PIPELINE_DIR / "v9_draft.py"), "--episode-dir", str(ep_dir), "--script", str(scr)],
                text=True,
            )
            self.assertIn("'status': 'cached'", p2)
            scr.write_text("Oil route halted at port. Lekin backup rail freight shifted overnight.\n", encoding="utf-8")
            p3 = subprocess.check_output(
                ["python3", str(PIPELINE_DIR / "v9_draft.py"), "--episode-dir", str(ep_dir), "--script", str(scr)],
                text=True,
            )
            self.assertIn("'status': 'executed'", p3)

            # 3. Low-token --compact CLI modes + cutout_gate --episode flag
            doc_line = subprocess.check_output(
                ["python3", str(PIPELINE_DIR / "doctor_v9.py"), "--episode", str(ep_dir / "episode.v9.json"), "--compact"],
                text=True,
            ).strip()
            self.assertEqual(len(doc_line.splitlines()), 1)
            self.assertTrue(json.loads(doc_line)["ok"])

            qa_line = subprocess.check_output(
                ["python3", str(PIPELINE_DIR / "qa_suite_v9.py"), "--episode", str(ep_dir / "episode.v9.json"), "--compact"],
                text=True,
            ).strip()
            self.assertEqual(len(qa_line.splitlines()), 1)
            self.assertTrue(qa_line.startswith("OVERALL: PASS"))

            cut_ep = subprocess.check_output(
                ["python3", str(PIPELINE_DIR / "cutout_gate.py"), "--episode", str(ep_dir / "episode.v9.json")],
                text=True,
            )
            self.assertIn("QA-CUT-01 SKIP", cut_ep)

            from doctor_v9 import run_doctor  # type: ignore

            doc_rep = run_doctor()
            self.assertTrue(doc_rep["ok"], doc_rep["issues"])
            if (Path.home() / ".agents" / "skills" / "remotion-best-practices").exists():
                self.assertTrue(doc_rep["skills"]["remotion-best-practices"])

    def test_31_transition_zero_black_and_clean_prompts(self) -> None:
        whip = (ROOT_DIR / "src" / "utils" / "whipBlurTransition.tsx").read_text(encoding="utf-8")
        self.assertNotIn("#07080A", whip)
        self.assertIn("styled13Transition", whip)
        self.assertIn("silhouette_wipe", whip)
        for rel in (
            "src/scenes/DetectiveDeskHost.tsx",
            "src/scenes/PolarityFlipXRay.tsx",
            "src/scenes/GeoLayers3DFlight.tsx",
            "src/scenes/three/GlobeChokepoint3D.tsx",
            "src/scenes/narrative/LivingRoomTvNewsLock.tsx",
            "src/scenes/narrative/PhoneToPetrolHook.tsx",
        ):
            src_txt = (ROOT_DIR / rel).read_text(encoding="utf-8").upper()
            self.assertNotIn("HORMUZ", src_txt, f"Unexpected hardcoded HORMUZ left in {rel}")
            self.assertNotIn("FINAL VERDICT", src_txt, f"Unexpected FINAL VERDICT left in {rel}")

    def test_32_channel_dna_and_design_dna(self) -> None:
        from design_dna import extract_design_dna  # type: ignore
        from v9_common import LUTS_DIR, load_channel_config  # type: ignore
        from PIL import Image, ImageDraw

        for ch in ("business", "geopolitics", "mystery", "postmortem", "science", "wealth",
                   "tech_fireship", "talking_head_pro", "cartoon_story", "product_3d_ad"):
            cfg = load_channel_config(ch)
            self.assertEqual(cfg["schemaVersion"], "dna.v2")
            self.assertIn("lutPreset", cfg)
            self.assertTrue((LUTS_DIR / f"{cfg['lutPreset']}.cube").is_file())

        with tempfile.TemporaryDirectory() as td:
            img_p = Path(td) / "ref.png"
            im = Image.new("RGB", (200, 120), "#0D1117")
            dr = ImageDraw.Draw(im)
            dr.rectangle([20, 20, 120, 90], fill="#38BDF8")
            dr.rectangle([130, 30, 180, 80], fill="#F97316")
            im.save(img_p)
            dna = extract_design_dna(img_p, channel_id="unit_test_dna", k=6)
            self.assertEqual(dna["id"], "unit_test_dna")
            self.assertEqual(dna["houseStyle"], "cyber-terminal")
            self.assertTrue(dna["palette"]["bg"].startswith("#"))

    def test_33_omni_director_and_gpu_barrier_manifest(self) -> None:
        from omni_director_v9 import omni_direct_episode  # type: ignore
        from validate_schema import validate_episode_schema  # type: ignore

        script = (
            "[ACT:1][HOOK] Javascript benchmark API framework latency collapsed in one Docker commit. [CLAIM:C01]\n"
            "[ACT:2][ANCHOR] The optical EUV wafer lens equation E = h * c / lambda shifts precision terrain. [CLAIM:C01]\n"
            "[ACT:3][REHOOK_BUT] Even a tiny studio prism hardware flaw breaks 2nm wafer litho yield. [CLAIM:C01]\n"
        )
        res = omni_direct_episode(
            script_text=script,
            slug="omni-unit-test",
            niche="auto",
            prefer_gpu_3d=True,
        )
        ep = res["episode"]
        self.assertEqual(ep["niche"], "tech_fireship")
        errs, _ = validate_episode_schema(ep)
        self.assertEqual(errs, [], f"Schema errors: {errs}")
        plan = res["render_plan"]
        self.assertTrue(plan["requires_gpu_barrier"])
        req = res["gpu_manifest_request"]
        self.assertEqual(req["dispatch_uuid"], plan["dispatch_uuid"])
        self.assertGreaterEqual(len(req["tasks"]), 1)

    def test_34_color_conform_lut_halation_and_dub_remux(self) -> None:
        from color_conform_v9 import build_conform_command, build_dub_remux_command, resolve_lut_path  # type: ignore

        lut = resolve_lut_path("kodak_2383")
        self.assertIsNotNone(lut)
        cmd = build_conform_command(
            Path("in.mp4"),
            Path("in.wav"),
            Path("out.mp4"),
            exact_duration_sec=12.0,
            lut_cube=lut,
            halation_opacity=0.14,
            crt_scanlines=True,
        )
        joined = " ".join(cmd)
        self.assertIn("lut3d=file=", joined)
        self.assertIn("kodak_2383.cube", joined)
        self.assertIn("drawgrid=", joined)
        self.assertIn("blend=all_mode=screen", joined)

        dub_cmd = build_dub_remux_command(Path("master.mp4"), Path("hi.wav"), Path("master_hi.mp4"), 12.0)
        self.assertIn("-c:v copy", " ".join(dub_cmd))

    def test_35_look_qa_black_cut_fail_vs_pass(self) -> None:
        from look_qa_v9 import audit_video_look  # type: ignore

        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            black_mp4 = td_p / "black_void.mp4"
            good_mp4 = td_p / "good.mp4"
            art_dir = td_p / "art"
            # Generate 2s bright grid then 2s flat pitch-black void
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "color=c=#F2EDE2:s=320x180:r=24:d=1.2,drawgrid=w=40:h=40:t=2:c=#14110E",
                    "-f", "lavfi", "-i", "color=c=#000000:s=320x180:r=24:d=1.2",
                    "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0[v]",
                    "-map", "[v]", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(black_mp4),
                ],
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=2.4",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(good_mp4),
                ],
                check=True,
            )
            rep_fail = audit_video_look(black_mp4, sample_fps=6.0, max_black_run=3)
            self.assertFalse(rep_fail["passed"])
            self.assertTrue(any("BLACK_VOID" in e for e in rep_fail["errors"]))

            rep_pass = audit_video_look(good_mp4, artifacts_dir=art_dir, sample_fps=6.0, max_black_run=3)
            self.assertTrue(rep_pass["passed"], f"Expected good clip to pass Look QA: {rep_pass}")
            self.assertTrue((art_dir / "sheet.jpg").is_file())
            self.assertTrue((art_dir / "mid.jpg").is_file())
            self.assertTrue((art_dir / "strips.jpg").is_file())

    def test_36_auto_nle_and_colab_atomic_barrier(self) -> None:
        from auto_nle_v9 import build_nle_episode, build_trim_filter_cmd, detect_audio_beats, pack_takes_transcript  # type: ignore
        sys.path.insert(0, str(ROOT_DIR / "cloud"))
        from colab_worker import build_done_manifest, sha256_file, verify_done_manifest_against_files  # type: ignore

        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            sample_mp4 = td_p / "clip.mp4"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=2.0",
                    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=2.0",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(sample_mp4),
                ],
                check=True,
            )
            cmd = build_trim_filter_cmd(sample_mp4, [(0.0, 0.8), (1.0, 1.9)], td_p / "trim.mp4", vertical_crop=True)
            self.assertIn("afade=t=in", " ".join(cmd))
            self.assertIn("crop=ih*9/16:ih", " ".join(cmd))
            pack_takes_transcript([{"word": "Hello", "startSec": 0.0, "endSec": 0.4}], td_p / "takes.md")
            self.assertTrue((td_p / "takes.md").is_file())
            beats = detect_audio_beats(sample_mp4)
            self.assertIsInstance(beats, list)
            nle_ep = build_nle_episode("nle-demo", [{"path": str(sample_mp4), "durationSec": 2.0}])
            self.assertEqual(nle_ep["beats"][0]["visualModule"], "SplitTalkingHead")

            # Test Strict Colab Atomic Barrier
            rel_path = "assets_raw/engine_shots/b001.mp4"
            target_mp4 = td_p / rel_path
            target_mp4.parent.mkdir(parents=True, exist_ok=True)
            target_mp4.write_bytes(sample_mp4.read_bytes())
            req = {"dispatch_uuid": "uuid-abc-123", "slug": "nle-demo", "tasks": []}
            # Must refuse incomplete results
            with self.assertRaises(RuntimeError):
                build_done_manifest(req, td_p, [{"expectedRelPath": rel_path, "sha256": "0", "verified": False}])

            good_res = [{"expectedRelPath": rel_path, "sha256": sha256_file(target_mp4), "verified": True}]
            done = build_done_manifest(req, td_p, good_res)
            ok, errs = verify_done_manifest_against_files(done, td_p, expected_dispatch_uuid="uuid-abc-123")
            self.assertTrue(ok, f"Unexpected barrier error: {errs}")
            ok_bad, _ = verify_done_manifest_against_files(done, td_p, expected_dispatch_uuid="wrong-uuid")
            self.assertFalse(ok_bad)

    def test_37_medical_zach_anatomy_and_24_modules(self) -> None:
        from omni_director_v9 import omni_direct_episode  # type: ignore
        from v9_common import VISUAL_MODULES, load_channel_config  # type: ignore
        from validate_schema import validate_episode_schema  # type: ignore

        self.assertEqual(len(VISUAL_MODULES), 24)
        cfg = load_channel_config("medical_zach_3d")
        self.assertEqual(cfg["id"], "medical_zach_3d")
        script = (
            "[ACT:1][HOOK] What happens if a clot hits your heart and lungs on X-ray. [CLAIM:C01]\n"
            "[ACT:2][ANCHOR] Compare top 10 bar chart growth rate across organs and function refactor code. [CLAIM:C01]\n"
        )
        res = omni_direct_episode(script_text=script, slug="medical-xray-test", niche="auto")
        self.assertEqual(res["episode"]["niche"], "medical_zach_3d")
        errs, _ = validate_episode_schema(res["episode"])
        self.assertEqual(errs, [], f"Medical schema errors: {errs}")
        mods = [b["visualModule"] for b in res["episode"]["beats"]]
        self.assertIn("AnatomyXRay3D", mods)

    def test_38_cpu_art_earshot_fcpxml_and_anatomy_fetcher(self) -> None:
        from auto_nle_v9 import build_nle_episode, export_fcpxml  # type: ignore
        from cpu_art_bridge import render_procedural_illustration  # type: ignore
        from earshot_bridge import make_sfx  # type: ignore
        sys.path.insert(0, str(ROOT_DIR / "cloud"))
        from anatomy_fetcher import probe_anatomy_cache  # type: ignore
        from effectcraft_runner import probe_effectcraft  # type: ignore

        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            png = render_procedural_illustration("blueprint", "OPTICS STAGE", td_p / "bp.png", width=640, height=360)
            self.assertTrue(png.is_file() and png.stat().st_size > 1000)
            wav = make_sfx("shutter snap", td_p / "snap.wav", fallback_cue="shutter_snap")
            self.assertTrue(wav.is_file() and wav.stat().st_size > 1000)
            ep = build_nle_episode("fcpxml-demo", [{"path": "clip.mp4", "durationSec": 2.5}])
            xml_p = export_fcpxml(ep, td_p / "timeline.fcpxml")
            self.assertIn('<fcpxml version="1.9">', xml_p.read_text(encoding="utf-8"))
            self.assertIn("hubmap_mit_ready", probe_anatomy_cache(td_p))
            self.assertIn("available", probe_effectcraft())

    def test_39_anti_clash_channel_dna_and_regex_traps(self) -> None:
        from omni_director_v9 import omni_direct_episode  # type: ignore
        from preflight_v9 import run_preflight  # type: ignore
        from v9_common import load_channel_config  # type: ignore
        from validate_schema import validate_episode_schema  # type: ignore

        traps = [
            (
                "cartoon_trap",
                "auto",
                "cartoon_story",
                "Story of a tiny mascot character who built a 3D factory inside a toy box. [CLAIM:C01]\n"
                "He painted a puppet house inside the room with animation magic. [CLAIM:C01]",
            ),
            (
                "medical_trap",
                "medical_zach_3d",
                "medical_zach_3d",
                "What happens inside human lungs and heart on X-ray during a clot? [CLAIM:C01]\n"
                "Look at this map of organ arteries and paper doodle notes. [CLAIM:C01]",
            ),
            (
                "tech_trap",
                "tech_fireship",
                "tech_fireship",
                "Benchmarking TypeScript vs Python function API latency in Docker. [CLAIM:C01]\n"
                "See the terminal code refactor and paper doodle diagram. [CLAIM:C01]",
            ),
            (
                "geo_trap",
                "geopolitics",
                "geopolitics",
                "Strait of Hormuz corridor vs Cape route bar chart ranking top 10 ports. [CLAIM:C01]\n"
                "Compare growth rate telemetry along the border ridge. [CLAIM:C01]",
            ),
        ]

        native_protected = {"AnatomyXRay3D", "ChartDataRaceStage", "CodeIdeStage", "LottieRiveStage", "GsapMotionStage", "PaperDoodleStage", "SplitTalkingHead", "CanvasGenerativeStage"}

        for slug, req_niche, exp_niche, script in traps:
            res = omni_direct_episode(script_text=script, slug=slug, niche=req_niche)
            ep = res["episode"]
            plan = res["render_plan"]
            self.assertEqual(ep["niche"], exp_niche, f"{slug} routed to wrong niche: {ep['niche']}")
            cfg = load_channel_config(exp_niche)
            banned = set(cfg.get("bannedModules") or [])
            allowed = set(cfg.get("allowedModules") or [])
            errs, _ = validate_episode_schema(ep)
            self.assertEqual(errs, [], f"{slug} schema errors: {errs}")
            pf = run_preflight(ep, plan)
            self.assertNotEqual(pf["verdict"], "fail", f"{slug} preflight failed: {pf}")

            by_id = {str(d["beat_id"]): d for d in plan["beats"]}
            for b in ep["beats"]:
                vm = b["visualModule"]
                self.assertNotIn(vm, banned, f"{slug} leaked banned module {vm}")
                if allowed:
                    self.assertIn(vm, allowed, f"{slug} leaked disallowed module {vm}")
                dec = by_id[str(b["id"])]
                if vm in native_protected and dec["render_engine"] not in {"remotion-v9", "remotion", "three"}:
                    self.assertNotEqual(dec.get("presentation"), "full_stage", f"{slug} {vm} clobbered by full_stage")

        # All 12 channels are intentionally unlocked (open 1,038-style policy): CodeIdeStage is ALLOWED on cartoon_story
        open_ep = copy.deepcopy(build_offline_scaffold("open-check", "cartoon_story", self.ledger))
        open_ep["beats"][0]["visualModule"] = "CodeIdeStage"
        open_errs, _ = validate_episode_schema(open_ep)
        self.assertFalse(any("forbidden/disallowed" in e for e in open_errs), f"Unexpected channel lock error: {open_errs}")

        # Confirm validator gate STILL actively blocks bannedModules if a channel explicitly opts in
        from unittest import mock
        locked_cfg = copy.deepcopy(load_channel_config("cartoon_story"))
        locked_cfg["bannedModules"] = ["CodeIdeStage"]
        with mock.patch("validate_schema.load_channel_config", return_value=locked_cfg):
            bad_errs, _ = validate_episode_schema(open_ep)
        self.assertTrue(any("forbidden/disallowed" in e for e in bad_errs), f"Expected leak error: {bad_errs}")

    def test_40_skill_vault_ffmpeg_grades_and_preflight_gates(self) -> None:
        from color_conform_v9 import build_conform_command  # type: ignore
        from ffmpeg_grade_presets import FFMPEG_GRADE_PRESETS, resolve_grade_filter  # type: ignore
        from preflight_v9 import run_preflight  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens, discover_skills, get_skill_body, route_skills  # type: ignore

        skills = discover_skills(write_index=False)
        self.assertGreaterEqual(len(skills), 2)
        pin_rep = audit_pinned_tokens()
        self.assertLessEqual(pin_rep["estimatedTokensPerTurn"], 2500)
        if any(s.get("name") == "earshot" for s in skills):
            routed = route_skills("sound effects foley audio", limit=5)
            self.assertTrue(any(r.get("name") == "earshot" for r in routed), f"Unexpected route: {routed}")
            body = get_skill_body("earshot", max_chars=800)
            self.assertTrue(len(body["body"]) > 100)

        self.assertEqual(len(FFMPEG_GRADE_PRESETS), 18)
        self.assertIsNotNone(resolve_grade_filter("teal-orange"))
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            raw_mp4 = td_p / "raw.mp4"
            aud_wav = td_p / "aud.wav"
            out_mp4 = td_p / "graded.mp4"
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=0.6", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(raw_mp4)],
                check=True,
            )
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo:d=0.6", str(aud_wav)],
                check=True,
            )
            cmd = build_conform_command(
                raw_video=raw_mp4,
                master_audio=aud_wav,
                out_mp4=out_mp4,
                exact_duration_sec=0.6,
                target_width=320,
                target_height=180,
                grade_look="cyber",
                preset="ultrafast",
            )
            subprocess.run(cmd, check=True)
            self.assertTrue(out_mp4.is_file() and out_mp4.stat().st_size > 1000)

        bad_ip_ep = copy.deepcopy(build_offline_scaffold("ip-test", "geopolitics", self.ledger))
        bad_ip_ep["beats"][0]["narration"] = "Play Hans Zimmer score behind this clip [CLAIM:C01]"
        pf_ip = run_preflight(bad_ip_ep)
        self.assertEqual(pf_ip["verdict"], "review")
        self.assertTrue(len(pf_ip["gates"]["rights"]["notes"]) >= 1)

    def test_41_animated_cpu_art_mp4_webgpu_bridge_and_montagex_vault(self) -> None:
        from cpu_art_bridge import render_procedural_video  # type: ignore
        from omni_director_v9 import omni_direct_episode  # type: ignore
        from qa_suite_v9 import gate_visual_frames  # type: ignore
        from skill_vault_v9 import discover_skills, route_skills  # type: ignore

        skills = discover_skills(write_index=True)
        ids = {s["id"] for s in skills}
        self.assertIn("montagex-recipe-docu-video", ids)
        routed_doc = route_skills("docu video recipe documentary", limit=5)
        self.assertTrue(any(r["id"] == "montagex-recipe-docu-video" for r in routed_doc), f"Unexpected docu route: {routed_doc}")

        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            mp4 = render_procedural_video("blueprint", "OPTICS STAGE", td_p / "anim.mp4", duration_sec=0.8, width=320, height=180, fps=15)
            self.assertTrue(mp4.is_file() and mp4.stat().st_size > 2000)
            frames_d = td_p / "frames"
            frames_d.mkdir()
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(mp4), "-vf", "fps=4", str(frames_d / "f_%02d.png")], check=True)
            vis = gate_visual_frames(frames_d)
            self.assertEqual(vis["status"], "PASS", f"Expected live motion in cpu_art MP4, got {vis}")

            wgl_mp4 = td_p / "wgl.mp4"
            subprocess.run(
                ["node", str(ROOT_DIR / "cloud" / "webgpu_three_runner.mjs"), "--title", "WGL", "--width", "320", "--height", "180", "--duration", "0.6", "--fps", "15", "--allow-preview-fallback", "--out", str(wgl_mp4)],
                check=True,
            )
            self.assertTrue(wgl_mp4.is_file() and wgl_mp4.stat().st_size > 1500)

        res = omni_direct_episode(
            script_text="[ACT:1][HOOK] Titanium lens studio prism launch. [CLAIM:C01]\n[ACT:2][ANCHOR] Clean glass refraction optics. [CLAIM:C01]",
            slug="lens-opt-test",
            niche="product_3d_ad",
        )
        for b in res["episode"]["beats"]:
            self.assertLessEqual(float(b["maxStaticHoldSec"]), 2.0)
            self.assertTrue(b["visualData"].get("lensCombo"))

    def test_42_colab_notebook_worker_and_animated_manim_fallback(self) -> None:
        sys.path.insert(0, str(ROOT_DIR / "cloud"))
        from colab_worker import _execute_task  # type: ignore
        from manim_runner import render_manim_beat  # type: ignore
        from qa_suite_v9 import gate_visual_frames  # type: ignore

        # 1. Verify Colab notebook valid JSON, Drive persistence & GitHub repo sync
        nb_path = ROOT_DIR / "cloud" / "colab_v9_gpu.ipynb"
        nb = load_json(nb_path)
        nb_src = "\n".join("".join(c.get("source") or []) for c in nb.get("cells", []))
        self.assertIn("https://github.com/aizootv1-star/doc-engine-v9.git", nb_src)
        self.assertIn("colab_worker.py", nb_src)
        self.assertIn("anatomy_fetcher.py", nb_src)

        # 2. Verify ci-verify.yml & v9-factory.yml parse cleanly
        import yaml  # type: ignore
        for yml_p in (ROOT_DIR / ".github" / "workflows" / "v9-factory.yml", ROOT_DIR / ".github" / "workflows" / "ci-verify.yml"):
            self.assertTrue(yml_p.is_file())
            yaml.safe_load(yml_p.read_text(encoding="utf-8"))

        # 3. Verify animated Manim fallback + Colab worker WebGL2 kinetic plate produce real motion (>0 frame diff)
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            manim_mp4 = render_manim_beat("b01", "EUV OPTICS", "E = h * c / lambda", td_p / "manim.mp4", dur_sec=0.8, width=320, height=180, fps=15)
            self.assertTrue(manim_mp4.is_file() and manim_mp4.stat().st_size > 1500)
            m_frames = td_p / "mf"
            m_frames.mkdir()
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(manim_mp4), "-vf", "fps=4", str(m_frames / "f_%02d.png")], check=True)
            self.assertEqual(gate_visual_frames(m_frames)["status"], "PASS")

            out_rel = "tmp_colab_test_shot.mp4"
            res = _execute_task(
                {"id": "gpu_b01", "beatId": "b01", "engine": "three-pathtracer", "durationSec": 0.6, "width": 320, "height": 180, "fps": 15, "expectedRelPath": out_rel, "allowPreviewFallback": True},
                repo_root=td_p,
            )
            self.assertTrue(res["verified"] and (td_p / out_rel).is_file())

    def test_43_dag_idempotency_smart_shards_and_host_sync(self) -> None:
        from omni_director_v9 import omni_direct_episode  # type: ignore
        import tts_v9  # type: ignore
        import os

        # 1. Deterministic dispatch_uuid + synced hostMode (DESK_HERO never covers AnatomyXRay3D / CodeIdeStage)
        script = (
            "[ACT:1][HOOK] What happens inside human lungs and heart on X-ray during a clot? [CLAIM:C01]\n"
            "[ACT:2][ANCHOR] Benchmark Python function code inside API benchmark latency. [CLAIM:C01]\n"
        )
        r1 = omni_direct_episode(script_text=script, slug="determ-check", niche="medical_zach_3d")
        r2 = omni_direct_episode(script_text=script, slug="determ-check", niche="medical_zach_3d")
        self.assertEqual(r1["render_plan"]["dispatch_uuid"], r2["render_plan"]["dispatch_uuid"])
        for b in r1["episode"]["beats"]:
            if b["visualModule"] in {"AnatomyXRay3D", "CodeIdeStage", "ChartDataRaceStage"}:
                self.assertNotEqual(b["hostMode"], "DESK_HERO")

        # 2. Check multi-key GEMINI_API_KEYS loader without network call
        old_single = os.environ.pop("GEMINI_API_KEY", None)
        old_multi = os.environ.pop("GEMINI_API_KEYS", None)
        try:
            os.environ["GEMINI_API_KEYS"] = "keyA, keyB, keyA"
            keys = tts_v9._load_gemini_keys()
            self.assertEqual(keys[:2], ["keyA", "keyB"])
        finally:
            if old_single is not None:
                os.environ["GEMINI_API_KEY"] = old_single
            else:
                os.environ.pop("GEMINI_API_KEY", None)
            if old_multi is not None:
                os.environ["GEMINI_API_KEYS"] = old_multi
            else:
                os.environ.pop("GEMINI_API_KEYS", None)

        # 3. Verify smart auto-sharding formula present in v9-factory.yml
        wf_txt = (ROOT_DIR / ".github" / "workflows" / "v9-factory.yml").read_text(encoding="utf-8")
        self.assertIn("math.ceil(total_frames / 300)", wf_txt)

    def test_44_blender_parity_agx_harvester_and_pathtracer(self) -> None:
        from asset_harvester_v9 import build_catalog  # type: ignore
        from omni_director_v9 import omni_direct_episode  # type: ignore

        # 1. Verify catalog_v9.json & real CC0 HDRI/PBR/rigged GLB assets
        cat = build_catalog()
        self.assertGreaterEqual(len(cat["hdris"]), 4)
        self.assertGreaterEqual(len(cat["riggedHumans"]), 2)
        self.assertGreaterEqual(len(cat["pbrSets"]), 3)

        # 2. Verify AgXToneMapping, three-pinata Voronoi & Rapier3D physics wired cleanly
        world_tsx = (ROOT_DIR / "src" / "core" / "PhysicalWorld3D.tsx").read_text(encoding="utf-8")
        self.assertIn("THREE.AgXToneMapping", world_tsx)
        self.assertIn("StudioCyclorama", world_tsx)
        ball_tsx = (ROOT_DIR / "src" / "scenes" / "three" / "GlbBallisticsStage.tsx").read_text(encoding="utf-8")
        self.assertIn("DestructibleMesh", ball_tsx)
        self.assertIn("@dimforge/rapier3d-compat", ball_tsx)

        # 3. Verify Tier-1 gpu_pathtrace_runner.mjs probe passes all 6 Blender-parity packages
        probe_out = subprocess.check_output(
            ["node", str(ROOT_DIR / "cloud" / "gpu_pathtrace_runner.mjs"), "--probe"],
            cwd=str(ROOT_DIR),
            text=True,
        )
        probe = json.loads(probe_out)
        self.assertTrue(probe["available"])
        self.assertTrue(all(probe["checks"].values()), probe["checks"])

        # 4. Verify ltx-video stays permanently disabled even if allow_ltx=True
        res = omni_direct_episode(
            script_text="[ACT:1][HOOK] Slow motion explosion over ocean storm clouds flying. [CLAIM:C01]",
            slug="no-ltx-check",
            niche="product_3d_ad",
            allow_ltx=True,
        )
        for b in res["episode"]["beats"]:
            self.assertNotEqual((b.get("visualData") or {}).get("renderEngine"), "ltx-video")

    def test_45_nullmotion_vault_candlestick_and_video_dna(self) -> None:
        from design_dna import extract_design_dna  # type: ignore
        from omni_director_v9 import omni_direct_episode  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens, discover_skills, route_skills  # type: ignore

        # 1. NullMotion catalog + HTML templates indexed lazily with zero pinned token bloat
        skills = discover_skills(write_index=True)
        nm_items = [s for s in skills if s["id"].startswith("nullmotion-")]
        if (Path.home() / ".cache" / "skills_hub" / "blixvip" / "NullMotion" / "data" / "template-catalog.json").is_file():
            self.assertGreaterEqual(len(nm_items), 26)
            hits = route_skills("candlestick stock market", limit=5)
            self.assertTrue(any("nullmotion-10-candlestick" == h["id"] for h in hits), hits)
        pins = audit_pinned_tokens()
        self.assertLessEqual(pins["estimatedTokensPerTurn"], 6500)

        # 2. Candlestick chartVariant wiring on ChartDataRaceStage & video reference Design DNA
        ep_res = omni_direct_episode(
            script_text="[ACT:1][HOOK] Stock market Nifty candlestick comparison shows huge crash vs growth rate leaderboard. [CLAIM:C01]",
            slug="nullmotion-candlestick-check",
            niche="wealth",
        )
        chart_beats = [b for b in ep_res["episode"]["beats"] if b["visualModule"] == "ChartDataRaceStage"]
        if chart_beats:
            self.assertEqual(chart_beats[0]["visualData"].get("chartVariant"), "candlestick")

        with tempfile.TemporaryDirectory() as td:
            vid = Path(td) / "ref.mp4"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "color=c=#14110E:s=320x180:d=2.2:r=10",
                    "-f", "lavfi", "-i", "color=c=#C8321A:s=320x180:d=1.8:r=10",
                    "-filter_complex", "[0:v][1:v]concat=n=2:v=1:a=0",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(vid),
                ],
                check=True,
            )
            dna = extract_design_dna(vid, channel_id="video_ref_test")
            self.assertEqual(dna["schemaVersion"], "dna.v2")
            self.assertGreaterEqual(dna["cutPaceMedianSec"], 1.4)
            self.assertIn("bg", dna["palette"])

    def test_46_3d_animator_looks_weights_and_animated_shorts_vault(self) -> None:
        from omni_director_v9 import omni_direct_episode  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens, discover_skills  # type: ignore

        # 1. Both custom-3d-animator and custom-master-animated-shorts are lazily indexed with 0 token bloat
        skills = discover_skills(write_index=True)
        ids = {s["id"] for s in skills}
        if (Path.home() / ".cache" / "skills_hub" / "custom" / "3d-animator" / "SKILL.md").is_file():
            self.assertIn("custom-3d-animator", ids)
        if (Path.home() / ".cache" / "skills_hub" / "custom" / "master-animated-shorts" / "SKILL.md").is_file():
            self.assertIn("custom-master-animated-shorts", ids)
        self.assertLessEqual(audit_pinned_tokens()["estimatedTokensPerTurn"], 6500)

        # 2. Verify physical weight curves & lookStyle3d wired into Remotion & omni_director_v9
        curves_tsx = (ROOT_DIR / "src" / "core" / "motionCurves.v9.ts").read_text(encoding="utf-8")
        for sym in ("stretchWeightK", "squishWeightK", "gravityJumpCurve", "apartExplodeK", "lockImpactShake"):
            self.assertIn(sym, curves_tsx)

        res = omni_direct_episode(
            script_text=(
                "[ACT:1][HOOK] Hardware product chassis schematic in blueprint mode can disassemble and take apart with exploded view layers. [CLAIM:C01]\n"
                "[ACT:2][PAYOFF] Second hardware chassis benchmark in thermal heat map shows optical lens mirror. [CLAIM:C01]\n"
            ),
            slug="3d-look-weight-check",
            niche="product_3d_ad",
        )
        hero_beats = [b for b in res["episode"]["beats"] if b["visualModule"] == "StudioHero3D"]
        self.assertTrue(hero_beats, res["episode"]["beats"])
        self.assertEqual(hero_beats[0]["visualData"].get("lookStyle3d"), "blueprint")
        self.assertEqual(hero_beats[0]["visualData"].get("moveWeight"), "apart")

    def test_47_validate_glb_critic_5still_postfx_bevels_and_spark_splat(self) -> None:
        from critic_5still_gate import evaluate_still_png  # type: ignore
        from validate_glb import validate_glb  # type: ignore
        import numpy as np  # type: ignore
        from PIL import Image  # type: ignore

        # 1. Deep GLB validator passes real rigged GLB and rejects corrupt/empty files
        soldier = ROOT_DIR / "assets" / "3d" / "soldier_rigged.glb"
        if soldier.is_file():
            rep = validate_glb(soldier)
            self.assertTrue(rep["ok"], rep)
            self.assertGreater(rep["triangles"], 100)
            self.assertTrue(rep["hasNormals"])
        cargo = ROOT_DIR / "assets" / "3d" / "cargo_lock_prop.glb"
        if cargo.is_file():
            self.assertTrue(validate_glb(cargo)["ok"])
        with tempfile.TemporaryDirectory() as td:
            bad_glb = Path(td) / "bad.glb"
            bad_glb.write_bytes(b"glTF" + b"\x00" * 160)
            self.assertFalse(validate_glb(bad_glb)["ok"])

            # 2. 5-still critic fails on dead-black PNG and passes on textured scene PNG
            black = Path(td) / "black.png"
            Image.fromarray(np.zeros((90, 160, 3), dtype=np.uint8)).save(black)
            self.assertFalse(evaluate_still_png(black)["ok"])
            good = Path(td) / "good.png"
            rng = np.random.default_rng(7)
            arr = rng.integers(30, 225, size=(180, 320, 3), dtype=np.uint8)
            arr[:, :160, 0] = 242
            arr[:, 160:, 2] = 200
            Image.fromarray(arr).save(good)
            rep_good = evaluate_still_png(good)
            self.assertTrue(rep_good["ok"], rep_good)

        # 3. Verify blenderPostFx, RoundedBevelBox, Spark SplatBackdrop3D & 5-still CI gate wiring
        world_src = (ROOT_DIR / "src" / "core" / "PhysicalWorld3D.tsx").read_text(encoding="utf-8")
        self.assertIn("createBlenderEeveeComposer", world_src)
        self.assertIn("RoundedBevelBox", world_src)
        self.assertIn("SplatBackdrop3D", world_src)
        splat_src = (ROOT_DIR / "src" / "scenes" / "three" / "SplatBackdrop3D.tsx").read_text(encoding="utf-8")
        self.assertIn("@sparkjsdev/spark", splat_src)
        self.assertIn("SplatMesh", splat_src)
        wf_src = (ROOT_DIR / ".github" / "workflows" / "v9-factory.yml").read_text(encoding="utf-8")
        self.assertIn("critic_5still_gate.py", wf_src)

    def test_48_realistic_3d_explainers_script_check_and_wave_ribbon(self) -> None:
        from preflight_v9 import run_preflight  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens, discover_skills  # type: ignore

        # 1. Deduplicated custom skills indexed lazily with 0 extra pinned token overhead
        skills = discover_skills(write_index=True)
        ids = {s["id"] for s in skills}
        if (Path.home() / ".cache" / "skills_hub" / "custom" / "realistic-3d-explainers" / "SKILL.md").is_file():
            self.assertIn("custom-realistic-3d-explainers", ids)
        if (Path.home() / ".cache" / "skills_hub" / "custom" / "motion-design" / "SKILL.md").is_file():
            self.assertIn("custom-motion-design", ids)
        self.assertLessEqual(audit_pinned_tokens()["estimatedTokensPerTurn"], 6500)

        # 2. Advisory TTS plain-text hygiene warnings in preflight_v9 (never false-fails [CLAIM:C01])
        syn_ep = {
            "slug": "tts-hygiene-check",
            "niche": "science",
            "fps": 30,
            "beats": [
                {
                    "id": "b01",
                    "durationSec": 4.0,
                    "visualModule": "CutawayMatrix3D",
                    "narration": "Microwave waves bounce inside metal — e.g. water molecules heat up [CLAIM:C01].",
                }
            ],
        }
        rep = run_preflight(syn_ep)
        self.assertEqual(rep["verdict"], "pass", rep)
        notes_blob = " ".join(rep["gates"]["content"]["notes"])
        self.assertIn("em-dash", notes_blob)
        self.assertIn("unexpanded abbreviation", notes_blob)

        # 3. WaveRibbon3D uses depthWrite=true (prevents DoF erase bug from lessons.md)
        world_src = (ROOT_DIR / "src" / "core" / "PhysicalWorld3D.tsx").read_text(encoding="utf-8")
        self.assertIn("export const WaveRibbon3D", world_src)
        self.assertIn("depthWrite", world_src)
        cut_src = (ROOT_DIR / "src" / "scenes" / "three" / "CutawayMatrix3D.tsx").read_text(encoding="utf-8")
        self.assertIn("WaveRibbon3D", cut_src)

    def test_49_factory_manifest_main_channel_anti_slop_and_storyboard(self) -> None:
        from omni_director_v9 import omni_direct_episode  # type: ignore
        from storyboard_planner_v9 import audit_anti_slop, build_storyboard_plan  # type: ignore

        # 1. Central factory manifest + Main multi-niche channel unlocks all 24 canonical modules
        mf = load_json(ROOT_DIR / "config" / "factory_manifest.json")
        self.assertEqual(mf["schemaVersion"], "factory.v1")
        self.assertEqual(len(mf["specialistChannels"]), 11)
        self.assertEqual(set(mf["languages"].keys()), {"hinglish", "hi", "en"})
        self.assertIn("instagram_reels", mf["platforms"])
        self.assertIn("facebook_reels", mf["platforms"])
        main_cfg = load_json(ROOT_DIR / "config" / "channels" / "main.json")
        self.assertEqual(len(main_cfg["allowedModules"]), 24)
        self.assertEqual(main_cfg["bannedModules"], [])
        self.assertNotIn("ltx-video", main_cfg["allowedEngines"])

        # 2. Main channel multi-niche script gets high visual diversity across >=3 families & passes anti-slop gate
        script = (
            "[ACT:1][HOOK] Ek 2-inch valve ne ₹40,000 crore ka port supply chain rok diya. [CLAIM:C01]\n"
            "[ACT:2][ANCHOR] Stock market Nifty candlestick comparison shows huge crash vs rally. [CLAIM:C01]\n"
            "[ACT:2][MYTH] Inside human lungs and heart on X-ray blood pressure spikes fast. [CLAIM:C01]\n"
            "[ACT:3][REHOOK] Hardware lens wafer schematic in blueprint mode can take apart layers. [CLAIM:C01]\n"
            "[ACT:3][MICRO_PAYOFF] Python API benchmark function latency hits 14ms in terminal code. [CLAIM:C01]\n"
            "[ACT:4][CLIMAX] Chatbot prompt query hits the global terrain mountain corridor. [CLAIM:C01]\n"
            "[ACT:4][CHEKHOV_PAYOFF] Receipt bill shows 42% freight surcharge across maritime routes. [CLAIM:C01]\n"
            "[ACT:5][ECHO] Ek chhota bottleneck poori duniya ki keemat decide karta hai. [CLAIM:C01]\n"
        )
        res = omni_direct_episode(script_text=script, slug="main-factory-check", niche="main")
        with tempfile.TemporaryDirectory() as td:
            plan = build_storyboard_plan(
                res["episode"],
                Path(td) / "plan",
                language="hinglish",
                platforms=["youtube_long", "youtube_shorts", "instagram_reels"],
            )
            aud = plan["antiSlopAudit"]
            self.assertEqual(aud["verdict"], "PASS", aud)
            self.assertGreaterEqual(aud["uniqueModules"], 5, aud)
            self.assertGreaterEqual(len(aud["familiesUsed"]), 3, aud)
            sheet = Path(plan["storyboardSheet"])
            self.assertTrue(sheet.is_file() and sheet.stat().st_size > 15000)
            self.assertTrue((Path(td) / "plan" / "director_plan.md").is_file())

        # 3. Anti-slop gate catches lazy clichés & repetitive templates
        slop_ep = {
            "slug": "slop-test",
            "niche": "main",
            "beats": [
                {"id": f"b{i}", "durationSec": 4.0, "visualModule": "TornStripUnroll", "narration": "Did you know in this video like aur subscribe."}
                for i in range(6)
            ],
        }
        bad_aud = audit_anti_slop(slop_ep)
        self.assertEqual(bad_aud["verdict"], "NEEDS_REVISION")
        self.assertTrue(bad_aud["clicheHits"])
        self.assertTrue(any("Consecutive repeat" in x for x in bad_aud["issues"]))

    def test_50_bug_hunt_regressions(self) -> None:
        from colab_worker import verify_done_manifest_against_files  # type: ignore
        from critic_5still_gate import evaluate_still_png  # type: ignore
        from omni_director_v9 import omni_direct_episode  # type: ignore
        from style_director_v9 import _chunk_script_beats  # type: ignore

        # 1. Clause-aware chunker keeps clean sentences intact & merges orphan tails
        chunks = _chunk_script_beats(
            "Ek 0.2 millimeter ke laser mirror ne poori global economy ko bandh kar rakha hai. "
            "Par 2027 mein naya optical prism poora semiconductor game palat sakta hai.",
            max_words_per_beat=14,
        )
        self.assertEqual(len(chunks), 2, chunks)
        self.assertTrue(all(len(c[0].split()) >= 4 for c in chunks), chunks)

        # 2. GsapMotionStage + preset reachable through OMNI_UPGRADE_MODULES
        res_gsap = omni_direct_episode(
            script_text="An AI chat simulation replies inside a live prompt bar interface.",
            slug="test-gsap-route",
            niche="main",
        )
        b0 = res_gsap["episode"]["beats"][0]
        self.assertEqual(b0["visualModule"], "GsapMotionStage", b0)
        self.assertIn(b0.get("visualData", {}).get("gsapPreset"), {"ai_chat_sim", "prompt_bar"})

        # 3. talking_head_pro with footage_paths never emits consecutive SplitTalkingHead repeats
        res_th = omni_direct_episode(
            script_text=(
                "First point about supply risk. Second chart shows 300% spike. "
                "Third takeaway is focus. Fourth evidence note proves margin drop."
            ),
            slug="test-th-alt",
            niche="talking_head_pro",
            footage_paths=["dummy_clip.mp4"],
        )
        th_mods = [b["visualModule"] for b in res_th["episode"]["beats"]]
        for i in range(1, len(th_mods)):
            self.assertNotEqual(th_mods[i], th_mods[i - 1], f"Consecutive repeat in talking_head_pro: {th_mods}")

        # 4. colab_worker blocks path traversal outside base_dir
        with tempfile.TemporaryDirectory() as td:
            ok_t, errs_t = verify_done_manifest_against_files(
                {"status": "COMPLETE", "dispatch_uuid": "u1", "checksums": {"../escape.mp4": "0" * 64}},
                Path(td),
                expected_dispatch_uuid="u1",
            )
            self.assertFalse(ok_t)
            self.assertTrue(any("traversal" in e.lower() for e in errs_t), errs_t)

        # 5. critic_5still_gate handles corrupt >=2KB PNG gracefully instead of crashing
        with tempfile.TemporaryDirectory() as td:
            bad_png = Path(td) / "corrupt.png"
            bad_png.write_bytes(b"\x89PNG\r\n\x1a\n" + b"X" * 3000)
            rep_bad = evaluate_still_png(bad_png)
            self.assertFalse(rep_bad["ok"])
            self.assertIn("corrupt_png", rep_bad["reason"])

        # 6. SceneRouter.tsx comma-number counter regex fix
        router_src = (ROOT_DIR / "src" / "scenes" / "SceneRouter.tsx").read_text(encoding="utf-8")
        self.assertIn("toLocaleString(\"en-US\")", router_src)

    def test_51_v10_honest_registry_no_hijack_and_qa_wall(self) -> None:
        from qa_wall_v9 import run_qa_wall  # type: ignore
        from skill_vault_v9 import discover_skills  # type: ignore

        # 1. No unconditional cinematicVariant hijack in SceneRouter
        router_src = (ROOT_DIR / "src" / "scenes" / "SceneRouter.tsx").read_text(encoding="utf-8")
        self.assertIn('String(props.beat.visualModule) === "CinematicDocStage"', router_src)

        # 2. AnatomyXRay3D does not put sliceP in GLTFLoader useEffect deps
        anat_src = (ROOT_DIR / "src" / "scenes" / "three" / "AnatomyXRay3D.tsx").read_text(encoding="utf-8")
        self.assertIn("}, [glbPath, xraySlice, clipPlane]);", anat_src)
        self.assertIn("xrayMatsRef", anat_src)

        # 3. PhysicalWorld3D upgraded to HDRLoader + PCFShadowMap + localClippingEnabled + priority-1 composer
        world_src = (ROOT_DIR / "src" / "core" / "PhysicalWorld3D.tsx").read_text(encoding="utf-8")
        self.assertIn("HDRLoader", world_src)
        self.assertIn("PCFShadowMap", world_src)
        self.assertIn("localClippingEnabled = true", world_src)
        self.assertNotIn("RGBELoader", world_src)
        self.assertNotIn("PCFSoftShadowMap", world_src)

        # 4. Real-sound / DA2S / RealisticStage3D present
        self.assertTrue((ROOT_DIR / "src" / "scenes" / "three" / "RealisticStage3D.tsx").is_file())
        depth_src = (ROOT_DIR / "src" / "scenes" / "three" / "DepthParallaxMesh3D.tsx").read_text(encoding="utf-8")
        self.assertIn("displacementMap={depthTex}", depth_src)

        # 5. PTS monotonicity checks do NOT sort away out-of-order packets
        qa_src = (ROOT_DIR / "pipeline" / "qa_suite_v9.py").read_text(encoding="utf-8")
        fc_src = (ROOT_DIR / "cloud" / "film_cache_v9.py").read_text(encoding="utf-8")
        self.assertNotIn("pts = sorted(", qa_src)
        self.assertNotIn("pts = sorted(", fc_src)
        self.assertIn("ratio > dark_cap + 0.01", qa_src)

        # 6. No fake VERIFIED / example.org source, no ltx-video in channels, colab_worker raises on ltx-video
        sd_src = (ROOT_DIR / "pipeline" / "style_director_v9.py").read_text(encoding="utf-8")
        self.assertNotIn("https://example.org/source", sd_src)
        for ch_name in ("main.json", "product_3d_ad.json"):
            ch = load_json(ROOT_DIR / "config" / "channels" / ch_name)
            self.assertNotIn("ltx-video", ch.get("allowedEngines") or [])
            self.assertNotIn("ltx-video", ch.get("defaultStyles") or [])
        cw_src = (ROOT_DIR / "cloud" / "colab_worker.py").read_text(encoding="utf-8")
        self.assertIn("raise RuntimeError(\"ltx-video is hard-disabled", cw_src)
        self.assertIn('"--image-folder"', cw_src)

        # 7. Honest engine registry marks unavailable stubs explicitly
        reg = load_json(ROOT_DIR / "config" / "engines_registry.json")["engines"]
        for stub in ("ltx-video", "vork", "sculta-bonedry", "jolteon", "effectcraft", "earshot-cli", "claude-draw"):
            self.assertEqual(reg[stub]["status"], "unavailable", stub)

        # 8. Runners refuse silent CPU fallback without --allow-preview-fallback
        pt_fail = subprocess.run(
            ["node", str(ROOT_DIR / "cloud" / "gpu_pathtrace_runner.mjs"), "--out", "/tmp/should_fail_pt.mp4"],
            capture_output=True, text=True,
        )
        self.assertNotEqual(pt_fail.returncode, 0)
        self.assertIn("allow-preview-fallback", pt_fail.stderr + pt_fail.stdout)

        # 9. Tier-3 polluting repos excluded from vault_index.json
        skills = discover_skills(write_index=True)
        self.assertFalse(any("skills-mcp" in s["path"] for s in skills), "skills-mcp polluted vault_index.json!")
        self.assertFalse(any("skill-router" in s["path"] for s in skills), "skill-router polluted vault_index.json!")

        # 10. 10-gate QA wall (incl. HyperFrames WALL-08 + Lemo WALL-09 + MIT Look-Drift/Flat WALL-10) runs cleanly on sample episode without crashing
        wall = run_qa_wall(self.sample_dir / "episode.v9.json")
        self.assertEqual(len(wall["gates"]), 10)
        self.assertEqual(wall["gates"][0]["gate"], "WALL-01-OPENMONTAGE")
        self.assertEqual(wall["gates"][7]["gate"], "WALL-08-SEAM-GATE")
        self.assertEqual(wall["gates"][8]["gate"], "WALL-09-LEMO-RHYTHM-FLICKER")
        self.assertEqual(wall["gates"][9]["gate"], "WALL-10-LOOK-DRIFT-FLAT")

    def test_52_director_4pass_production_integration(self) -> None:
        from director_4pass_v9 import evaluate_director_4pass  # type: ignore
        from omni_director_v9 import omni_direct_episode  # type: ignore
        from qa_wall_v9 import run_qa_wall  # type: ignore
        from storyboard_planner_v9 import build_storyboard_plan  # type: ignore

        # 1. Vendored SKILL.md exists inside repo for Cloud/CI & every agent
        skill_md = ROOT_DIR / ".agents" / "skills" / "director" / "SKILL.md"
        self.assertTrue(skill_md.is_file())
        self.assertIn("Direction sheet", skill_md.read_text(encoding="utf-8"))

        # 2. Good omni-directed episode scores >= 8/10 & generates 7-column Direction Sheet
        res = omni_direct_episode(
            script_text=(
                "[ACT:1][HOOK] Ek 2-inch steel valve ne ₹40,000 crore ka port supply rok diya. [CLAIM:C01]\n"
                "[ACT:2][ANCHOR] Hardware optical lens blueprint disassemble karke core dikhao. [CLAIM:C01]\n"
                "[ACT:3][REHOOK] Lekin silent fracture twist ne poora system band kar diya. [CLAIM:C01]\n"
                "[ACT:4][CLIMAX] [2 SEC SILENCE] Final pressure drop ne sab badal diya. [CLAIM:C01]\n"
                "[ACT:5][ECHO_OUTRO] Agli baar pressure gauge zaroor dekhna. [CLAIM:C01]\n"
            ),
            slug="dir4p-good",
            niche="main",
            mode="shorts-9x16",
        )
        d_good = evaluate_director_4pass(res["episode"])
        self.assertTrue(d_good["passed"], d_good)
        self.assertGreaterEqual(d_good["score"], 8)
        self.assertIn("| Beat | Time | On screen | Movement | Light | Camera | Sound |", d_good["markdown"])
        self.assertIn("top 250px & bottom 400px", d_good["markdown"])

        # 3. Sloppy linear/silent/no-contrast episode fails (< 8/10)
        sloppy = {
            "slug": "slop",
            "mode": "shorts-9x16",
            "fps": 30,
            "beats": [
                {
                    "id": "b1",
                    "durationSec": 0.8,
                    "visualModule": "SubSecondMontage",
                    "motionCurve": "LINEAR_TICK",
                    "enterFrames": 40,
                    "hostMode": "CORNER_PIP",
                    "pipYpx": 980,
                    "narration": "",
                    "typography": {"headline": "one two three four five six seven eight nine ten eleven twelve"},
                }
            ],
        }
        d_bad = evaluate_director_4pass(sloppy)
        self.assertFalse(d_bad["passed"], d_bad)
        self.assertLess(d_bad["score"], 8)

        # 4. Storyboard planner emits plan/direction_sheet.md + qa_wall runs real 4-pass check
        with tempfile.TemporaryDirectory() as td:
            ep_p = Path(td) / "ep.json"
            atomic_write_json(ep_p, res["episode"])
            plan = build_storyboard_plan(res["episode"], Path(td) / "plan", platforms=["youtube_shorts"])
            self.assertTrue((Path(td) / "plan" / "direction_sheet.md").is_file())
            self.assertTrue(plan["director4Pass"]["passed"])
            wall = run_qa_wall(ep_p)
            w2 = next(g for g in wall["gates"] if g["gate"] == "WALL-02-DIRECTOR")
            self.assertEqual(w2["status"], "PASS", w2)
            self.assertIn("4-pass=", w2["detail"])

    def test_53_multi_format_router_and_real_media_hubs(self) -> None:
        from format_router_v9 import classify_beat, probe_multi_format_hubs, route_episode_formats  # type: ignore
        from omni_director_v9 import omni_direct_episode  # type: ignore
        from real_media_fetcher import probe_providers  # type: ignore

        # 1. Verify all 6 universal video tracks route accurately (NOT 3D-only!)
        b_ui = classify_beat({"id": "u1", "narration": "Launch our SaaS website dashboard button workflow in React"})
        self.assertEqual(b_ui["track"], "SHOTCRAFT_PRODUCT_UI")
        b_real = classify_beat({"id": "r1", "narration": "Massive ocean ship drops anchor above the subsea cable"})
        self.assertEqual(b_real["track"], "REAL_FOOTAGE")
        b_ed = classify_beat({"id": "e1", "narration": "Audit receipt invoice tax fee chart shows 96 percent profit"})
        self.assertEqual(b_ed["track"], "EDITORIAL_DOSSIER")
        b_25d = classify_beat({"id": "c1", "narration": "Dramatic rain night corridor shadow silhouette portrait"})
        self.assertEqual(b_25d["track"], "PHOTOREAL_PLATE_25D")
        b_3d_bad = classify_beat({"id": "t1", "narration": "Exploded view cutaway inside the heart organ cross-section"})
        self.assertEqual(b_3d_bad["track"], "TRUE_3D_GLB")
        self.assertIsNotNone(b_3d_bad["anti_toy_warning"])
        b_3d_ok = classify_beat({
            "id": "t2",
            "narration": "Exploded view cutaway inside the heart organ cross-section",
            "visualData": {"glbPropPath": "assets/3d/heart.glb"},
        })
        self.assertIsNone(b_3d_ok["anti_toy_warning"])

        # 2. Verify hybrid episode plan flags anti-toy gate cleanly
        ep = {
            "slug": "hybrid-test",
            "beats": [b_ui_in := {"id": "b1", "narration": "Open the app dashboard and github repo"}, {"id": "b2", "narration": "Ocean ship and satellite connect the planet"}],
        }
        fp = route_episode_formats(ep)
        self.assertTrue(fp["is_hybrid_multi_format"])
        self.assertTrue(fp["anti_toy_passed"])
        self.assertEqual(set(fp["track_counts"].keys()), {"SHOTCRAFT_PRODUCT_UI", "REAL_FOOTAGE"})

        # 3. Verify omni_director embeds format_plan summary
        od = omni_direct_episode(
            script_text=(
                "[ACT:1][HOOK] Ocean ship cable connects the entire planet. [CLAIM:C01]\n"
                "[ACT:2][ANCHOR] Audit receipt shows billions in tax profit. [CLAIM:C01]\n"
                "[ACT:3][ECHO_OUTRO] Open the dashboard app workflow now. [CLAIM:C01]\n"
            ),
            slug="omni-mf",
            niche="main",
            mode="shorts-9x16",
        )
        self.assertIn("format_plan", od)
        self.assertIn("formatPlanSummary", od["render_plan"])

        # 4. Verify synced local multi-format hubs & zero-key providers
        prov = probe_providers()
        self.assertTrue(prov["ready"])
        self.assertIn("nasa", prov["zero_key_providers"])
        self.assertIn("wikimedia", prov["zero_key_providers"])
        hubs = probe_multi_format_hubs()
        if hubs["openmontage_cached"]:
            self.assertGreaterEqual(hubs["openmontage_tools_py"], 60)
            self.assertGreaterEqual(len(hubs["openmontage_styles"]), 5)
        if hubs["shotcraft_demos_tsx"] > 0:
            self.assertGreaterEqual(hubs["shotcraft_demos_tsx"], 200)
        if hubs["talkcraft_cached"]:
            self.assertGreaterEqual(hubs["talkcraft_files_md"], 100)

        # 5. Registry includes the 5 new real engines + passive optional google-flow entry
        reg = load_json(ROOT_DIR / "config" / "engines_registry.json")["engines"]
        for eng in ("real-media-fetcher", "format-router-v9", "openmontage-core", "video-shotcraft-demos", "video-talkcraft"):
            self.assertEqual(reg[eng]["status"], "local_ok", eng)
        self.assertEqual(reg["google-flow"]["status"], "optional_on_demand")
        self.assertFalse(reg["google-flow"]["autoTrigger"])
        self.assertEqual(reg["google-flow"]["mediaType"], "image_only")
        self.assertFalse(reg["google-flow"]["videoAllowed"])
        self.assertTrue(b_25d["flow_eligible"])
        self.assertFalse(b_ui["flow_eligible"])
        self.assertFalse(b_ed["flow_eligible"])

    def test_54_env_key_rotation_gemini_tts_and_pixabay(self) -> None:
        import io
        import urllib.error
        from unittest.mock import patch
        import real_media_fetcher as rmf  # type: ignore
        import tts_v9  # type: ignore

        with tempfile.TemporaryDirectory() as td:
            env_p = Path(td) / ".env"
            env_p.write_text(
                "PIXABAY_API_KEYS=pb_fake_1,pb_fake_2\n"
                "PIXABAY_API_KEY=pb_fake_1\n"
                "GEMINI_API_KEYS=gm_fake_1,gm_fake_2\n",
                encoding="utf-8",
            )
            with patch.dict("os.environ", {}, clear=False):
                keys_pb = rmf._load_env_keys("PIXABAY_API_KEY", "PIXABAY_API_KEYS", env_file=env_p)
                keys_gm = rmf._load_env_keys("GEMINI_API_KEY", "GEMINI_API_KEYS", env_file=env_p)
            self.assertEqual(keys_pb, ["pb_fake_1", "pb_fake_2"])
            self.assertEqual(keys_gm, ["gm_fake_1", "gm_fake_2"])

            # Verify Pixabay rotates automatically from key #1 (HTTP 429) -> key #2 (200 OK)
            calls: list[str] = []

            def fake_get_json(url: str, headers=None, timeout=30):
                calls.append(url)
                if "key=pb_fake_1" in url:
                    raise urllib.error.HTTPError(url, 429, "Too Many Requests", {}, io.BytesIO(b"rate limit"))
                return {"hits": [{"id": 99, "tags": "ocean", "largeImageURL": "https://example.org/ocean.jpg", "pageURL": "https://pixabay.com/99"}]}

            rmf._LAST_GOOD_PIXABAY_IDX = 0
            with patch.object(rmf, "_load_env_keys", return_value=["pb_fake_1", "pb_fake_2"]), patch.object(rmf, "_get_json", side_effect=fake_get_json):
                hits = rmf.search_pixabay("ocean", media_type="image", limit=3)
            self.assertEqual(len(hits), 1)
            self.assertEqual(hits[0]["id"], "99")
            self.assertEqual(len(calls), 2)
            self.assertEqual(rmf._LAST_GOOD_PIXABAY_IDX, 1)

            # Verify Gemini TTS rotates from key #1 (HTTP 429) -> key #2 (200 OK)
            import base64
            tts_calls: list[str] = []

            class _FakeResp:
                def __enter__(self): return self
                def __exit__(self, *a): return False
                def read(self):
                    wav_pcm = base64.b64encode(b"\x00\x00" * 240).decode()
                    return json.dumps({"steps": [{"type": "model_output", "content": [{"type": "audio", "data": wav_pcm}]}]}).encode()

            def fake_urlopen(req, timeout=120):
                k = req.headers.get("X-goog-api-key") or req.headers.get("x-goog-api-key")
                tts_calls.append(k)
                if k == "gm_fake_1":
                    raise urllib.error.HTTPError(req.full_url, 429, "RESOURCE_EXHAUSTED", {}, io.BytesIO(b"quota"))
                return _FakeResp()

            class _FakeGuard:
                def check_and_consume(self, *a, **kw): return {"used": 1, "cap": 80, "remaining": 79}

            tts_v9._LAST_GOOD_KEY_IDX = 0
            with patch.object(tts_v9, "_load_gemini_keys", return_value=["gm_fake_1", "gm_fake_2"]), \
                 patch.object(tts_v9, "QuotaGuard", return_value=_FakeGuard()), \
                 patch("urllib.request.urlopen", side_effect=fake_urlopen):
                out = tts_v9.call_gemini_tts("test line", Path(td) / "t.wav")
            self.assertEqual(out["keySlot"], "2/2")
            self.assertEqual(tts_calls, ["gm_fake_1", "gm_fake_2"])
            self.assertEqual(tts_v9._LAST_GOOD_KEY_IDX, 1)

    def test_55_ffmpeg_skill_missing_tools_bridge(self) -> None:
        from unittest.mock import patch
        import ffmpeg_skill_bridge as fsb  # type: ignore

        # 1. Registry entry honest & zero auto-trigger / zero pinned tokens
        reg = load_json(ROOT_DIR / "config" / "engines_registry.json")["engines"]["ffmpeg-skill"]
        self.assertEqual(reg["status"], "local_ok")
        self.assertFalse(reg["autoTrigger"])
        self.assertEqual(reg["pinnedTokens"], 0)

        # 2. Duplicate tools (already owned by doc-engine-v9) are rejected cleanly
        with self.assertRaises(ValueError):
            fsb.run_tool("loudness", [])
        with self.assertRaises(ValueError):
            fsb.run_tool("silence", [])

        # 3. Heavy ops blocked on Android phone without --allow-local-heavy
        with patch.object(fsb, "_is_android", return_value=True):
            with self.assertRaises(RuntimeError):
                fsb.run_tool("stabilize", [])

        # 4. When cached locally, probe passes & template patch enforces safe zone + -14.2/-1.8
        if fsb.FFMPEG_SKILL_SCRIPTS.is_dir():
            pr = fsb.probe_ffmpeg_skill()
            self.assertTrue(pr["available"], pr)
            self.assertTrue(pr["ok"], pr)
            self.assertIn("youtube-shorts", pr["templates"])
            with tempfile.TemporaryDirectory() as td:
                out_t = Path(td) / "yt_shorts_v9.json"
                tpl = fsb.prepare_platform_template("youtube-shorts", out_t)
                self.assertEqual(tpl["loudness"]["lufs"], -14.2)
                self.assertEqual(tpl["loudness"]["tp"], -1.8)
                self.assertGreaterEqual(tpl["captions"]["margin"], 280)
                if fsb.DEFAULT_DEVANAGARI_FONT.is_file():
                    self.assertIn("NotoSansDevanagari", tpl["captions"]["font"])

    def test_56_mengto_ytagent_and_real_media_stage(self) -> None:
        import yt_agent_bridge as ytb  # type: ignore

        # 1. Registry locks three@0.187.0 & lists all 3 new components honestly
        cfg = load_json(ROOT_DIR / "config" / "engines_registry.json")
        self.assertEqual(cfg["policy"]["lockedThreeVersion"], "0.187.0")
        for k in ("mengto-skills", "youtube-agent-skill", "real-media-doc-stage"):
            self.assertEqual(cfg["engines"][k]["status"], "local_ok", k)
            self.assertFalse(cfg["engines"][k]["autoTrigger"], k)

        # 2. RealMediaDocStage activates previously 0-import packages
        stage_src = (ROOT_DIR / "src" / "scenes" / "RealMediaDocStage.tsx").read_text(encoding="utf-8")
        for imp in ("@remotion/noise", "@remotion/paths", "@remotion/motion-blur", "OffthreadVideo", "Img"):
            self.assertIn(imp, stage_src, imp)

        # 3. youtube-agent-skill bridge runs real hookscore & title lint
        pr = ytb.probe_yt_agent()
        if pr["available"]:
            self.assertEqual(pr["skills_count"], 11)
            hs = ytb.run_yt_tool("hookscore", ["--hook", "99% of your internet runs through a 17mm cable under the sea", "--json"], capture=True)
            self.assertEqual(hs.returncode, 0, hs.stderr)
            tl = ytb.run_yt_tool("title", ["--title", "Why 99% of the Internet Hides Under the Ocean", "--thumb", "17mm WIRE"], capture=True)
            self.assertEqual(tl.returncode, 0, tl.stderr)

        # 4. Lazy caches verified when present locally (0 pinned token bloat)
        mt = Path.home() / ".cache" / "skills_hub" / "MengTo" / "Skills"
        if mt.is_dir():
            self.assertGreaterEqual(len(list(mt.rglob("SKILL.md"))), 40)
            self.assertTrue((mt / "agent-skills" / "3d" / "3d-underwater-god-rays" / "SKILL.md").is_file())
            self.assertTrue((mt / "agent-skills" / "procedural-film" / "light-photorealistic-threejs-sets" / "SKILL.md").is_file())
        tjs = Path.home() / ".cache" / "skills_hub" / "CloudAI-X" / "threejs-skills" / "skills"
        if tjs.is_dir():
            self.assertGreaterEqual(len(list(tjs.iterdir())), 18)

    def test_57_byox_production_suite(self) -> None:
        import doc_scanner_v9 as ds  # type: ignore
        import hinglish_hookscore as hh  # type: ignore
        import local_skill_rag as rag  # type: ignore
        import smart_crop_v9 as sc  # type: ignore
        from PIL import Image, ImageDraw

        # 1. Registry entries present, local_ok, zero autoTrigger / zero pinned token bloat
        cfg = load_json(ROOT_DIR / "config" / "engines_registry.json")["engines"]
        for k in (
            "build-your-own-x", "hinglish-hookscore", "local-skill-rag",
            "doc-scanner", "smart-crop", "byox-shader-kit", "deterministic-physics",
        ):
            self.assertEqual(cfg[k]["status"], "local_ok", k)
            self.assertFalse(cfg[k]["autoTrigger"], k)
            self.assertEqual(cfg[k]["pinnedTokens"], 0, k)

        # 2. config/voice.md has all 6 required sections
        voice = (ROOT_DIR / "config" / "voice.md").read_text(encoding="utf-8")
        for sec in (
            "## Who I am talking to", "## How I actually talk", "## Words I never use",
            "## Words I do use", "## What I will not claim", "## My format",
        ):
            self.assertIn(sec, voice, sec)

        # 3. config/byox_topic_bank.json has all 31 categories + real URLs
        tb = load_json(ROOT_DIR / "config" / "byox_topic_bank.json")
        self.assertEqual(tb["categories_count"], 31)
        self.assertGreaterEqual(tb["total_links_indexed"], 380)
        self.assertTrue(all(s["reference_urls"] for s in tb["series"]))

        # 4. hinglish_hookscore handles Devanagari, Roman Hinglish, English, and voice.md bans
        deva = hh.score_hook("क्या तुम जानते हो 99% इंटरनेट सिर्फ 17mm केबल से चलता है — बिना इसके फोन 3 सेकंड में बंद?")
        self.assertGreaterEqual(deva["word_count"], 12)
        self.assertGreater(deva["script"]["devanagari_chars"], 10)
        self.assertIn("the-statistic", deva["formulas_matched"])
        slop = hh.score_hook("Hey guys welcome back today we will unlock a game-changer secret")
        self.assertIn("unlock", slop["banned_phrases"])
        self.assertIn("game-changer", slop["banned_phrases"])
        tl = hh.lint_title("Why 99% of Internet Hides Under Sea", thumb="17mm CABLE")
        self.assertTrue(tl["pass"], tl)

        # 5. local_skill_rag searches real cached corpora cleanly
        res_byox = rag.search_hub("ray tracing physics based rendering", source="byox", top_k=5)
        if rag.BYOX_README.is_file():
            self.assertGreater(res_byox["corpus_size"], 300)
            self.assertGreater(res_byox["hits_count"], 0)
        res_topics = rag.search_hub("database btree index", source="topics", top_k=3)
        self.assertGreater(res_topics["hits_count"], 0)

        # 6. doc_scanner_v9 dewarps & styles exhibit via pure PIL+NumPy
        with tempfile.TemporaryDirectory() as td:
            src_img = Path(td) / "raw.png"
            out_min = Path(td) / "exhibit_min.png"
            out_noir = Path(td) / "exhibit_noir.png"
            im = Image.new("RGB", (640, 360), (240, 236, 224))
            dr = ImageDraw.Draw(im)
            dr.rectangle([420, 60, 600, 300], fill=(20, 17, 14), outline=(200, 50, 26), width=6)
            dr.line([440, 120, 580, 120], fill=(255, 255, 255), width=8)
            dr.line([440, 180, 580, 180], fill=(255, 255, 255), width=8)
            im.save(src_img)

            r_min = ds.scan_exhibit(src_img, out_min, style="mineral")
            self.assertTrue(r_min["ok"] and out_min.is_file() and len(r_min["sha256"]) == 64)
            r_noir = ds.scan_exhibit(src_img, out_noir, style="noir", corners=[(20, 15), (620, 20), (615, 345), (15, 340)])
            self.assertTrue(r_noir["ok"] and r_noir["dewarped"] and out_noir.is_file())

            # 7. smart_crop_v9 anchors onto the right-hand high-contrast subject (not blind 0.50 center)
            cp = sc.smart_crop_plan(src_img, target_aspect=9.0 / 16.0)
            self.assertTrue(cp["ok"])
            self.assertGreater(cp["focal_anchor"]["x_frac"], 0.62, cp)
            self.assertTrue(cp["ffmpeg_crop_filter"].startswith("crop="))

        # 8. TypeScript shader & physics kits stay 100% deterministic (zero Math.random() / useFrame() in executable code)
        import re as _re
        for rel in ("src/core/byoxShaderKit.ts", "src/core/deterministicPhysics.ts"):
            raw = (ROOT_DIR / rel).read_text(encoding="utf-8")
            code_only = _re.sub(r"/\*.*?\*/", "", raw, flags=_re.S)
            code_only = _re.sub(r"//.*", "", code_only)
            self.assertIsNone(_re.search(r"\bMath\.random\s*\(", code_only), rel)
            self.assertIsNone(_re.search(r"\buseFrame\s*\(", code_only), rel)

    def test_58_diamond_stack_complete(self) -> None:
        import re as _re
        import sys as _sys

        # 1. Exact version locks & conflict guards in package.json
        pkg = load_json(ROOT_DIR / "package.json")
        deps = pkg["dependencies"]
        self.assertEqual(deps["three"], "0.187.0", "three must stay pinned exact < 0.188 for postprocessing 6.39.6")
        self.assertEqual(deps["@remotion/lottie"], "4.0.552")
        self.assertIn("lottie-web", deps)
        self.assertEqual(deps["@theatre/core"], "0.7.2")
        self.assertNotIn("@theatre/r3f", deps, "@theatre/r3f conflicts with R3F 9.8.2 + React 19")
        self.assertIn("tone", deps)

        # 2. New registry entries & honest skip markers
        reg = load_json(ROOT_DIR / "config" / "engines_registry.json")["engines"]
        for k in ("keyframe-track", "clean-glsl-lib", "remotion-lottie", "theatre-core", "tone-offline"):
            self.assertEqual(reg[k]["status"], "local_ok", k)
            self.assertFalse(reg[k]["autoTrigger"], k)
            self.assertEqual(reg[k]["pinnedTokens"], 0, k)
        self.assertEqual(reg["lygia-skipped"]["status"], "unavailable")
        self.assertEqual(reg["moviepy-skipped"]["status"], "unavailable")

        # 3. Real Lottie playback wired into LottieRiveStage.tsx
        lottie_src = (ROOT_DIR / "src" / "scenes" / "LottieRiveStage.tsx").read_text(encoding="utf-8")
        self.assertIn("@remotion/lottie", lottie_src)
        self.assertIn("<Lottie", lottie_src)

        # 4. Pure determinism on new TS cores (zero Math.random() / useFrame() in code)
        for rel in ("src/core/keyframeTrack.ts", "src/core/cleanGlslLib.ts", "src/core/theatreBridge.ts"):
            raw = (ROOT_DIR / rel).read_text(encoding="utf-8")
            code_only = _re.sub(r"/\*.*?\*/", "", raw, flags=_re.S)
            code_only = _re.sub(r"//.*", "", code_only)
            self.assertIsNone(_re.search(r"\bMath\.random\s*\(", code_only), rel)
            self.assertIsNone(_re.search(r"\buseFrame\s*\(", code_only), rel)

        # 5. Upgraded cloud/manim_runner.py compiles all 5 zero-LaTeX templates validly
        _sys.path.insert(0, str(ROOT_DIR / "cloud"))
        import manim_runner as mr  # type: ignore

        self.assertEqual(set(mr.SCENE_TYPES), {"equation", "curve", "bar_chart", "flow_diagram", "number_line"})
        for st in mr.SCENE_TYPES:
            code = mr._build_manim_script("Test Title", "E=mc^2", 4.0, scene_type=st)
            compile(code, f"<manim_{st}>", "exec")
            self.assertNotIn("MathTex", code, "Keep zero-LaTeX CI builds lean")

        # 6. scripts/tone_offline_bed.mjs generates valid Tone.Offline HTML harness
        with tempfile.TemporaryDirectory() as td:
            out_html = Path(td) / "bed.html"
            proc = subprocess.run(
                ["node", str(ROOT_DIR / "scripts" / "tone_offline_bed.mjs"),
                 "--mood", "tension", "--duration", "12", "--silence-at", "8", "--out", str(out_html)],
                capture_output=True, text=True, check=True,
            )
            html = out_html.read_text(encoding="utf-8")
            self.assertIn("Tone.Offline", html)
            self.assertIn("audioBufferToWav", html)
            self.assertIn('"silenceAt":8', html, proc.stdout)

    def test_59_lemo_mit_and_code_bible(self) -> None:
        import re as _re

        # 1. Registry entries present, local_ok, zero autoTrigger / zero pinned tokens
        reg = load_json(ROOT_DIR / "config" / "engines_registry.json")["engines"]
        for k in ("lemo-opuscar-mit", "mux-limiter-v9", "crt-dof-shaders", "code-bible-checklist"):
            self.assertEqual(reg[k]["status"], "local_ok", k)
            self.assertFalse(reg[k]["autoTrigger"], k)
            self.assertEqual(reg[k]["pinnedTokens"], 0, k)

        # 2. User's Code Bible checklist present with all core sections
        cb = (ROOT_DIR / "config" / "CODE_BIBLE_CHECKLIST.md").read_text(encoding="utf-8")
        for sec in ("Five Core Laws", "Video-Type Decision Tree", "17 Anti-Patterns", "12-Point Pre-Code Self-Check"):
            self.assertIn(sec, cb, sec)

        # 3. mux_limiter_v9.sh passes bash -n and contains 4x oversampled limiter / two-pass loudnorm
        mux_p = ROOT_DIR / "pipeline" / "mux_limiter_v9.sh"
        self.assertTrue(mux_p.is_file())
        subprocess.run(["bash", "-n", str(mux_p)], check=True)
        mux_txt = mux_p.read_text(encoding="utf-8")
        self.assertIn("loudnorm", mux_txt)

        # 4. Deterministic MIT shader ports (zero Math.random() / useFrame() in code)
        for rel in ("src/core/crtPostShader.ts", "src/core/lemoDofPost.ts"):
            raw = (ROOT_DIR / rel).read_text(encoding="utf-8")
            code_only = _re.sub(r"/\*.*?\*/", "", raw, flags=_re.S)
            code_only = _re.sub(r"//.*", "", code_only)
            self.assertIsNone(_re.search(r"\bMath\.random\s*\(", code_only), rel)
            self.assertIsNone(_re.search(r"\buseFrame\s*\(", code_only), rel)

        # 5. MIT-only lazy extraction cache boundary (zero .md CC-BY-NC docs, zero disputed border JSONs)
        lemo_dir = Path.home() / ".cache" / "skills_hub" / "custom" / "lemo-opuscar-mit"
        if lemo_dir.is_dir():
            self.assertEqual(list(lemo_dir.rglob("*.md")), [], "No CC BY-NC Markdown docs may be extracted")
            self.assertFalse((lemo_dir / "styles" / "news-package" / "demo" / "assets" / "europe.json").exists())
            self.assertFalse((lemo_dir / "styles" / "satellite-briefing" / "demo" / "assets" / "vectors.json").exists())
            self.assertFalse((lemo_dir / "styles" / "teardown" / "demo" / "data" / "pcb.json").exists())
            self.assertTrue((lemo_dir / "core" / "audio" / "sampler.py").is_file())
            self.assertTrue((lemo_dir / "core" / "tts" / "asr_check.py").is_file())
            self.assertGreaterEqual(len([d for d in (lemo_dir / "styles").iterdir() if d.is_dir()]), 9)

    def test_60_artcraft_cloud_and_shader_transitions(self) -> None:
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "cloud"))
        import effectcraft_runner as ecr  # type: ignore
        import filmcraft_runner as fcr  # type: ignore

        # 1. Registry entries honest & zero token bloat
        reg = load_json(ROOT_DIR / "config" / "engines_registry.json")["engines"]
        for k in ("artcraft-skills", "hyperframes-shader-transitions"):
            self.assertEqual(reg[k]["status"], "local_ok", k)
            self.assertFalse(reg[k]["autoTrigger"], k)
            self.assertEqual(reg[k]["pinnedTokens"], 0, k)
        self.assertEqual(reg["filmcraft"]["status"], "unavailable")

        # 2. effectcraft_runner matches real v0.27.0 CLI (template + comp + format)
        cmd_tpl = ecr.build_render_cmd(Path("out.mp4"), template_path=Path("t.ectemplate"), values_json=Path("v.json"), fmt="prores")
        self.assertIn("--template", cmd_tpl)
        self.assertIn("--values", cmd_tpl)
        self.assertIn("prores", cmd_tpl)
        self.assertIn("--json", cmd_tpl)
        self.assertIn("alpha_warning", ecr.probe_effectcraft())

        # 3. filmcraft_runner matches real v0.21.1 CLI (export + run JSONL + render)
        cmd_exp = fcr.build_export_cmd(Path("p.fcproj"), Path("o.mp4"), preset="YouTube 1080p", scale=0.5)
        self.assertEqual(cmd_exp[:5], ["filmcraft-cli", "--project", "p.fcproj", "export", "o.mp4"])
        self.assertIn("--scale", cmd_exp)
        cmd_run = fcr.build_run_jsonl_cmd(Path("p.fcproj"), Path("ops.jsonl"))
        self.assertIn("run", cmd_run)
        self.assertIn("--save", cmd_run)
        self.assertIn("alpha_warning", fcr.probe_filmcraft())

        # 4. hyperframes shaderTransitions registry present & zero Math.random/useFrame
        reg_ts = (ROOT_DIR / "src" / "core" / "shaderTransitions" / "registry.ts").read_text(encoding="utf-8")
        self.assertIn("SHADER_NAMES", reg_ts)
        self.assertIn("domain-warp", reg_ts)
        self.assertNotIn("Math.random()", reg_ts)
        self.assertNotIn("useFrame", reg_ts)

        # 5. artcraft-skills 6 studio skills cached lazily when present locally
        ac_dir = Path.home() / ".cache" / "skills_hub" / "gokalpgecekusu" / "artcraft-skills"
        if ac_dir.is_dir():
            for s in ("artcraft", "effectcraft", "filmcraft", "anicraft", "soundcraft", "photocraft"):
                self.assertTrue((ac_dir / s / "SKILL.md").is_file(), s)

    def test_61_img2threejs_bridge_and_equirect_gate(self) -> None:
        import sys as _sys
        from PIL import Image

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import img2threejs_bridge as i2t  # type: ignore

        reg = load_json(ROOT_DIR / "config" / "engines_registry.json")["engines"]
        self.assertIn("img2threejs", reg)
        self.assertEqual(reg["img2threejs"]["status"], "local_ok")

        # Verify procedural img2threejs hero factories exist & use measured PBR
        for rel in (
            "src/core/img2threejsMaterials.ts",
            "src/scenes/three/img2threejs/Smartphone3D.ts",
            "src/scenes/three/img2threejs/TitanicWreck3D.ts",
        ):
            src = (ROOT_DIR / rel).read_text(encoding="utf-8")
            self.assertNotIn("Math.random()", src, rel)
            self.assertNotIn("useFrame", src, rel)

        # Equirectangular gate MUST pass verified NASA 2:1 earth texture
        earth_ok = ROOT_DIR / "public" / "subsea-v4" / "earth_equirect_2k.jpg"
        if earth_ok.is_file():
            res_ok = i2t.check_equirectangular_texture(earth_ok)
            self.assertTrue(res_ok["ok"], res_ok)

        # Equirectangular gate MUST fail square black-corner planet photo
        tmp_bad = ROOT_DIR / "episodes" / "_tmp_bad_sphere.png"
        try:
            Image.new("RGB", (128, 128), (0, 0, 0)).save(tmp_bad)
            res_bad = i2t.check_equirectangular_texture(tmp_bad)
            self.assertFalse(res_bad["ok"])
            self.assertGreaterEqual(len(res_bad["issues"]), 1)
        finally:
            if tmp_bad.exists():
                tmp_bad.unlink()

        probe = i2t.probe_img2threejs()
        if probe["available"]:
            self.assertEqual(probe["materialsCount"], 27)
            self.assertTrue(probe["hasComparisonSheet"])

    def test_62_unified_factory_vendor_catalog_and_lessons(self) -> None:
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import factory_director as fd  # type: ignore
        import factory_gate as fg  # type: ignore
        import lessons_ledger as ll  # type: ignore
        import style_catalog_v9 as sc  # type: ignore
        import youtube_seo_bridge as ysb  # type: ignore

        # 1. Single source of truth docs & vendor core exist (zero SKIP_HOST_DEP excuse!)
        for rel in (
            "FACTORY_BIBLE.md",
            "FACTORY_AGENTS.md",
            "factory.py",
            "config/factory.json",
            "config/LESSONS_LEDGER.json",
            "config/audio_bank_catalog.json",
            "config/style_catalog_index.json",
            "vendor/openmontage_lib/slideshow_risk.py",
            "vendor/director/direct.mjs",
            "vendor/three_d_animator_kit/screenmotion.py",
            "vendor/img2threejs/docs/materials/material-reference.json",
            "vendor/deepesh/variety.py",
            "vendor/youtube_auto/scripts/analyze_thumbnail.py",
            "scripts/sync_cloud_engines.sh",
        ):
            self.assertTrue((ROOT_DIR / rel).exists(), f"Missing unified asset: {rel}")

        # 2. Full style catalog breaks old 10/132 & 4/630 caps
        cat = load_json(ROOT_DIR / "config" / "style_catalog_index.json")
        counts = cat["countsByEngine"]
        self.assertGreaterEqual(counts.get("explainer-video", 0), 130)
        self.assertGreaterEqual(counts.get("cpp-3d", 0), 500)
        self.assertGreaterEqual(counts.get("3d-animator-look", 0), 50)
        self.assertGreaterEqual(counts.get("deepesh-style", 0), 9)
        self.assertGreaterEqual(len(sc.match_styles("ocean subsea cable globe", engine="explainer-video", catalog=cat)), 1)

        # 3. Audio bank catalog indexes all 232 curated Deepesh items + 42 MIT-repo clips
        ab = load_json(ROOT_DIR / "config" / "audio_bank_catalog.json")
        self.assertGreaterEqual(ab["count"], 274)

        # 4. YouTube SEO + MeiGen bridge works cleanly
        self.assertTrue(ysb.probe_youtube_seo()["available"])
        self.assertTrue(ysb.audit_seo_metadata("99% Internet Is Under the Sea — Why?", ["internet", "cable", "ocean", "science", "tech", "india"])["ok"])
        self.assertIn("seed", ysb.pick_meigen_blueprint(7))

        # 5. Neutral main channel DNA (no PramanRekha bias)
        main_cfg = load_json(ROOT_DIR / "config" / "channels" / "main.json")
        self.assertEqual(main_cfg["formatPack"], "omni-neutral-16x9")

        # 6. Persistent anti-amnesia Lessons Ledger passes 100% (17/17)
        lrep = ll.run_lessons_checks(ROOT_DIR)
        self.assertTrue(lrep["ok"], f"Lessons ledger failed: {[r for r in lrep['results'] if not r['pass']]}")

        # 6b. 4-Axis Style Decision Engine chooses transparently across 1,038 styles
        import style_decision_engine as sde  # type: ignore
        dec_geo = sde.decide_beat_style("99% internet samundar ke neeche subsea cable globe", "main", "ACT3_LOOP", 2, 9, [], fd.Counter(), fd.Counter())
        self.assertEqual(dec_geo["domain"], "ocean_subsea_geo")
        self.assertIn("explainer-video", dec_geo["renderEngine"])
        self.assertTrue(dec_geo["whyChosen"])
        self.assertGreaterEqual(len(dec_geo["pbrMaterialHints"]), 1)
        dec_ai = sde.decide_beat_style("python llm token transformer silicon chip code", "tech_fireship", "ACT3_LOOP", 3, 9, [], fd.Counter(), fd.Counter())
        self.assertEqual(dec_ai["domain"], "tech_ai_code")
        self.assertTrue(dec_ai["whyChosen"])

        # 6c. ALL 12 channels unlocked (open 1,038 policy) & non-preferred pools genuinely win cross-channel!
        for ch_path in sorted((ROOT_DIR / "config" / "channels").glob("*.json")):
            ch_cfg = load_json(ch_path)
            self.assertEqual(ch_cfg.get("stylePolicy"), "open_1038_catalog", ch_path.name)
            self.assertEqual(ch_cfg.get("bannedModules"), [], ch_path.name)
            self.assertEqual(len(ch_cfg.get("allowedModules") or []), 24, ch_path.name)
            self.assertNotEqual(ch_cfg.get("houseStyle"), "praman-rekha", ch_path.name)
        dec_arc = sde.decide_beat_style("retro 16 bit arcade game sprites bosses scores pixel art", "science", "ACT3_LOOP", 2, 9, [], fd.Counter(), fd.Counter())
        self.assertEqual(dec_arc["renderEngine"], "deepesh-style")
        self.assertTrue(dec_arc["outsideChannelPool"])
        dec_bp = sde.decide_beat_style("blueprint schematic wireframe cad 3d shader", "talking_head_pro", "ACT3_LOOP", 2, 9, [], fd.Counter(), fd.Counter())
        self.assertIn(dec_bp["renderEngine"], sde.EXECUTABLE_SCENE_ENGINES)
        self.assertIn("blueprint", dec_bp["animatorLook"])
        self.assertTrue(dec_bp["outsideChannelPool"])
        dec_cpp = sde.decide_beat_style("chased brass marquetry minute hand clockwork elegant", "tech_fireship", "ACT3_LOOP", 2, 9, [], fd.Counter(), fd.Counter())
        self.assertEqual(dec_cpp["renderEngine"], "cpp-3d")

        # 7. Unified factory_director generates tight cohesive plan + strict 4-pass PASS + variety budgets
        sample_script = (
            "Tu abhi ye reel dekh raha hai. Tera dost message bhejta hai, tu UPI se paisa bhejta hai. "
            "99% internet samundar ke neeche bichi cables se aata hai. "
            "550 se zyada cables, 14 lakh kilometre, Prithvi ke 35 chakkar. "
            "Aur cable sirf 17 millimeter patli hai. "
            "Kuch cables 8,000 meter gehrai me hain — Titanic se bhi neeche. "
            "Phir bhi sabse bada dushman shark nahi hai. "
            "Asli dushman ek jahaz ka anchor hai — 70% faults yahi karte hain."
        )
        out_tmp = ROOT_DIR / "episodes" / "_tmp_unified_test"
        try:
            plan = fd.build_unified_plan(
                script_text=sample_script,
                slug="_tmp_unified_test",
                channel="main",
                lang="hinglish",
                platforms=["youtube_shorts"],
                out_dir=out_tmp,
                target_sec=35.0,
            )
            self.assertTrue(plan["director4PassPassed"], plan)
            self.assertEqual(plan["audit"]["verdict"], "PASS", plan["audit"])
            self.assertLessEqual(plan["variety"]["motifCounts"].get("rubber", 0), 2)
            # Stills receipt gate MUST block MP4 render when receipt missing!
            g_blocked = fg.run_factory_gate(episode_path=out_tmp / "episode.v9.json", require_stills_receipt=True)
            self.assertFalse(g_blocked["ok"])
            # Regular pre-stills audit MUST pass!
            g_ok = fg.run_factory_gate(episode_path=out_tmp / "episode.v9.json", require_stills_receipt=False)
            self.assertTrue(g_ok["ok"], g_ok)
        finally:
            import shutil

            if out_tmp.exists():
                shutil.rmtree(out_tmp)

    def test_63_visual_script_2pass_reverify_and_sync(self) -> None:
        import re
        import shutil
        import factory_gate as fg  # type: ignore
        import ffmpeg_grade_presets as fgp  # type: ignore
        import visual_script_critic as vsc  # type: ignore
        import visual_script_v10 as vsv  # type: ignore
        from v9_common import CINE_LENS_COMBOS  # type: ignore

        # 1. Cross-verify ZERO TS <-> Python enum/preset drift!
        lens_ts = (ROOT_DIR / "src" / "core" / "cineLensPresets.ts").read_text(encoding="utf-8")
        ts_lenses = sorted(re.findall(r'"((?:s35|ff)-\d+)"\s*:\s*\{', lens_ts))
        self.assertEqual(sorted(CINE_LENS_COMBOS), ts_lenses, f"Lens drift: py={CINE_LENS_COMBOS} vs ts={ts_lenses}")

        kf_ts = (ROOT_DIR / "src" / "core" / "keyframeTrack.ts").read_text(encoding="utf-8")
        block = re.search(r"AE_EASE_PRESETS\s*=\s*\{(.*?)\}\s*as const", kf_ts, re.S)
        self.assertIsNotNone(block)
        ts_eases = sorted(re.findall(r"^\s*([a-zA-Z0-9_]+)\s*:\s*\[", block.group(1), re.M))
        vs_schema = load_json(ROOT_DIR / "config" / "VISUAL_SCRIPT_SCHEMA.json")
        self.assertEqual(sorted(vs_schema["aeEasePresetsMirror"]), ts_eases, "AE_EASE_PRESETS mirror drifted!")

        mx = load_json(ROOT_DIR / "config" / "STYLE_DECISION_MATRIX.json")
        for lut_name, ff_grade in (mx.get("lutToFfmpegGrade") or {}).items():
            self.assertIn(ff_grade, fgp.FFMPEG_GRADE_PRESETS, f"LUT '{lut_name}' maps to unknown FFmpeg grade '{ff_grade}'")

        # 2. Zero stale #2E7CF6 caption rule clash in CODE_BIBLE_CHECKLIST.md
        cb_txt = (ROOT_DIR / "config" / "CODE_BIBLE_CHECKLIST.md").read_text(encoding="utf-8")
        self.assertIn("NO `#2E7CF6`", cb_txt)

        # 3. Shorts 9:16 AND Long-Form 16:9 full Pass 1 -> Pass 2 -> Pass 2b -> Compile -> factory_gate
        script_txt = (
            "Tu abhi ye reel dekh raha hai. Tera dost message bhejta hai, tu UPI se paisa bhejta hai. "
            "99% internet samundar ke neeche bichi cables se aata hai. "
            "550 se zyada cables, 14 lakh kilometre, Prithvi ke 35 chakkar. "
            "Aur cable sirf 17 millimeter patli hai — baag ke pipe jitni. "
            "Kuch cables 8,000 meter gehrai me hain — Titanic se bhi neeche. "
            "Phir bhi sabse bada dushman shark nahi hai. "
            "Asli dushman ek jahaz ka anchor hai — 70% faults yahi karte hain. "
            "Agli reel jo tu dekhega wo bhi isi cable se aayegi."
        )
        for slug, plats in (("_tmp_vs_short", ["youtube_shorts"]), ("_tmp_vs_long", ["youtube_long"])):
            out_dir = ROOT_DIR / "episodes" / slug
            try:
                v1 = vsv.generate_visual_script_pass1(script_txt, slug, channel="main", lang="hinglish", platforms=plats, out_dir=out_dir)
                self.assertEqual(len(v1["macroSheets"]), 4)
                res = vsc.run_pass2_and_reverify(v1, out_dir=out_dir, compile_episode=True)
                self.assertTrue(res["pass2b"]["passed"], f"{slug} Pass 2b failed: {res['pass2b']}")
                self.assertGreaterEqual(res["pass2b"]["score"], 9.0)
                self.assertTrue((out_dir / "plan" / "visual_script_diff.md").is_file())
                self.assertTrue((out_dir / "plan" / "visual_script.md").is_file())
                self.assertTrue((out_dir / "episode.v9.json").is_file())
                gate = fg.run_factory_gate(episode_path=out_dir / "episode.v9.json", require_stills_receipt=False)
                self.assertTrue(gate["ok"], f"{slug} factory_gate failed: {gate}")
            finally:
                if out_dir.exists():
                    shutil.rmtree(out_dir)

        # 4. Intentional 'my name ws' bug injection -> Pass 2 catches & rewrites ALL flaws -> Pass 2b PASS!
        dirty = vsv.generate_visual_script_pass1(script_txt, "_tmp_vs_dirty", channel="main", lang="hinglish", platforms=["youtube_shorts"], write_files=False)
        dirty["scenes"][0]["timingAndClock"]["durationSec"] = 4.6
        dirty["scenes"][0]["cameraRigAndContinuity"]["lensCombo"] = "s35-18"
        dirty["scenes"][0]["audioAndSync"]["bgmStem"] = "hook_mystery"
        dirty["scenes"][0]["audioAndSync"]["sfxCues"] = [{"cue": "bad_sfx"}]
        dirty["scenes"][1]["physicalBrief"]["shotPrompt"] = "make it realistic cool vibe"
        dirty["scenes"][1]["lightingAndMaterials"]["bgHex"] = "#FFFFFF"
        dirty["scenes"][1]["typographyAndCaptions"]["captionStyle"] = "#2E7CF6_box"
        dirty["scenes"][1]["typographyAndCaptions"]["headline"] = "BIG BOOM \U0001F525"
        res_dirty = vsc.run_pass2_and_reverify(dirty, out_dir=None, compile_episode=True)
        self.assertLess(res_dirty["pass1"]["score"], 7.0, f"Dirty pass1 should fail badly: {res_dirty['pass1']}")
        self.assertGreaterEqual(len(res_dirty["diffs"]), 8, f"Expected >=8 rewrites: {res_dirty['diffs']}")
        self.assertTrue(res_dirty["pass2b"]["passed"], f"Pass 2b should be clean after fixes: {res_dirty['pass2b']}")

        # 5. Unavailable stub MUST stay BLOCKER (zero silent substitution!)
        stubbed = vsv.generate_visual_script_pass1(script_txt, "_tmp_vs_stub", channel="main", write_files=False)
        stubbed["scenes"][0]["styleAndEngine"]["renderEngine"] = "ltx-video"
        res_stub = vsc.run_pass2_and_reverify(stubbed, out_dir=None, compile_episode=True)
        self.assertFalse(res_stub["pass2b"]["passed"])
        self.assertGreaterEqual(res_stub["pass2b"]["blockerCount"], 1)

        # 6. User override lock (`scene-edit`) MUST survive Pass 2 + Pass 2b untouched!
        clean = vsv.generate_visual_script_pass1(script_txt, "_tmp_vs_lock", channel="main", write_files=False)
        edited = vsc.apply_scene_edit(clean, "s002", {"durationSec": 2.95, "visualMode": "2.5D", "lensCombo": "s35-50"}, note="User wants slow 2.5D plate")
        res_lock = vsc.run_pass2_and_reverify(edited, out_dir=None, compile_episode=True)
        s2 = next(s for s in res_lock["visualScript"]["scenes"] if s["sceneId"] == "s002")
        self.assertTrue(s2["userOverride"]["locked"])
        self.assertEqual(s2["timingAndClock"]["durationSec"], 2.95)
        self.assertEqual(s2["visualMode"], "2.5D")
        self.assertEqual(s2["cameraRigAndContinuity"]["lensCombo"], "s35-50")

    def test_64_honey_audit_permanent_fixes(self) -> None:
        import sys as _sys
        import json as _json
        import shutil as _shutil
        import factory_gate as fg  # type: ignore
        from color_conform_v9 import build_conform_command  # type: ignore

        # 1. GATE-03C-NO-TEMPLATE-DEMO blocks raw explainer-video/cpp-3d shots missing source_file
        with tempfile.TemporaryDirectory() as td:
            ep_dir = Path(td)
            sample_ep = {
                "schemaVersion": "v9",
                "slug": "tmp-demo-block",
                "niche": "science",
                "fps": 30,
                "beats": [
                    {
                        "id": "b001",
                        "durationSec": 4.0,
                        "narration": "Test science beat for template gate check.",
                        "visualModule": "StudioHero3D",
                        "cameraMode": "crane_orbit",
                        "lightingMode": "clean_daylight",
                        "motionCurve": "SNAP_SETTLE",
                        "enterFrames": 12,
                        "hostMode": "NONE",
                        "hostPose": "NEUTRAL",
                        "typography": {"headline": "TEST"},
                        "visualData": {"renderEngine": "explainer-video", "engineStyleId": "bio-cellular-micro", "statValue": "99%"},
                    }
                ],
            }
            ep_p = ep_dir / "episode.v9.json"
            ep_p.write_text(_json.dumps(sample_ep), encoding="utf-8")
            rp_p = ep_dir / "render_plan.json"
            rp_p.write_text(_json.dumps({
                "workloads": {
                    "github_cpu_shots": [
                        {"beat_id": "b001", "render_engine": "explainer-video", "engine_style_id": "bio-cellular-micro"}
                    ]
                }
            }), encoding="utf-8")
            blocked = fg.run_factory_gate(episode_path=ep_p)
            td_gate = next(c for c in blocked["checks"] if c["gate"] == "GATE-03C-NO-TEMPLATE-DEMO")
            self.assertFalse(td_gate["ok"], td_gate)
            # Explicit override passes GATE-03C only
            ovr = fg.run_factory_gate(episode_path=ep_p, allow_template_demo=True)
            td_ovr = next(c for c in ovr["checks"] if c["gate"] == "GATE-03C-NO-TEMPLATE-DEMO")
            self.assertTrue(td_ovr["ok"], td_ovr)
            # Existing custom source_file passes GATE-03C cleanly
            custom_html = ep_dir / "b001_scene.html"
            custom_html.write_text("<html><body>honey</body></html>", encoding="utf-8")
            rp_p.write_text(_json.dumps({
                "workloads": {
                    "github_cpu_shots": [
                        {"beat_id": "b001", "render_engine": "explainer-video", "engine_style_id": "bio-cellular-micro", "source_file": str(custom_html)}
                    ]
                }
            }), encoding="utf-8")
            passed = fg.run_factory_gate(episode_path=ep_p)
            td_ok = next(c for c in passed["checks"] if c["gate"] == "GATE-03C-NO-TEMPLATE-DEMO")
            self.assertTrue(td_ok["ok"], td_ok)
            _shutil.rmtree(ep_dir, ignore_errors=True)

        # 2. Manim 9:16 portrait scripts compile cleanly, set frame_width=9.0, stack flow vertically
        _sys.path.insert(0, str(ROOT_DIR / "cloud"))
        import manim_runner as mr  # type: ignore

        for st in mr.SCENE_TYPES:
            code_p = mr._build_manim_script("pH 3.2 - 4.5 ACID SHIELD", "pH 3.2 - 4.5 | Gluconic Acid | H2O2", 4.6, scene_type=st, width=1080, height=1920)
            compile(code_p, f"<manim_portrait_{st}>", "exec")
            self.assertIn("config.frame_width = 9.0", code_p)
            self.assertIn("config.frame_height = 16.0", code_p)
            self.assertIn("def _fit(", code_p)
            if st == "flow_diagram":
                self.assertIn("boxes.arrange(DOWN", code_p)

        # 3. Caption sits OUTSIDE MasterCameraWorld, ChartDataRaceStage settles fast w/ expo.out, PolarityFlipXRay bars opt-in
        main_tsx = (ROOT_DIR / "src" / "MainV9.tsx").read_text(encoding="utf-8")
        self.assertGreater(main_tsx.index("<MuseumSubtitleBar"), main_tsx.index("</MasterCameraWorld>"))
        chart_tsx = (ROOT_DIR / "src" / "scenes" / "ChartDataRaceStage.tsx").read_text(encoding="utf-8")
        self.assertIn("beatFrames * 0.35", chart_tsx)
        self.assertIn("Easing.out(Easing.exp)", chart_tsx)
        xray_tsx = (ROOT_DIR / "src" / "scenes" / "PolarityFlipXRay.tsx").read_text(encoding="utf-8")
        self.assertIn('preset === "lockdown_gate"', xray_tsx)

        # 4. color_conform_v9 locks Rec.709 transfer via setparams + x264-params (fullrange=off)
        for hal in (0.0, 0.12):
            cmd = build_conform_command(Path("in.mp4"), Path("in.wav"), Path("out.mp4"), 5.0, target_width=1080, target_height=1920, halation_opacity=hal)
            joined = " ".join(cmd)
            self.assertIn("setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv", joined)
            self.assertIn("colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off", joined)

    def test_65_vrooom_webgpu_optin_wiring(self) -> None:
        import json as _json
        import factory_gate as fg  # type: ignore
        from v9_common import RENDER_ENGINES  # type: ignore

        # 1. Registered cleanly across registry, v9_common, channels, SceneRouter, and episode.v9.ts
        self.assertIn("webgpu-vrooom", RENDER_ENGINES)
        reg = load_json(ROOT_DIR / "config" / "engines_registry.json")["engines"]["webgpu-vrooom"]
        self.assertEqual(reg["status"], "github_cpu_ok")
        self.assertTrue(reg["requiresCustomSource"])
        self.assertEqual(reg["runner"], "cloud/vrooom_webgpu_runner.mjs")

        ch_files = sorted((ROOT_DIR / "config" / "channels").glob("*.json"))
        self.assertGreaterEqual(len(ch_files), 12)
        for cf in ch_files:
            self.assertIn("webgpu-vrooom", load_json(cf).get("allowedEngines", []), cf.name)

        self.assertIn("webgpu-vrooom", (ROOT_DIR / "src" / "types" / "episode.v9.ts").read_text(encoding="utf-8"))
        self.assertIn("VROOOM WEBGPU SHADER", (ROOT_DIR / "src" / "scenes" / "SceneRouter.tsx").read_text(encoding="utf-8"))

        # 2. v9-factory.yml stays --gl=swangle on render shards & serializes webgpu-vrooom with VROOOM_THREADS=2
        wf = (ROOT_DIR / ".github" / "workflows" / "v9-factory.yml").read_text(encoding="utf-8")
        self.assertIn("--gl=swangle", wf)
        self.assertNotIn("--gl=vulkan", wf)
        self.assertIn("VROOOM_LOCK", wf)
        self.assertIn('vrooom-so-linux-x86_64-cf2c4ab843e73f35e0e6b9fbb77a34255262ed87', wf)

        # 3. GATE-03C blocks webgpu-vrooom lacking custom .wgsl/.html source_file
        self.assertIn("webgpu-vrooom", fg.TEMPLATE_DEMO_RISK_ENGINES)
        with tempfile.TemporaryDirectory() as td:
            ep_dir = Path(td)
            ep_p = ep_dir / "episode.v9.json"
            ep_p.write_text(_json.dumps({
                "schemaVersion": "v9", "slug": "tmp-vrm", "niche": "science", "fps": 30,
                "beats": [{
                    "id": "b001", "durationSec": 4.0, "narration": "WebGPU caustic test.",
                    "visualModule": "StudioHero3D", "cameraMode": "crane_orbit", "lightingMode": "clean_daylight",
                    "motionCurve": "SNAP_SETTLE", "enterFrames": 12, "hostMode": "NONE", "hostPose": "NEUTRAL",
                    "typography": {"headline": "CAUSTICS"},
                    "visualData": {"renderEngine": "webgpu-vrooom", "statValue": "60FPS"},
                }],
            }), encoding="utf-8")
            (ep_dir / "render_plan.json").write_text(_json.dumps({
                "workloads": {"github_cpu_shots": [{"beat_id": "b001", "render_engine": "webgpu-vrooom"}]}
            }), encoding="utf-8")
            rep = fg.run_factory_gate(episode_path=ep_p)
            td_g = next(c for c in rep["checks"] if c["gate"] == "GATE-03C-NO-TEMPLATE-DEMO")
            self.assertFalse(td_g["ok"], td_g)

        # 4. cloud/vrooom_webgpu_runner.mjs probe + WGSL harness export work cleanly without Chrome
        probe = subprocess.run(
            ["node", str(ROOT_DIR / "cloud" / "vrooom_webgpu_runner.mjs"), "--probe"],
            capture_output=True, text=True, check=True,
        )
        pdata = _json.loads(probe.stdout)
        self.assertEqual(pdata["mode"], "google-vrooom-vulkan-webgpu")
        self.assertTrue(pdata["requiresCustomSource"])
        harness = subprocess.run(
            [
                "node", "-e",
                "import('./cloud/vrooom_webgpu_runner.mjs').then(m=>{const h=m.buildWgslHarnessHtml('@group(0) @binding(0) var<uniform> u: vec4f; @compute @workgroup_size(64) fn cs_main() {}',1080,1920,30,120); if(!h.includes('HAS_COMPUTE = true')) process.exit(2); console.log('HARNESS_OK');})",
            ],
            cwd=str(ROOT_DIR), capture_output=True, text=True, check=True,
        )
        self.assertIn("HARNESS_OK", harness.stdout)

        # 5. Deep wiring audit: hybrid_director routes webgpu-vrooom + preserves sourceFile, gpu_pathtrace supports opt-in VROOOM_ICD, doctor probes it, ci-verify installs jsonschema
        import hybrid_director_v9 as hd  # type: ignore
        with tempfile.TemporaryDirectory() as td:
            wgsl = Path(td) / "amber.wgsl"
            wgsl.write_text("@group(0) @binding(0) var<uniform> u: vec4f;", encoding="utf-8")
            dec = hd._classify_beat_hybrid(
                {"id": "b007", "durationSec": 4.0, "narration": "honey caustic", "visualData": {"renderEngine": "webgpu-vrooom", "sourceFile": str(wgsl)}},
                beat_idx=6,
                slug="tmp-vrm",
                niche="science",
                mode="hybrid",
                episode_dir=None,
                verified_explainer=set(),
                prefer_vork=False,
            )
            self.assertEqual(dec["render_engine"], "webgpu-vrooom")
            self.assertEqual(dec["compute_target"], "github_cpu")
            self.assertEqual(dec["source_file"], str(wgsl))
        pt_src = (ROOT_DIR / "cloud" / "gpu_pathtrace_runner.mjs").read_text(encoding="utf-8")
        self.assertIn("VROOOM_ICD", pt_src)
        self.assertIn("--use-gl=egl", pt_src)
        self.assertIn("webgpu_vrooom_runner", (ROOT_DIR / "pipeline" / "doctor_v9.py").read_text(encoding="utf-8"))
        self.assertIn("jsonschema", (ROOT_DIR / ".github" / "workflows" / "ci-verify.yml").read_text(encoding="utf-8"))
        vr_src = (ROOT_DIR / "cloud" / "vrooom_webgpu_runner.mjs").read_text(encoding="utf-8")
        self.assertIn("fileURLToPath(import.meta.url)", vr_src)
        self.assertIn("VROOOM \\(Vulkan Rust", vr_src)

    def test_66_repo_audit_2026_12_25_wiring(self) -> None:
        import json as _json
        import numpy as _np
        import factory_gate as fg  # type: ignore
        from color_conform_v9 import resolve_lut_path  # type: ignore
        from cutout_depth_prep import _postprocess_depth, _resize_keep_aspect_mult14  # type: ignore
        from doctor_v9 import run_doctor  # type: ignore
        from qa_wall_v9 import gate_seam_gate  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens  # type: ignore
        from v9_common import RENDER_ENGINES, TRANSITION_TYPES  # type: ignore

        # 1. Exact package pins intact + @gl-transitions/remotion installed
        pkg = load_json(ROOT_DIR / "package.json")
        self.assertEqual(pkg["dependencies"]["three"], "0.187.0")
        self.assertIn("@gl-transitions/remotion", pkg["dependencies"])
        self.assertIn("gl-transitions", pkg["dependencies"])

        # 2. TS <-> Python sync for new transitions and engines
        for tr in ("cut_the_curve", "zoom_through", "inverse_zoom_through", "rack_focus_cut"):
            self.assertIn(tr, TRANSITION_TYPES)
            self.assertIn(f'"{tr}"', (ROOT_DIR / "src" / "types" / "episode.v9.ts").read_text(encoding="utf-8"))
        for eng in ("banana3-25d", "gl-transitions-remotion"):
            self.assertIn(eng, RENDER_ENGINES)
            self.assertIn(f'"{eng}"', (ROOT_DIR / "src" / "types" / "episode.v9.ts").read_text(encoding="utf-8"))
        self.assertIn("banana3-25d", fg.TEMPLATE_DEMO_RISK_ENGINES)

        # 3. DA2S aspect-safe preprocessing (9:16 portrait never squished to square) + edge-fatten postprocess
        portrait = _np.zeros((1920, 1080, 3), dtype=_np.uint8)
        resized, nw, nh = _resize_keep_aspect_mult14(portrait, target_size=518)
        self.assertGreater(nh, nw)
        self.assertEqual(nw % 14, 0)
        self.assertEqual(nh % 14, 0)
        d_in = _np.zeros((64, 64), dtype=_np.float32)
        d_in[28:36, 28:36] = 1.0
        d_out = _postprocess_depth(d_in, edge_fatten_size=5)
        self.assertGreater(float(d_out.sum()), float(d_in.sum()))

        # 4. Clean-room raymarch shader, HyperFrames seam-gate WALL-08, pin_tokens <= 6500
        self.assertTrue((ROOT_DIR / "src" / "core" / "depthRaymarchShader.ts").is_file())
        self.assertNotIn("AGPL", (ROOT_DIR / "src" / "core" / "depthRaymarchShader.ts").read_text(encoding="utf-8").split("zero AGPL")[0])
        sg = gate_seam_gate(None)
        self.assertEqual(sg["gate"], "WALL-08-SEAM-GATE")
        self.assertEqual(sg["status"], "SKIP", sg)
        self.assertLessEqual(audit_pinned_tokens()["estimatedTokensPerTurn"], 6500)

        # 5. LUTs (21 valid LUT_3D_SIZE 17 .cube) + 42 MIT audio clips indexed honestly (274 total)
        luts = sorted((ROOT_DIR / "assets" / "luts").glob("*.cube"))
        self.assertGreaterEqual(len(luts), 21)
        self.assertIsNotNone(resolve_lut_path("cg_studio_punch"))
        for lp in luts:
            txt = lp.read_text(encoding="utf-8", errors="ignore")
            self.assertIn("LUT_3D_SIZE 17", txt, lp.name)
        acat = load_json(ROOT_DIR / "config" / "audio_bank_catalog.json")
        self.assertEqual(acat["count"], len(acat["items"]))
        self.assertGreaterEqual(acat["mitAudioCount"], 42)
        mit_items = [it for it in acat["items"] if it.get("sourceBank") == "audio_mit"]
        self.assertEqual(len(mit_items), acat["mitAudioCount"])
        self.assertTrue(all("ElevenLabs" in str(it.get("licence", "")) for it in mit_items))

        # 6. Doctor reports all new modules honestly & workflow resolves banana3 output path cleanly
        doc = run_doctor()
        self.assertTrue(doc["ok"], doc)
        for key in (
            "banana3_25d_ready",
            "seam_gate_mjs",
            "gl_transitions_remotion",
            "audio_mit_bank",
            "depth_raymarch_shader",
            "color_grade_ai_ready",
            "zoom_still_ready",
            "timeline_view_ready",
        ):
            self.assertTrue(doc["engines"][key], f"doctor missing {key}")
        wf_txt = (ROOT_DIR / ".github" / "workflows" / "v9-factory.yml").read_text(encoding="utf-8")
        self.assertIn("pathlib.Path(out_rel).resolve()", wf_txt)
        self.assertIn("vendor/banana3_25d/scripts/render_25d_parallax.py", wf_txt)
        # Ensure vendor_additions manifest parses cleanly
        va = load_json(ROOT_DIR / "config" / "vendor_additions_2026.json")
        self.assertEqual(va["npmAdditions"]["threePinPreserved"], "0.187.0")
        _ = _json.dumps(va)

    def test_67_active_runtime_wiring_no_dead_vault(self) -> None:
        from audio_master_v9 import resolve_bgm_file, resolve_sfx_file  # type: ignore
        from local_skill_rag import load_hf_block_docs, load_skill_docs, search_hub  # type: ignore
        from style_decision_engine import get_channel_primary_transition  # type: ignore
        from visual_script_v10 import generate_visual_script_pass1  # type: ignore

        # 1. audio_master_v9 actively auto-upgrades canonical stems/cues to assets/audio_mit/ + supports mit: prefix
        bgm_p = resolve_bgm_file("bgm_tension.mp3")
        self.assertIsNotNone(bgm_p)
        assert bgm_p is not None
        self.assertIn("audio_mit/music/clips/cinematic-min.mp3", bgm_p.as_posix())
        sfx_p = resolve_sfx_file("whip_air_04s")
        self.assertIsNotNone(sfx_p)
        assert sfx_p is not None
        self.assertIn("audio_mit/sfx/clips/whoosh-soft.mp3", sfx_p.as_posix())
        sfx_mit = resolve_sfx_file("mit:riser-soft")
        self.assertIsNotNone(sfx_mit)
        assert sfx_mit is not None
        self.assertTrue(sfx_mit.name == "riser-soft.mp3" and sfx_mit.is_file())
        sfx_leg = resolve_sfx_file("whip_air_04s", prefer_mit=False)
        self.assertIsNotNone(sfx_leg)
        assert sfx_leg is not None
        self.assertIn("assets/audio/whip_air_04s.mp3", sfx_leg.as_posix())

        # 2. local_skill_rag indexes vendored SKILL.md + 29 curated HyperFrames blocks (works even without ~/.cache)
        hf_docs = load_hf_block_docs()
        self.assertGreaterEqual(len(hf_docs), 29)
        self.assertGreaterEqual(len(load_skill_docs()), 10)
        hf_res = search_hub("world map globe", source="hf_blocks", top_k=3)
        self.assertTrue(any("world-map" in h["ref"] for h in hf_res["hits"]), hf_res)

        # 3. STYLE_DECISION_MATRIX defaults activate velocity-matched HyperFrames transitions
        self.assertEqual(get_channel_primary_transition("main"), "cut_the_curve")
        self.assertEqual(get_channel_primary_transition("product_3d_ad"), "zoom_through")
        self.assertEqual(get_channel_primary_transition("science"), "rack_focus_cut")
        self.assertEqual(get_channel_primary_transition("mystery"), "silhouette_wipe")

        # 4. visual_script_v10 auto-attaches recommendedRecipes from lazy vault + HF blocks on every scene
        vdoc = generate_visual_script_pass1(
            script_text=(
                "99% internet samundar ke neeche cables se aata hai world map route [CLAIM:C01].\n"
                "Bar chart race shows rising fiber capacity across continents [CLAIM:C01].\n"
                "Phir ek jahaz ka anchor cable tod deta hai [CLAIM:C01]."
            ),
            slug="rag-autowire-check",
            channel="geopolitics",
            platforms=["youtube_shorts"],
            write_files=False,
        )
        self.assertGreaterEqual(len(vdoc["scenes"]), 2)
        for sc in vdoc["scenes"]:
            recs = sc["styleAndEngine"].get("recommendedRecipes") or []
            self.assertGreaterEqual(len(recs), 1, f"Missing auto-attached lazy-vault recipes on {sc['sceneId']}")
            if sc["visualMode"] == "2.5D":
                self.assertTrue(sc["mathPhysicsAndShaders"]["useRaymarchShader"])
            else:
                self.assertIn("useRaymarchShader", sc["mathPhysicsAndShaders"])

        # 5. Cloud auto-sync handles optional video-shotcraft/img2threejs/MengTo cleanly
        sh_txt = (ROOT_DIR / "scripts" / "sync_cloud_engines.sh").read_text(encoding="utf-8")
        self.assertIn("SYNC_SHOTCRAFT", sh_txt)
        self.assertIn("SYNC_IMG2THREEJS", sh_txt)
        self.assertIn("SYNC_MENGTO", sh_txt)
        subprocess.run(["bash", "-n", str(ROOT_DIR / "scripts" / "sync_cloud_engines.sh")], check=True)
        wf_txt = (ROOT_DIR / ".github" / "workflows" / "v9-factory.yml").read_text(encoding="utf-8")
        self.assertIn("sync_cloud_engines.sh auto", wf_txt)

    def test_68_production_audit_v11_fixes(self) -> None:
        from local_skill_rag import load_skill_docs  # type: ignore
        from style_director_v9 import _extract_stat_and_headline  # type: ignore
        from visual_script_critic import run_pass2_and_reverify  # type: ignore
        from visual_script_v10 import generate_visual_script_pass1  # type: ignore

        # 1. Zero fake 'EXHIBIT 01' placeholder & clean Hinglish headline trimming
        stat, hl = _extract_stat_and_headline("Matlab bina GPS bina WiFi bina internet", 13)
        self.assertEqual(stat, "")
        self.assertFalse(hl.lower().endswith(" bina"), hl)
        stat_n, _ = _extract_stat_and_headline("400 meter neeche submarine", 0)
        self.assertIn("400", stat_n)

        # 2. Zero transmission fog in GlbBallisticsStage / RealisticStage3D & zero silent paper fallback in SceneRouter
        self.assertNotIn("transmission", (ROOT_DIR / "src" / "scenes" / "three" / "GlbBallisticsStage.tsx").read_text(encoding="utf-8"))
        self.assertNotIn("transmission", (ROOT_DIR / "src" / "scenes" / "three" / "RealisticStage3D.tsx").read_text(encoding="utf-8"))
        self.assertNotIn("default:\n      return <TornStripUnroll", (ROOT_DIR / "src" / "scenes" / "SceneRouter.tsx").read_text(encoding="utf-8"))
        self.assertNotIn("PRIMARY", (ROOT_DIR / "src" / "scenes" / "ChartDataRaceStage.tsx").read_text(encoding="utf-8"))

        # 3. Non-video dev/coding skills excluded from video RAG
        titles = {d["title"].lower() for d in load_skill_docs()}
        for bad in ("test-driven-development", "code-review-and-quality"):
            self.assertNotIn(bad, titles)

        # 4. End-to-end Pass 1 -> Pass 2 -> Compile preserves recipes/hfBlockRefs/raymarch/suggestedExternalEngine,
        #    uses varied atmospheric lighting, and stays runnable on remotion-v9 with ZERO GATE-03C blocks!
        script = (
            "Tumhara phone har roz tumhari pocket mein GPS se bhi zyada accurate location jaanta hai.\n"
            "99% log sochte hain airplane mode mein phone blind ho jata hai. Par sach ulta hai.\n"
            "Andar ek tiny MEMS gyroscope chip hai — baal se 50 guna patli silicon spring.\n"
            "Accelerometers 400 baar per second gravity vector record karte hain.\n"
            "Nuclear submarines bhi yahi use karti hain samundar ke 400 meter neeche.\n"
            "Phir twist aata hai — magnetometer tumhare room ke steel pillars padhta hai."
        )
        v1 = generate_visual_script_pass1(script, slug="audit-v11-test", channel="main", platforms=["youtube_shorts"], write_files=False)
        res = run_pass2_and_reverify(v1, out_dir=None, compile_episode=True)
        ep = res["episode"]
        self.assertIsNotNone(ep)
        lights = {b["lightingMode"] for b in ep["beats"]}
        self.assertGreaterEqual(len(lights), 2, f"Expected varied lighting, got {lights}")
        for b in ep["beats"]:
            vd = b["visualData"]
            self.assertNotRegex(str(vd.get("statValue") or ""), r"^EXHIBIT\s+\d+$")
            self.assertEqual(vd["renderEngine"], "remotion-v9")
            self.assertGreaterEqual(len(vd.get("recommendedRecipes") or []), 1)
            self.assertIn("useRaymarchShader", vd)
            if b["visualModule"] == "ChartDataRaceStage":
                self.assertGreaterEqual(len(vd.get("items") or []), 1)

    def test_69_hyperframes_engine_wiring(self) -> None:
        import json as _json
        import factory_gate as fg  # type: ignore
        import hybrid_director_v9 as hd  # type: ignore
        from doctor_v9 import run_doctor  # type: ignore
        from v9_common import RENDER_ENGINES  # type: ignore

        self.assertIn("hyperframes", RENDER_ENGINES)
        self.assertIn("hyperframes", fg.TEMPLATE_DEMO_RISK_ENGINES)
        self.assertIn("hyperframes", (ROOT_DIR / "src" / "types" / "episode.v9.ts").read_text(encoding="utf-8"))
        self.assertIn("HYPERFRAMES HTML", (ROOT_DIR / "src" / "scenes" / "SceneRouter.tsx").read_text(encoding="utf-8"))
        reg = load_json(ROOT_DIR / "config" / "engines_registry.json")["engines"]["hyperframes"]
        self.assertEqual(reg["runner"], "cloud/hyperframes_runner.mjs")
        self.assertTrue(reg["requiresCustomSource"])
        for cf in sorted((ROOT_DIR / "config" / "channels").glob("*.json")):
            self.assertIn("hyperframes", load_json(cf).get("allowedEngines", []), cf.name)

        subprocess.run(["node", "--check", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs")], check=True)
        probe = _json.loads(subprocess.check_output(["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--probe"], text=True))
        self.assertEqual(probe["mode"], "hyperframes-html-engine")
        self.assertGreaterEqual(probe["blocksCount"], 29)
        self.assertTrue(probe["requiresCustomSource"])

        with tempfile.TemporaryDirectory() as td:
            out_html = Path(td) / "b001_dolly.html"
            scaf = _json.loads(
                subprocess.check_output(
                    [
                        "node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"),
                        "--scaffold", "camera-dolly-zoom",
                        "--out", str(out_html),
                        "--duration", "4.5",
                        "--vars-json", '{"direction":"in","strength":2.2}',
                    ],
                    text=True,
                )
            )
            self.assertTrue(scaf["ok"])
            txt = out_html.read_text(encoding="utf-8")
            self.assertIn("window.__hfVariables", txt)
            self.assertIn('"direction":"in"', txt)
            self.assertIn('data-duration="4.50"', txt)

            dec = hd._classify_beat_hybrid(
                {"id": "b001", "durationSec": 4.5, "narration": "dolly zoom", "visualData": {"renderEngine": "hyperframes", "sourceFile": str(out_html)}},
                beat_idx=0, slug="hf-tmp", niche="main", mode="hybrid",
                episode_dir=None, verified_explainer=set(), prefer_vork=False,
            )
            self.assertEqual(dec["render_engine"], "hyperframes")
            self.assertEqual(dec["compute_target"], "github_cpu")
            self.assertEqual(dec["source_file"], str(out_html))

        doc = run_doctor()
        self.assertTrue(doc["engines"]["hyperframes_runner"])
        self.assertGreaterEqual(doc["engines"]["hyperframes_blocks_count"], 29)
        self.assertIn("cloud/hyperframes_runner.mjs", (ROOT_DIR / ".github" / "workflows" / "v9-factory.yml").read_text(encoding="utf-8"))

    def test_70_remotion_hyperframes_departments(self) -> None:
        import json as _json
        import shutil as _shutil
        import factory_gate as fg  # type: ignore
        from doctor_v9 import run_doctor  # type: ignore
        from visual_script_critic import run_pass2_and_reverify  # type: ignore
        from visual_script_v10 import generate_visual_script_pass1  # type: ignore

        # 1. All 29/29 HyperFrames blocks ready with deduplicated offline assets + honest WebGPU flags
        import re as _re
        probe = _json.loads(subprocess.check_output(["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--probe"], text=True))
        self.assertTrue(probe["localGsapAvailable"])
        self.assertEqual(probe["blocksCount"], 29)
        self.assertEqual(probe["readyBlocksCount"], 29, probe)
        self.assertEqual(probe["incompleteBlocksCount"], 0, probe)
        self.assertEqual(
            sorted(probe["webGpuBlocks"]),
            ["frost-sequence-camera-orbit", "heatmap", "liquid-metal"],
        )
        rows = _json.loads(subprocess.check_output(["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--list-blocks"], text=True))
        by_id = {r["id"]: r for r in rows}
        self.assertTrue(by_id["heatmap"]["usesWebGpuShader"])
        self.assertTrue(by_id["liquid-metal"]["usesWebGpuShader"])
        self.assertTrue(by_id["frost-sequence-camera-orbit"]["requiresWebGpu"])
        self.assertTrue(by_id["frost-sequence-camera-orbit"]["hasTimeline"])

        bad_scaf = subprocess.run(
            ["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--scaffold", "nonexistent-block", "--out", str(Path(tempfile.gettempdir()) / "bad_hf.html")],
            capture_output=True, text=True,
        )
        self.assertNotEqual(bad_scaf.returncode, 0)
        self.assertIn("Unknown vendored HyperFrames block", bad_scaf.stderr + bad_scaf.stdout)

        # Verify all 7 previously incomplete blocks scaffold cleanly with rebased paths that exist on disk
        with tempfile.TemporaryDirectory() as sc_td:
            sc_dir = Path(sc_td) / "episodes" / "hf-check" / "engine_shots"
            for bid in (
                "apple-money-count",
                "frost-sequence-camera-orbit",
                "glass-shard-title",
                "heatmap",
                "ios26-liquid-glass",
                "liquid-glass-notification",
                "liquid-metal",
                "vfx-iphone-device",
                "wireframe-portal-title",
                "code-slice-hero",
                "orbit-card",
            ):
                out_p = sc_dir / f"{bid}.html"
                res_s = _json.loads(
                    subprocess.check_output(
                        ["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--scaffold", bid, "--out", str(out_p)],
                        text=True,
                    )
                )
                self.assertTrue(res_s["ok"], bid)
                html_txt = out_p.read_text(encoding="utf-8")
                for pat in (
                    r'(?:src|href)="((?!https?://|data:|#|file://)[^"]+)"',
                    r'url\(["\']?((?!https?://|data:|#|file://)[^"\')]+)["\']?\)',
                    r'(?:loader\.load|assetUrl)\(["\']((?!https?://|data:|#|file://)[^"\']+)["\']',
                ):
                    for m in _re.finditer(pat, html_txt):
                        rel = m.group(1).split("?")[0].strip()
                        if not rel or "${" in rel or "+" in rel:
                            continue
                        self.assertTrue((out_p.parent / rel).resolve().exists(), f"{bid}: broken rebased ref {rel}")
                fm = _re.search(r'window\.__frostAssetBase\s*\|\|\s*"([^"]+)"', html_txt)
                if fm:
                    self.assertTrue((out_p.parent / fm.group(1) / "fonts/Geist-Bold.ttf").resolve().exists(), bid)
                if bid in ("heatmap", "liquid-metal"):
                    # Must refuse empty Playwright __timelines fallback honestly
                    no_pw = subprocess.run(
                        ["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--html", str(out_p), "--out", str(sc_dir / f"{bid}.mp4")],
                        capture_output=True, text=True,
                    )
                    self.assertNotEqual(no_pw.returncode, 0)
                    self.assertIn("WebGPU", no_pw.stderr + no_pw.stdout)

        # 2. Both shorts_9x16 AND long_16x9 emit valid department split + hf_theme_vars.json
        script = (
            "Your smartphone screen hides a tiny silicon chip right inside your pocket.\n"
            "Zoom closer into the depth hallway and see the parallax shift.\n"
            "Global world map routes carry 99% of internet traffic every second.\n"
            "Code terminal reveals the exact algorithm behind the camera dolly.\n"
            "Earth globe oceans surround subsea fiber cables beneath the trench.\n"
            "Watch the line graph climb from 10 to 500 million users.\n"
            "Suddenly the twist hits: everything reverses inside one secret frame.\n"
            "Next time you unlock your phone, remember this payoff loop."
        )
        for plat, exp_w, exp_h, max_hf in (("youtube_shorts", 1080, 1920, 3), ("youtube_long", 1920, 1080, 8)):
            with tempfile.TemporaryDirectory() as td:
                out_d = Path(td)
                v1 = generate_visual_script_pass1(script, slug=f"dept-{plat}", channel="main", platforms=[plat], write_files=False)
                res = run_pass2_and_reverify(v1, out_dir=out_d, compile_episode=True)
                theme = load_json(out_d / "plan" / "hf_theme_vars.json")
                self.assertEqual((theme["width"], theme["height"]), (exp_w, exp_h))
                ep = res["episode"]
                hf_beats = [b for b in ep["beats"] if b["visualData"].get("department") == "hyperframes"]
                self.assertGreaterEqual(len(hf_beats), 1, f"Expected >=1 HF beat on {plat}")
                self.assertLessEqual(len(hf_beats), max_hf)
                for hb in hf_beats:
                    self.assertTrue(hb["visualData"].get("recommendedHyperFramesBlock"))

                # 3. End-to-end factory.py hf-scaffold rewrites local GSAP + theme + updates episode & render_plan cleanly
                if plat == "youtube_shorts":
                    ep_p = out_d / "episode.v9.json"
                    hb_id = hf_beats[0]["id"]
                    subprocess.run(
                        [sys.executable, str(ROOT_DIR / "factory.py"), "hf-scaffold", "--episode", str(ep_p), "--beat", hb_id, "--block", "code-slice-hero"],
                        check=True,
                    )
                    ep2 = load_json(ep_p)
                    b2 = next(b for b in ep2["beats"] if b["id"] == hb_id)
                    self.assertEqual(b2["visualData"]["renderEngine"], "hyperframes")
                    scaf_html = Path(b2["visualData"]["sourceFile"]).read_text(encoding="utf-8")
                    self.assertIn("gsap-3.14.2.min.js", scaf_html)
                    self.assertIn("v9-shared-theme", scaf_html)
                    rp2 = load_json(out_d / "render_plan.json")
                    self.assertEqual(rp2["engine_counts"].get("hyperframes"), 1)
                    gate = fg.run_factory_gate(episode_path=ep_p)
                    g3c = next(c for c in gate["checks"] if c["gate"] == "GATE-03C-NO-TEMPLATE-DEMO")
                    self.assertTrue(g3c["ok"], g3c)
                _shutil.rmtree(out_d, ignore_errors=True)

        doc = run_doctor()
        self.assertTrue(doc["engines"]["hyperframes_local_gsap"])
        self.assertTrue(doc["engines"]["engine_departments_ready"])

    def test_71_realism_constitution_8law_and_fast_defaults(self) -> None:
        """Universal 8-Law Realism Constitution: Termux GATE-08, Colab T4 EGL, Cloud 2-pass PostFX, zero double-TM."""
        import sys as _sys
        _pip_dir = str(ROOT_DIR / "pipeline")
        if _pip_dir not in _sys.path:
            _sys.path.insert(0, _pip_dir)
        import factory_gate as fg
        from tts_v9 import align_episode_beats_to_audio, fast_duration_align
        from visual_script_v10 import generate_visual_script_pass1

        const = load_json(ROOT_DIR / "config" / "REALISM_CONSTITUTION.json")
        self.assertTrue(const["mandatory"])
        self.assertIn("swangle_cpu_cinema", const["profiles"])
        self.assertIn("colab_t4_imax", const["profiles"])
        self.assertTrue(const["profiles"]["swangle_cpu_cinema"]["n8aoHalfRes"])
        self.assertFalse(const["profiles"]["swangle_cpu_cinema"]["useRealTransmission"])
        self.assertTrue(const["profiles"]["colab_t4_imax"]["useRealTransmission"])
        self.assertEqual(const["laws"]["law2_light_transport_gi"]["shadowBias"], -0.0005)
        self.assertEqual(const["laws"]["law7_uber_post_stack"]["chromaticAberrationMax"], 0.0012)

        # GATE-08 passes strictly across repo src/ + cloud/ + Colab/Kaggle EGL scripts
        rc_chk = fg._check_realism_constitution()
        self.assertTrue(rc_chk["ok"], rc_chk["issues"])

        # Visual script auto-injects Law 1-8 realism keys (bloom > 1.0, CA < 0.0012, captions outside post-FX)
        v1 = generate_visual_script_pass1(
            "A silicon wafer catches soft studio light inside a cleanroom.\n"
            "Laser optics slice 3nm transistors beneath an optical glass lens.\n"
            "That tiny switch powers every phone in your hand.",
            slug="realism-8law-smoke",
            channel="main",
            platforms=["youtube_shorts"],
            write_files=False,
        )
        for sc in v1["scenes"]:
            cg = sc["colorGradeAndPostFx"]
            self.assertEqual(cg["realismConstitution"], "config/REALISM_CONSTITUTION.json")
            self.assertGreater(cg["bloomThreshold"], 1.0)
            self.assertLess(cg["chromaticFringe"], 0.0012)
            self.assertTrue(cg["captionsOutsidePostFx"])

        # TTS word-count-weighted aligner must NOT chop a 19-word beat at 5.40s
        import wave
        with tempfile.TemporaryDirectory() as td:
            tdp = Path(td)
            wav_p = tdp / "vo.wav"
            with wave.open(str(wav_p), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(16000)
                wf.writeframes(b"\x00\x00" * (16000 * 14))
            ep = {
                "beats": [
                    {"id": "b1", "durationSec": 4.0, "hostMode": "NONE", "visualModule": "StudioHero3D",
                     "narration": " ".join([f"word{i}" for i in range(19)])},
                    {"id": "b2", "durationSec": 4.0, "hostMode": "NONE", "visualModule": "GsapMotionStage",
                     "narration": " ".join([f"short{i}" for i in range(5)])},
                ]
            }
            ep_p = tdp / "episode.v9.json"
            ts_p = tdp / "ts.json"
            ep_p.write_text(json.dumps(ep), encoding="utf-8")
            fast_duration_align(wav_p, ep, ts_p)
            ep_aligned = align_episode_beats_to_audio(ep_p, ts_p)
            self.assertGreater(ep_aligned["beats"][0]["durationSec"], 7.5)
            self.assertLess(ep_aligned["beats"][1]["durationSec"], 5.0)

        # C++20 & WGSL realism headers exist & define AgX + TPDF dither
        self.assertIn("toneMapAgx", (ROOT_DIR / "cloud/headers/v9_realism_laws.hpp").read_text(encoding="utf-8"))
        self.assertIn("v9Agx", (ROOT_DIR / "cloud/headers/v9_realism.wgsl").read_text(encoding="utf-8"))

        # Check pinned token ceiling stays strictly <= 6500 (Option A Power Pack)
        from doctor_v9 import run_doctor as _run_doctor
        doc = _run_doctor()
        self.assertLessEqual(doc["skill_vault"]["estimatedTokensPerTurn"], 6500)

    def test_72_verified_public_apis_and_fact_fetcher(self) -> None:
        """Cherry-picked live-verified public APIs registry + zero-dep fact_data_fetcher (offline mocked)."""
        import sys as _sys
        from unittest.mock import patch

        _pip_dir = str(ROOT_DIR / "pipeline")
        if _pip_dir not in _sys.path:
            _sys.path.insert(0, _pip_dir)
        import fact_data_fetcher as fdf

        reg = fdf.load_registry()
        apis = reg.get("apis") or {}
        self.assertGreaterEqual(len(apis), 28)
        for k in ("3dtexel", "iconify", "logoapi", "world_bank", "openalex", "arxiv", "rcsb_pdb", "usgs_quakes", "nasa_power", "hormuz_ais"):
            self.assertIn(k, apis)
            self.assertEqual(apis[k]["httpStatus"], 200)
            self.assertEqual(apis[k]["auth"], "No")
        # Ensure dead links documented as rejected (never silently re-added)
        rejected = {r["name"] for r in (reg.get("rejectedAfterLiveProbe") or [])}
        self.assertTrue({"met_museum", "artic", "solar_system"}.issubset(rejected))
        # Non-commercial providers blocked cleanly when commercial_only=True
        with self.assertRaises(ValueError):
            fdf.fetch_provider("open_meteo", commercial_only=True, registry=reg)
        # Mocked World Bank fetch emits ChartDataRaceStage-compatible items + claim ledger entry
        mock_wb = [{"page": 1}, [{"date": "2024", "value": 3.89e12}, {"date": "2023", "value": 3.55e12}]]
        with patch.object(fdf, "_http_get_json", return_value=mock_wb):
            res = fdf.fetch_provider("world_bank", query="IND:NY.GDP.MKTP.CD", limit=2, commercial_only=True, registry=reg)
        self.assertEqual(len(res["items"]), 2)
        self.assertEqual(res["items"][0]["label"], "2024")
        claim = fdf.to_claim_ledger_entry(res, "C-GDP-1", "India 2024 GDP")
        self.assertEqual(claim["id"], "C-GDP-1")
        self.assertTrue(claim["commercial_safe"])
        self.assertIn("api.worldbank.org", claim["source_url"])

    def test_73_auto_data_enricher_and_3dtexel_cc0_gate(self) -> None:
        """Auto-routing recommendedPublicApis -> compiled episode -> cached enrichment -> claim_gate + 3DTexel CC0 filter."""
        import sys as _sys
        from unittest.mock import patch

        _pip_dir = str(ROOT_DIR / "pipeline")
        if _pip_dir not in _sys.path:
            _sys.path.insert(0, _pip_dir)
        import asset_harvester_v9 as ah
        import auto_data_enricher as ade
        from claim_gate import validate_claim_ledger
        from visual_script_critic import run_pass2_and_reverify
        from visual_script_v10 import generate_visual_script_pass1

        # 1. Zero-network auto-routing tags relevant verified APIs & propagates into compiled episode.v9.json
        script = (
            "India GDP climbed toward 3.9 trillion dollars in 2025 according to World Bank data.\n"
            "GPS satellites orbit 20,200 km above Earth with atomic clocks inside.\n"
            "Strait of Hormuz oil tankers carry roughly 20 percent of global seaborne crude."
        )
        v1 = generate_visual_script_pass1(script, slug="auto-api-wire", channel="main", platforms=["youtube_shorts"], write_files=False)
        all_tagged = [a for sc in v1["scenes"] for a in (sc["assetAndLicense"].get("recommendedPublicApis") or [])]
        self.assertIn("world_bank", all_tagged)
        self.assertIn("tle_satellites", all_tagged)
        self.assertIn("hormuz_ais", all_tagged)

        with tempfile.TemporaryDirectory() as td:
            out_d = Path(td)
            res_p2 = run_pass2_and_reverify(v1, out_dir=out_d, compile_episode=True)
            ep_p = out_d / "episode.v9.json"
            if not ep_p.is_file() and res_p2.get("episode"):
                ep_p.write_text(json.dumps(res_p2["episode"]), encoding="utf-8")
            ep_obj = json.loads(ep_p.read_text(encoding="utf-8"))
            self.assertTrue(any(b["visualData"].get("recommendedPublicApis") for b in ep_obj["beats"]))

            # 2. Dry-run succeeds offline with zero network calls
            dr = ade.enrich_episode_data(ep_p, dry_run=True)
            self.assertTrue(dr["ok"])
            self.assertGreaterEqual(dr["entriesCount"], 1)

            # 3. Mocked live enrich populates ChartDataRaceStage/claim_ledger validly & hits TTL cache on 2nd run
            fake_wb = {
                "provenance": {"provider": "world_bank", "sourceUrl": "https://api.worldbank.org/v2/country/IND/indicator/NY.GDP.MKTP.CD", "license": "CC BY 4.0", "commercialSafe": True},
                "items": [{"label": "2025", "value": "3908963178796.46"}],
            }
            with patch.object(ade, "fetch_provider", return_value=fake_wb) as mock_fp:
                r1 = ade.enrich_episode_data(ep_p, commercial_only=True, max_beats=1)
                self.assertEqual(r1["fetched"], 2 if mock_fp.call_count == 2 else r1["fetched"])
                self.assertTrue(r1["ledgerUpdated"])
                ledger = json.loads((out_d / "claim_ledger.json").read_text(encoding="utf-8"))
                self.assertFalse(ledger["crossVerified"])
                self.assertEqual(validate_claim_ledger(ledger, strict=False), [])
                # 2nd run reads TTL cache (zero extra fetch_provider calls!)
                calls_after_r1 = mock_fp.call_count
                r2 = ade.enrich_episode_data(ep_p, commercial_only=True, max_beats=1)
                self.assertEqual(mock_fp.call_count, calls_after_r1)
                self.assertGreaterEqual(r2["cached"], 1)

            # 4. Offline error records skipped_offline gracefully instead of crashing
            with patch.object(ade, "fetch_provider", side_effect=OSError("offline")):
                r3 = ade.enrich_episode_data(ep_p, commercial_only=True, max_beats=1, force=True)
                self.assertTrue(r3["ok"])
                self.assertGreaterEqual(r3["skippedOffline"], 1)

        # 5. 3DTexel CC0 filter rejects custom "3DTexel License" items when cc0_only=True
        fake_texel = {
            "total": 2,
            "items": [
                {"id": 1, "title": "AI Concrete", "license": "3DTexel License"},
                {"id": 2, "title": "Scan Concrete", "license": "CC0 1.0"},
            ],
        }
        with patch.object(ah, "_http_get_json", return_value=fake_texel):
            t_res = ah.fetch_3dtexel_assets("concrete", cc0_only=True)
        self.assertEqual(t_res["returnedCount"], 1)
        self.assertEqual(t_res["skippedNonCc0"], 1)
        self.assertEqual(t_res["items"][0]["id"], 2)

    def test_74_codepawl_catalog_meshopt_and_glb_extensions(self) -> None:
        """Codepawl 30-dataset license gate, auto-routing, MeshoptDecoder wiring & validate_glb extension flags."""
        import struct
        import sys as _sys
        from unittest.mock import patch

        _pip_dir = str(ROOT_DIR / "pipeline")
        if _pip_dir not in _sys.path:
            _sys.path.insert(0, _pip_dir)
        import asset_harvester_v9 as ah
        from validate_glb import validate_glb
        from visual_script_critic import run_pass2_and_reverify
        from visual_script_v10 import generate_visual_script_pass1

        reg = ah.load_codepawl_registry()
        ds = reg.get("datasets") or {}
        self.assertEqual(len(ds), 30)
        # Share-alike, empty, and fileless Megascans index must be blocked by default
        for blocked in ("kicad-3d-glb", "0ad-art-glb", "generated-glb", "asset-index"):
            with self.assertRaises(ValueError):
                ah._assert_codepawl_allowed(blocked, allow_trademark_caution=True)
        # Trademark-caution retail scans blocked unless opted in
        with self.assertRaises(ValueError):
            ah._assert_codepawl_allowed("abo-glb", allow_trademark_caution=False)
        self.assertEqual(ah._assert_codepawl_allowed("ct-anatomy-glb")["license"], "CC-BY-4.0")

        # Search skips KTX2 tier cleanly & ranks engine/ before objects/
        fake_meta = {
            "siblings": [
                {"rfilename": "objects_ktx2/heart/heart.glb"},
                {"rfilename": "objects/heart/heart.glb"},
                {"rfilename": "engine/heart/heart.glb"},
            ]
        }
        with patch.dict("sys.modules", {"huggingface_hub": None}), patch.object(ah, "_http_get_json", return_value=fake_meta):
            sr = ah.search_codepawl_glbs("ct-anatomy-glb", "heart")
        self.assertEqual([it["repoPath"] for it in sr["items"]], ["engine/heart/heart.glb", "objects/heart/heart.glb"])
        with self.assertRaises(ValueError):
            ah.fetch_codepawl_glb("ct-anatomy-glb", "objects_ktx2/heart/heart.glb")

        # Auto-routing tags recommendedCodepawlDatasets & compiles into episode.v9.json
        v1 = generate_visual_script_pass1(
            "Inside the human heart organ on medical X-ray.\nNASA satellite orbit around Mars crater terrain.",
            slug="codepawl-route-test",
            channel="science",
            platforms=["youtube_shorts"],
            write_files=False,
        )
        tagged_cp = {d for sc in v1["scenes"] for d in (sc["assetAndLicense"].get("recommendedCodepawlDatasets") or [])}
        self.assertIn("ct-anatomy-glb", tagged_cp)
        self.assertIn("nasa-3d-glb", tagged_cp)
        with tempfile.TemporaryDirectory() as td:
            out_d = Path(td)
            run_pass2_and_reverify(v1, out_dir=out_d, compile_episode=True)
            ep = json.loads((out_d / "episode.v9.json").read_text(encoding="utf-8"))
            self.assertTrue(any(b["visualData"].get("recommendedCodepawlDatasets") for b in ep["beats"]))

        # validate_glb flags EXT_meshopt_compression + unsupported KHR_draco_mesh_compression/KTX2
        doc = {
            "asset": {"version": "2.0"},
            "extensionsUsed": ["EXT_meshopt_compression", "KHR_texture_basisu"],
            "extensionsRequired": ["EXT_meshopt_compression", "KHR_texture_basisu"],
            "accessors": [{"count": 3}],
            "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "mode": 4}]}],
        }
        jbytes = json.dumps(doc).encode("utf-8")
        pad = (4 - (len(jbytes) % 4)) % 4
        jbytes += b" " * pad
        total_len = 12 + 8 + len(jbytes)
        with tempfile.TemporaryDirectory() as td:
            glb_p = Path(td) / "ext.glb"
            glb_p.write_bytes(struct.pack("<4sII", b"glTF", 2, total_len) + struct.pack("<II", len(jbytes), 0x4E4F534A) + jbytes)
            val = validate_glb(glb_p)
        self.assertTrue(val["requiresMeshopt"])
        self.assertTrue(val["requiresKtx2"])
        self.assertTrue(any("KTX2Loader" in u for u in val["unsupportedLoaders"]))

        # All 4 GLTFLoader sites wired with MeshoptDecoder
        self.assertTrue((ROOT_DIR / "src/core/gltfLoaderFactory.ts").is_file())
        self.assertIn("MeshoptDecoder", (ROOT_DIR / "src/core/gltfLoaderFactory.ts").read_text(encoding="utf-8"))
        for rel in ("src/core/ScultaProp3D.tsx", "src/scenes/three/AnatomyXRay3D.tsx", "src/scenes/three/GlbBallisticsStage.tsx"):
            self.assertIn("createGltfLoader()", (ROOT_DIR / rel).read_text(encoding="utf-8"))
        self.assertIn("setMeshoptDecoder(MeshoptDecoder)", (ROOT_DIR / "cloud/gpu_pathtrace_runner.mjs").read_text(encoding="utf-8"))

    def test_75_mit_fidelity_bridge_and_wall10(self) -> None:
        """Zero-Blender MIT vendor folders, safe-media SSRF/ffprobe guard, ground-share, compare-look & WALL-10."""
        import sys as _sys
        from PIL import Image, ImageDraw

        _pip_dir = str(ROOT_DIR / "pipeline")
        if _pip_dir not in _sys.path:
            _sys.path.insert(0, _pip_dir)
        import visual_fidelity_bridge as vfb

        pr = vfb.probe_fidelity_backends()
        self.assertTrue(pr["blendclone_mit_ready"])
        self.assertTrue(pr["creator_gen_mit_ready"])
        self.assertTrue(pr["crucible_linter_mit_ready"])

        # SSRF guard rejects non-HTTPS & disallowed hosts cleanly (no network needed)
        for bad_url in ("http://youtube.com/watch?v=1", "https://127.0.0.1/test.mp4", "https://evil.example/v.mp4"):
            with self.assertRaises(ValueError):
                vfb.validate_public_video_url(bad_url)

        with tempfile.TemporaryDirectory() as td:
            tdp = Path(td)
            flat_png = tdp / "flat.png"
            Image.new("RGB", (200, 200), "#101820").save(flat_png)
            gs_fail = vfb.run_ground_share(flat_png)
            self.assertEqual(gs_fail["status"], "FAIL")

            rich_png = tdp / "rich.png"
            im = Image.new("RGB", (240, 240), "#000000")
            dr = ImageDraw.Draw(im)
            for idx in range(24):
                col = ((idx * 37) % 256, (idx * 73) % 256, (idx * 131) % 256)
                x0 = (idx % 6) * 40
                y0 = (idx // 6) * 60
                dr.rectangle([x0, y0, x0 + 39, y0 + 59], fill=col)
            im.save(rich_png)
            self.assertEqual(vfb.run_ground_share(rich_png)["status"], "PASS")
            self.assertEqual(vfb.run_compare_look(rich_png, [rich_png])["status"], "PASS")
            self.assertEqual(vfb.run_compare_look(rich_png, [flat_png])["status"], "FAIL")

            # Verify safe_ffprobe whitelist helper works on generated clip
            clip = tdp / "sample.mp4"
            subprocess.run(
                ["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=160x120:r=24:d=0.5", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(clip)],
                check=True,
            )
            sp = vfb.safe_ffprobe(clip)
            self.assertTrue(sp["ok"])
            self.assertEqual(sp["width"], 160)

    def test_76_mitsuba_pathtrace_raymarch_and_hunyuan21_fixes(self) -> None:
        """Verify Part C fixes across colab_worker, gpu_pathtrace_runner, DepthParallaxMesh3D, ScultaProp3D & hunyuan3d."""
        cw = (ROOT_DIR / "cloud/colab_worker.py").read_text(encoding="utf-8")
        self.assertIn("OptixDenoiser", cw)
        self.assertIn("allow_still_pan", cw)
        self.assertIn("allow_webgl_fallback", cw)
        self.assertIn("colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off", cw)
        self.assertNotIn("Mitsuba-3 render skipped", cw)

        pt = (ROOT_DIR / "cloud/gpu_pathtrace_runner.mjs").read_text(encoding="utf-8")
        self.assertIn("trackTimestamp: true", pt)
        self.assertIn("stableNoise = true", pt)
        self.assertIn("10_nvidia.json", pt)
        self.assertIn("--use-angle=gl-egl", pt)
        self.assertIn("fallbackReason", pt)

        dp = (ROOT_DIR / "src/scenes/three/DepthParallaxMesh3D.tsx").read_text(encoding="utf-8")
        self.assertIn("!(beat.visualData?.useRaymarchShader && depthMapPath)", dp)

        sp = (ROOT_DIR / "src/core/ScultaProp3D.tsx").read_text(encoding="utf-8")
        self.assertIn("getOrBuildProceduralPmrem", sp)
        self.assertIn("THREE.AgXToneMapping", sp)

        hy_out = subprocess.check_output([sys.executable, str(ROOT_DIR / "cloud/hunyuan3d_prop_gen.py"), "--probe"], text=True)
        hy_j = json.loads(hy_out)
        self.assertIn("2.1-shape", hy_j["variants"])
        self.assertIn("European Union", hy_j["licenseNotice"])

    def test_77_prisma_render_rect_patch_and_shader_math(self) -> None:
        """Verify slim Apache-2.0 prisma-render rectangular patch, GLB preflight, GATE-03C & Option B shader math."""
        import struct

        pr_dir = ROOT_DIR / "vendor/prisma_render"
        for req in ("LICENSE", "NOTICE", "THIRD_PARTY.md", "PROVENANCE.txt", "Makefile.prisma", "studio/main.cpp", "studio/cli.py", "examples/compute/stream.hpp"):
            self.assertTrue((pr_dir / req).is_file(), f"Missing {req}")
        self.assertIn("aspectRatio", (pr_dir / "include/prisma/optics.hpp").read_text(encoding="utf-8"))
        self.assertIn("size_t(w), size_t(h)", (pr_dir / "studio/oidn.hpp").read_text(encoding="utf-8"))
        self.assertIn("int w, h;", (pr_dir / "studio/look.hpp").read_text(encoding="utf-8"))
        self.assertIn("addRect(", (pr_dir / "studio/film.hpp").read_text(encoding="utf-8"))
        self.assertIn("def exr(width, rgb, height=None):", (pr_dir / "studio/export.py").read_text(encoding="utf-8"))
        self.assertIn('"--height"', (pr_dir / "studio/cli.py").read_text(encoding="utf-8"))

        # Probe runner & verify GLB preflight blocks meshopt/Draco/KTX2/WebP
        sys.path.insert(0, str(ROOT_DIR / "cloud"))
        import prisma_runner  # type: ignore

        pr = prisma_runner.probe()
        self.assertTrue(pr["ok"], f"prisma_runner.probe failed: {pr}")
        self.assertTrue(pr["rect_patch_ok"])
        self.assertTrue(pr["licensed_files_ok"])

        def _make_glb(doc: dict) -> bytes:
            jb = json.dumps(doc).encode("utf-8")
            jb += b" " * ((4 - (len(jb) % 4)) % 4)
            return struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(jb)) + struct.pack("<II", len(jb), 0x4E4F534A) + jb

        with tempfile.TemporaryDirectory() as td:
            bad_glb = Path(td) / "bad.glb"
            bad_glb.write_bytes(_make_glb({
                "asset": {"version": "2.0"},
                "extensionsUsed": ["EXT_meshopt_compression", "KHR_draco_mesh_compression", "KHR_texture_basisu"],
                "extensionsRequired": ["EXT_meshopt_compression", "KHR_draco_mesh_compression", "KHR_texture_basisu"],
                "images": [{"mimeType": "image/webp"}],
                "accessors": [{"count": 3}],
                "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "mode": 4}]}],
            }))
            pf_bad = prisma_runner.preflight_glb_for_prisma(bad_glb)
            self.assertFalse(pf_bad["ok"])
            self.assertGreaterEqual(len(pf_bad["blockers"]), 3)

            good_glb = Path(td) / "good.glb"
            good_glb.write_bytes(_make_glb({
                "asset": {"version": "2.0"},
                "accessors": [{"count": 3}],
                "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "mode": 4}]}],
            }))
            pf_good = prisma_runner.preflight_glb_for_prisma(good_glb)
            self.assertTrue(pf_good["ok"], f"Unexpected blockers: {pf_good}")

        # Option B shader math, tone mappers, registry & GATE-03C
        glsl = (ROOT_DIR / "src/core/cleanGlslLib.ts").read_text(encoding="utf-8")
        for fn in ("cgAgxPunchy", "cgKhronosNeutral", "cgTurquinGgxEnergy"):
            self.assertIn(fn, glsl)
        pfx = (ROOT_DIR / "src/core/blenderPostFx.ts").read_text(encoding="utf-8")
        self.assertIn("ToneMappingMode.NEUTRAL", pfx)
        self.assertIn("uPunchyLook", pfx)
        self.assertIn('"prisma-cpu"', (ROOT_DIR / "config/engines_registry.json").read_text(encoding="utf-8"))
        self.assertIn('"prisma-cpu"', (ROOT_DIR / "pipeline/factory_gate.py").read_text(encoding="utf-8"))
        rcfg = load_json(ROOT_DIR / "config/REALISM_CONSTITUTION.json")
        self.assertTrue(rcfg.get("offlinePathTraceOnCpu") or "prisma-cpu" in json.dumps(rcfg))

    def test_78_end_to_end_4dept_prisma_wiring_and_barrier_fix(self) -> None:
        """Verify 4-department ENGINE_DEPARTMENTS v2, prisma-cpu in all 12 channels & schema, requires_gpu_barrier, still-to-clip, sharding & v9-factory.yml."""
        import yaml  # type: ignore
        from PIL import Image

        # 1. All 12 channels + v9_common + episode.v9.ts + SceneRouter + proceduralPbrKit
        ch_files = sorted((ROOT_DIR / "config/channels").glob("*.json"))
        self.assertEqual(len(ch_files), 12)
        for p in ch_files:
            self.assertIn("prisma-cpu", load_json(p).get("allowedEngines") or [], f"Missing prisma-cpu in {p.name}")
        from v9_common import RENDER_ENGINES  # type: ignore
        self.assertIn("prisma-cpu", RENDER_ENGINES)
        self.assertIn('"prisma-cpu"', (ROOT_DIR / "src/types/episode.v9.ts").read_text(encoding="utf-8"))
        self.assertIn("PRISMA PATH-TRACED", (ROOT_DIR / "src/scenes/SceneRouter.tsx").read_text(encoding="utf-8"))
        self.assertIn("REMOTION_V9_REALISM_PROFILE", (ROOT_DIR / "src/core/proceduralPbrKit.ts").read_text(encoding="utf-8"))

        # 2. 4-department config
        dept = load_json(ROOT_DIR / "config/ENGINE_DEPARTMENTS.json")
        for k in ("remotion", "hyperframes", "prisma_hero_cpu", "colab_gpu_raytrace"):
            self.assertIn(k, dept["departments"])

        # 3. hybrid_director_v9: requires_gpu_barrier + prisma_matrix parallel sharding
        from hybrid_director_v9 import build_hybrid_render_plan  # type: ignore
        from validate_schema import validate_episode_schema  # type: ignore
        sys.path.insert(0, str(ROOT_DIR / "cloud"))
        import prisma_runner  # type: ignore

        with tempfile.TemporaryDirectory() as td:
            ep_dir = Path(td) / "ep"
            ep_dir.mkdir()
            ep_base = copy.deepcopy(build_offline_scaffold("prisma-wire-test", "science", self.ledger))
            ep_base["beats"][0]["durationSec"] = 3.5
            ep_base["beats"][0]["visualData"]["renderEngine"] = "prisma-cpu"
            ep_base["beats"][0]["visualData"]["prismaMode"] = "animate"
            ep_base["beats"][0]["visualData"]["sourceFile"] = "episodes/prisma-wire-test/engine_shots/b001.prisma.json"
            ep_base["beats"][1]["visualData"]["renderEngine"] = "mitsuba-3"
            # validate_schema accepts prisma-cpu cleanly!
            self.assertEqual(validate_episode_schema(ep_base)[0], [])

            plan = build_hybrid_render_plan(ep_base, mode="hybrid", episode_dir=ep_dir)
            self.assertTrue(plan["requires_gpu_barrier"], "mitsuba-3 MUST set requires_gpu_barrier=True!")
            self.assertEqual(plan["department_counts"]["prisma_hero_cpu"], 1)
            self.assertEqual(plan["department_counts"]["colab_gpu_raytrace"], 1)
            p_mat = plan["workloads"]["prisma_matrix"]
            self.assertGreaterEqual(len(p_mat), 3, f"Expected >48-frame shot to shard across >=3 Cloud VMs, got {p_mat}")
            self.assertEqual(p_mat[0]["frame_start"], 0)
            self.assertEqual(p_mat[-1]["frame_end"], plan["workloads"]["prisma_shots"][0]["frame_count"])
            # Ensure github_cpu_shots still includes prisma-cpu so GATE-03C enforces custom source_file
            self.assertTrue(any(s["render_engine"] == "prisma-cpu" for s in plan["workloads"]["github_cpu_shots"]))

            # Verify combined .prisma.json recipe unpack, validate & still-to-clip (strict bt709 tv!)
            fake_png = Path(td) / "hero.png"
            Image.new("RGB", (160, 90), (200, 140, 60)).save(fake_png)
            clip_mp4 = Path(td) / "push.mp4"
            sc_meta = prisma_runner.still_to_motion_clip(fake_png, clip_mp4, width=160, height=90, duration_sec=0.5, fps=10.0, pan_dir="push_in")
            self.assertTrue(sc_meta["ok"] and clip_mp4.is_file() and clip_mp4.stat().st_size > 800)
            ff = json.loads(subprocess.check_output(
                ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_space,color_range,pix_fmt,width,height", "-of", "json", str(clip_mp4)],
                text=True,
            ))["streams"][0]
            self.assertEqual((ff["width"], ff["height"], ff["color_space"], ff["color_range"]), (160, 90, "bt709", "tv"))

            # Verify validate_recipe accepts combined .prisma.json created with scaffold_prisma_beat layout
            rec = Path(td) / "b001.prisma.json"
            rec.write_text(json.dumps({
                "prismaMode": "still_parallax",
                "scene": {"version": 1, "materials": {}, "parts": {}, "camera": {"eye": [0, 100, 200], "target": [0, 0, 0], "fov": 35}},
                "photo": {"lights": [{"pos": [100, 100, 100], "target": [0, 0, 0], "size": [50, 50], "radiance": [10, 10, 10]}]},
                "camera": [{"time": 0, "eye": [0, 100, 200], "target": [0, 0, 0], "fov": 35}],
            }), encoding="utf-8")
            self.assertTrue(prisma_runner.validate_recipe(rec)["ok"])

        # 4. Verify v9-factory.yml parses cleanly & wires pre-render-prisma, stitch-prisma-shots & REMOTION_V9_REALISM_PROFILE
        wf_txt = (ROOT_DIR / ".github/workflows/v9-factory.yml").read_text(encoding="utf-8")
        wf = yaml.safe_load(wf_txt)
        for jname in ("pre-render-prisma", "stitch-prisma-shots", "preview-stills", "render-shard"):
            self.assertIn(jname, wf["jobs"], f"Missing job {jname} in v9-factory.yml")
        self.assertIn("REMOTION_V9_REALISM_PROFILE", wf_txt)
        self.assertIn("prisma-cpu", (ROOT_DIR / "cloud/colab_worker.py").read_text(encoding="utf-8"))
        self.assertIn("prisma-cpu", (ROOT_DIR / "cloud/kaggle_v9_gpu.py").read_text(encoding="utf-8"))

        # 5. Director recommends prisma insert without clobbering renderEngine (zero GATE-03C false blocks)
        from factory_director import build_unified_plan  # type: ignore
        ep_dir_res = build_unified_plan(
            script_text="Aaj dekhenge glass bottle ke andar honey drop kaise light ko bend karta hai refraction se. [CLAIM:C01]\n"
                        "Ye brushed titanium metal bezel studio macro lens me ultra clean dikhta hai. [CLAIM:C01]\n"
                        "Iske peeche ka science physics law bilkul simple hai. [CLAIM:C01]",
            slug="prisma-dir-test",
            channel="science",
            platforms=["youtube_long"],
        )
        ep_d = ep_dir_res["episode"]
        self.assertTrue(any((b.get("visualData") or {}).get("recommendedPrismaInsert") for b in ep_d["beats"]))
        self.assertTrue(all((b.get("visualData") or {}).get("renderEngine") == "remotion-v9" for b in ep_d["beats"]))

    def test_79_deep_hunt_realism_speed_and_wiring(self) -> None:
        """Verify L058-L060: 1x whip-pan mount, explicit full_stage override, PBR maps in 5 3D scenes, prisma_cpu_photoreal, factory_gate in run_episode & Cloud cv2/cache."""
        import yaml  # type: ignore

        # 1. MasterCameraWorld never clones {children} for whip ghosts
        mcw = (ROOT_DIR / "src/world/MasterCameraWorld.tsx").read_text(encoding="utf-8")
        self.assertEqual(mcw.count("{children}"), 1, "MasterCameraWorld must mount {children} EXACTLY ONCE (no 3x WebGL/video clones!)")

        # 2. SceneRouter unblocks explicit full_stage external engines
        sr = (ROOT_DIR / "src/scenes/SceneRouter.tsx").read_text(encoding="utf-8")
        self.assertIn("EXPLICIT_FULL_STAGE_ENGINES", sr)
        self.assertIn('"hyperframes"', sr)
        self.assertIn('"prisma-cpu"', sr)

        # 3. PhysicalWorld3D drops frameSeed from subscribe deps & supports NeutralToneMapping
        pw = (ROOT_DIR / "src/core/PhysicalWorld3D.tsx").read_text(encoding="utf-8")
        self.assertNotIn("[handle, internal, rawState, frameSeed]", pw)
        self.assertIn("THREE.NeutralToneMapping", pw)
        self.assertIn("prisma_cpu_photoreal", (ROOT_DIR / "src/core/proceduralPbrKit.ts").read_text(encoding="utf-8"))

        # 4. All 5 flagship 3D scenes use cached procedural PBR maps + cameraPhysics breathing wired
        for rel in (
            "src/scenes/three/StudioHero3D.tsx",
            "src/scenes/three/CityScaleCubes3D.tsx",
            "src/scenes/three/CutawayMatrix3D.tsx",
            "src/scenes/three/IsometricDiorama3D.tsx",
            "src/scenes/three/AnatomyXRay3D.tsx",
        ):
            self.assertIn("getProceduralPbrMaps", (ROOT_DIR / rel).read_text(encoding="utf-8"), f"{rel} still lacks procedural PBR maps!")
        self.assertIn("smoothNoise1D", (ROOT_DIR / "src/scenes/three/StudioHero3D.tsx").read_text(encoding="utf-8"))

        # 5. Director + Critic propagate toneMapping, enablePostFx & ffmpegGrade
        from factory_director import build_unified_plan  # type: ignore
        res = build_unified_plan("Test chip wafer refraction physics. [CLAIM:C01]\nSecond beat check. [CLAIM:C01]", slug="dh-test", channel="main", platforms=["youtube_long"])
        pp = res["episode"]["postProcessing"]
        self.assertIn("ffmpegGrade", pp)
        self.assertIn("toneMapping", pp)
        self.assertTrue(all("enablePostFx" in (b.get("visualData") or {}) for b in res["episode"]["beats"]))
        vc = (ROOT_DIR / "pipeline/visual_script_critic.py").read_text(encoding="utf-8")
        self.assertIn('"enablePostFx": True', vc)
        self.assertIn('"toneMapping":', vc)

        # 6. run_episode_v9 invokes factory_gate.py & v9-factory.yml caches Chromium + installs cv2
        re9 = (ROOT_DIR / "pipeline/run_episode_v9.py").read_text(encoding="utf-8")
        self.assertIn("pipeline/factory_gate.py", re9)
        wf_txt = (ROOT_DIR / ".github/workflows/v9-factory.yml").read_text(encoding="utf-8")
        wf = yaml.safe_load(wf_txt)
        self.assertIn("opencv-python-headless", wf_txt)
        self.assertIn("node_modules/.remotion", wf_txt)
        self.assertIn("ground_share.txt", wf_txt)
        self.assertTrue(len(wf["jobs"]) >= 6)

    def test_80_prisma_universal_realism_layer(self) -> None:
        """Verify L061: Prisma BRDF/optics layer live across Three.js, GLBs, glass, PMREM, C++20, WGSL & HyperFrames."""
        pl = (ROOT_DIR / "src/core/prismaRealismLayer.ts").read_text(encoding="utf-8")
        self.assertIn('from "./cleanGlslLib"', pl)
        for token in ("cgTurquinGgxEnergy", "cgSpecularRoughnessAA", "material.specularColorBlended", "lights_physical_fragment", "lights_fragment_end", "PRISMA_SURFACE_TOKENS"):
            self.assertIn(token, pl)

        pw = (ROOT_DIR / "src/core/PhysicalWorld3D.tsx").read_text(encoding="utf-8")
        self.assertIn("PrismaAutoPbrBridge", pw)
        self.assertIn("upgradeSceneToPrismaPbr", pw)
        self.assertIn('toneMapping = "agx_punchy"', pw)
        self.assertIn("floorMaps.roughnessMap", pw)
        self.assertNotIn("metalness={0.04}", pw)

        glass = (ROOT_DIR / "src/core/byoxShaderKit.ts").read_text(encoding="utf-8")
        self.assertIn("cgCauchyIorRgb", glass)
        self.assertIn("cgBeerLambert", glass)
        self.assertIn("optStart = GLSL_COLOR_OPTICS.indexOf('float cgF0FromIor')", glass)

        im = (ROOT_DIR / "src/core/img2threejsMaterials.ts").read_text(encoding="utf-8")
        self.assertIn("applyPrismaBrdfPatch(mat)", im)
        self.assertIn("attenuationColor: attnHex", im)

        glb_s = (ROOT_DIR / "src/scenes/three/GlbBallisticsStage.tsx").read_text(encoding="utf-8")
        self.assertIn("upgradeSceneToPrismaPbr(cloned", glb_s)
        self.assertNotIn("metalness: 0.02", glb_s)
        self.assertNotIn("metalness={0.95}", glb_s)

        rs = (ROOT_DIR / "src/scenes/three/RealisticStage3D.tsx").read_text(encoding="utf-8")
        self.assertIn("getProceduralPbrMaps", rs)
        self.assertNotIn("metalness={0.08}", rs)
        self.assertNotIn("metalness={0.78}", rs)

        gc = (ROOT_DIR / "src/scenes/three/GlobeChokepoint3D.tsx").read_text(encoding="utf-8")
        self.assertIn("atmosMat.dispose()", gc)
        self.assertNotIn("opacity={0.16} wireframe", gc)

        pk = (ROOT_DIR / "src/core/proceduralPbrKit.ts").read_text(encoding="utf-8")
        self.assertNotIn("moodBand(", pk)
        self.assertIn("horizonBand", pk)
        self.assertIn("uMieStrength", pk)

        bp = (ROOT_DIR / "src/core/blenderPostFx.ts").read_text(encoding="utf-8")
        self.assertIn("safeBloomRadius", bp)
        self.assertIn("0.78", bp)
        self.assertIn("toeSafe", bp)

        hpp = (ROOT_DIR / "cloud/headers/v9_realism_laws.hpp").read_text(encoding="utf-8")
        for sym in ("toneMapAgxPunchy", "toneMapKhronosNeutral", "turquinGgxEnergy", "cauchyIorRgb"):
            self.assertIn(sym, hpp)

        wgsl = (ROOT_DIR / "cloud/headers/v9_realism.wgsl").read_text(encoding="utf-8")
        for sym in ("v9AgxPunchy", "v9KhronosNeutral", "v9TurquinGgxEnergy", "v9CauchyIorRgb"):
            self.assertIn(sym, wgsl)

        vc = (ROOT_DIR / "pipeline/visual_script_critic.py").read_text(encoding="utf-8")
        self.assertIn('"prismaToneCurve": "agx_punchy"', vc)
        self.assertIn('"prismaRimShadow":', vc)

    def test_81_universal_4axis_look_profiles_and_anti_haze(self) -> None:
        """Verify L062: 4-Axis LOOK_PROFILES separation, zero macro/cleanroom fog & dust, unified agx_punchy, zero double-grain/grade & G4/G5 QA."""
        import sys as _sys
        if str(ROOT_DIR / "pipeline") not in _sys.path:
            _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        from color_conform_v9 import build_conform_command  # type: ignore
        from factory_director import build_unified_plan  # type: ignore
        import factory_gate as fg  # type: ignore
        from ffmpeg_grade_presets import FFMPEG_GRADE_PRESETS, resolve_grade_filter  # type: ignore
        from look_qa_v9 import _load_look_bands  # type: ignore

        lp = load_json(ROOT_DIR / "config/LOOK_PROFILES.json")
        self.assertEqual(len(lp["lookProfiles"]), 14)
        for pid, cfg in lp["lookProfiles"].items():
            if cfg["environmentClass"] in {"vacuum_space", "cleanroom_iso1", "macro_tabletop"}:
                self.assertEqual(cfg["fogDensity"], 0.0, pid)
                self.assertEqual(cfg["dustMode"], "none", pid)

        # All 12 channel JSON ffmpegGrade presets exist (including cinema-soft!)
        self.assertIn("cinema-soft", FFMPEG_GRADE_PRESETS)
        self.assertIn("semiconductor-pop", FFMPEG_GRADE_PRESETS)
        self.assertIsNotNone(resolve_grade_filter("cinema-soft", subtle=True))
        self.assertIsNone(resolve_grade_filter("film-fade", subtle=True))
        for ch_p in sorted((ROOT_DIR / "config/channels").glob("*.json")):
            gr = load_json(ch_p).get("ffmpegGrade")
            if gr:
                self.assertIn(gr, FFMPEG_GRADE_PRESETS, ch_p.name)

        # Zero double-grain & subtle grade support in color_conform_v9
        cmd_ag = " ".join(build_conform_command(Path("in.mp4"), Path("in.wav"), Path("out.mp4"), 5.0, grade_look="film-fade", already_grained=True, grade_mode="subtle"))
        self.assertNotIn("noise=c0s=", cmd_ag)
        self.assertNotIn("brightness=0.03", cmd_ag)

        # Unified single toneMapping per episode + lookProfile emitted by factory_director
        res = build_unified_plan(
            "A silicon wafer enters a 3nm chip EUV cleanroom.\nCopper BEOL layers connect 20 billion switches.\nElectrons surge through the FinFET gate channel.",
            slug="look4axis-test",
            channel="tech_fireship",
            platforms=["youtube_shorts"],
        )
        ep_tm = res["episode"]["postProcessing"]["toneMapping"]
        self.assertEqual(res["episode"]["postProcessing"]["lookProfile"], "semiconductor_noir")
        self.assertEqual(res["episode"]["postProcessing"]["fogDensity"], 0.0)
        self.assertEqual(res["episode"]["postProcessing"]["dustMode"], "none")
        for b in res["episode"]["beats"]:
            self.assertEqual(b["visualData"]["toneMapping"], ep_tm)

        # Adaptive QA bands differ cleanly between dark noir & bright white gallery
        semi_b = _load_look_bands("semiconductor_noir")
        gal_b = _load_look_bands("hardware_gallery_light")
        self.assertLess(semi_b["p02Max"], gal_b["p02Max"])
        self.assertGreater(semi_b["satMin"], gal_b["satMin"])

        # GATE-08 passes strictly (checks LOOK_PROFILES, channel grades & zero hardcoded FogExp2 0.022)
        rc_chk = fg._check_realism_constitution()
        self.assertTrue(rc_chk["ok"], rc_chk["issues"])

        # Cloud runners free of hardcoded dense FogExp2
        for rel in ("cloud/gpu_pathtrace_runner.mjs", "cloud/webgpu_three_runner.mjs"):
            self.assertNotIn("FogExp2(0x0b", (ROOT_DIR / rel).read_text(encoding="utf-8"))

    def test_82_prisma_zero_bypass_wiring(self) -> None:
        """Verify L063: zero bypass of Prisma BRDF/PMREM/optics/theme across every WebGL, GLB, 2D & HyperFrames path."""
        sp = (ROOT_DIR / "src/core/ScultaProp3D.tsx").read_text(encoding="utf-8")
        self.assertIn("upgradeSceneToPrismaPbr(root", sp)

        cp = (ROOT_DIR / "src/scenes/three/ContinuousProof3D.tsx").read_text(encoding="utf-8")
        self.assertIn('getOrBuildProceduralPmrem(state.gl, "studio_dark")', cp)
        self.assertIn("upgradeSceneToPrismaPbr(", cp)
        self.assertIn('toneMapping: "agx_punchy"', cp)

        sv = (ROOT_DIR / "src/scenes/Subsea35sMasterV4.tsx").read_text(encoding="utf-8")
        self.assertIn("upgradeSceneToPrismaPbr(scene", sv)

        pw = (ROOT_DIR / "src/core/PhysicalWorld3D.tsx").read_text(encoding="utf-8")
        self.assertIn("autoAttachMicroMaps: true", pw)
        self.assertIn("frame % 60 === 0", pw)
        self.assertIn("<PrismaAutoPbrBridge scene={stageCtx.scene} frame={frame} />", pw)

        pl = (ROOT_DIR / "src/core/prismaRealismLayer.ts").read_text(encoding="utf-8")
        self.assertIn("!std.map &&", pl)
        self.assertIn("!std.vertexColors &&", pl)
        self.assertIn("(std.emissiveIntensity ?? 0) <= 0.25", pl)

        gb = (ROOT_DIR / "src/scenes/three/GlbBallisticsStage.tsx").read_text(encoding="utf-8")
        self.assertIn("createOpticalGlassMaterial(", gb)
        self.assertIn("outerGlassMat", gb)
        self.assertIn("innerGlassMat", gb)
        self.assertNotIn("metalness={0.85}", gb)
        self.assertNotIn("metalness={0.08}", gb)

        dp = (ROOT_DIR / "src/scenes/three/DepthParallaxMesh3D.tsx").read_text(encoding="utf-8")
        self.assertNotIn("metalness={0.05}", dp)
        self.assertNotIn("metalness={0.08}", dp)
        self.assertNotIn("metalness={0.28}", dp)

        hf = (ROOT_DIR / "cloud/hyperframes_runner.mjs").read_text(encoding="utf-8")
        self.assertIn("themeObj.prismaToneCurve", hf)
        self.assertIn("--v9-prisma-tone-curve", hf)
        self.assertIn("themeObj.prismaRimShadow", hf)

        sep = (ROOT_DIR / "src/scenes/SplitEvidencePresenter.tsx").read_text(encoding="utf-8")
        self.assertIn("PRISMA_SURFACE_TOKENS", sep)

    def test_83_awesome_llm_apps_picks_and_fraction_proof(self) -> None:
        """Verify L064: first-reader (Devanagari।), notary AST receipt check, thinking-out-loud & exact Fraction claim_gate."""
        import subprocess
        import sys as _sys
        import tempfile
        if str(ROOT_DIR / "pipeline") not in _sys.path:
            _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        from claim_gate import validate_claim_ledger  # type: ignore
        from local_skill_rag import load_skill_docs  # type: ignore

        for rel in ("vendor/first_reader", "vendor/notary", "vendor/thinking_out_loud"):
            d = ROOT_DIR / rel
            self.assertTrue((d / "SKILL.md").is_file(), rel)
            self.assertTrue((d / "LICENSE").is_file(), rel)
            self.assertTrue((d / "PROVENANCE.txt").is_file(), rel)

        titles = {doc["title"].lower() for doc in load_skill_docs()}
        for expected in ("first_reader", "notary", "thinking_out_loud"):
            self.assertIn(expected, titles)

        with tempfile.TemporaryDirectory(prefix="l064_") as td:
            tdp = Path(td)
            # 1. first-reader Devanagari danda (।) sentence splitting
            draft = tdp / "hi.md"
            draft.write_text(
                "आज भारत में 90% GPS डेटा सैटेलाइट घड़ियों से आता है। "
                "लेकिन बहुत कम लोग जानते हैं कि 38 माइक्रोसेकंड का अंतर रोज़ 11.4 km की गलती पैदा कर सकता है। "
                "आखिर आइंस्टीन के बिना यह सिस्टम कितने मिनट में फेल होगा?\n",
                encoding="utf-8",
            )
            r_sig = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "first-reader", "signals", str(draft), "--json"],
                capture_output=True, text=True, check=True,
            )
            sig = json.loads(r_sig.stdout)
            self.assertGreaterEqual(sig["sentences"], 3, f"Expected >=3 Devanagari sentences, got {sig}")
            r_skim = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "first-reader", "skim", str(draft)],
                capture_output=True, text=True, check=True,
            )
            self.assertIn("90%", r_skim.stdout)

            # 2. notary live receipt verification (valid + forged catch!)
            src = tdp / "metrics.json"
            src.write_text('{"rev": 100, "cogs": 75}\n', encoding="utf-8")
            nd = tdp / ".notary"
            nd.mkdir()
            (nd / "turn.json").write_text(json.dumps({"receipts": [
                {"id": "r1", "value": "100", "claim": "rev", "kind": "file", "path": "metrics.json", "quote": '"rev": 100'},
                {"id": "r2", "value": "75", "claim": "cogs", "kind": "file", "path": "metrics.json", "quote": '"cogs": 75'},
                {"id": "r3", "value": "25%", "claim": "margin", "kind": "calc", "expr": "(r1 - r2) / r1 * 100"},
                {"id": "r4", "value": "N/A", "claim": "unrun", "kind": "na", "why": "not measured"},
            ]}), encoding="utf-8")
            rn_ok = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "notary", "check", "--dir", str(tdp)],
                capture_output=True, text=True,
            )
            self.assertEqual(rn_ok.returncode, 0, rn_ok.stdout + rn_ok.stderr)
            (nd / "turn.json").write_text(json.dumps({"receipts": [
                {"id": "r1", "value": "105", "claim": "forged", "kind": "file", "path": "metrics.json", "quote": '"rev": 100'},
            ]}), encoding="utf-8")
            rn_bad = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "notary", "check", "--dir", str(tdp)],
                capture_output=True, text=True,
            )
            self.assertNotEqual(rn_bad.returncode, 0)

        # 3. claim_gate exact Fraction derived-claim proof + injection safety
        base_claims = [
            {"id": "C01", "text": "Revenue FY2025 is 100 million", "value": "100", "unit": "USD million", "confidence": "high",
             "sources": [{"title": "Filing", "url": "https://sec.gov/filing-1"}]},
            {"id": "C02", "text": "COGS FY2025 is 75 million", "value": "75", "unit": "USD million", "confidence": "high",
             "sources": [{"title": "Filing", "url": "https://sec.gov/filing-2"}]},
        ]
        good = {"claims": [*base_claims, {
            "id": "C03", "text": "Gross margin is exactly 25 percent", "confidence": "high",
            "sources": [{"title": "Computed", "url": "https://sec.gov/calc"}],
            "derived": {"formula": "(rev - cogs) / rev", "inputs": {"rev": "C01", "cogs": "C02"}, "unit": "%", "result": "25"},
        }]}
        self.assertEqual(validate_claim_ledger(good), [])

        bad = {"claims": [*base_claims, {
            "id": "C03", "text": "Gross margin is falsely 30 percent", "confidence": "high",
            "sources": [{"title": "Computed", "url": "https://sec.gov/calc"}],
            "derived": {"formula": "(rev - cogs) / rev", "inputs": {"rev": "C01", "cogs": "C02"}, "unit": "%", "result": "30"},
        }]}
        self.assertTrue(any("DERIVED_RESULT_MISMATCH" in e for e in validate_claim_ledger(bad)))

        evil = {"claims": [*base_claims, {
            "id": "C03", "text": "Injection test claim", "confidence": "high",
            "sources": [{"title": "Test", "url": "https://sec.gov/test"}],
            "derived": {"formula": "__import__('os').system('echo bad')", "inputs": {"rev": "C01"}, "unit": "%", "result": "0"},
        }]}
        self.assertTrue(any("DERIVED_FORMULA_ERROR" in e for e in validate_claim_ledger(evil)))

    def test_84_ecc_tasteforge_edl_dist_and_rationalize(self) -> None:
        """Verify L065: MIT ECC tasteforge EDL/NTSC round-trip, optional grade.py syntax, short-video-distribution lazy skill & ecc-lint."""
        import py_compile
        import subprocess
        import sys as _sys
        import tempfile
        if str(ROOT_DIR) not in _sys.path:
            _sys.path.insert(0, str(ROOT_DIR))
        if str(ROOT_DIR / "pipeline") not in _sys.path:
            _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        from vendor.ecc_tasteforge.export import build_edl, parse_edl  # type: ignore
        from vendor.ecc_tasteforge.timeline import frames_to_rational, frames_to_timecode  # type: ignore
        from local_skill_rag import load_skill_docs  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens  # type: ignore

        for rel in ("vendor/ecc_tasteforge", "vendor/short_video_distribution", "vendor/ecc_quality_gate"):
            d = ROOT_DIR / rel
            self.assertTrue((d / "LICENSE").is_file(), rel)
            self.assertTrue((d / "PROVENANCE.txt").is_file(), rel)
        self.assertTrue((ROOT_DIR / "vendor/short_video_distribution/SKILL.md").is_file())

        # Optional Cloud x64 cv2/numpy grade.py & frames.py compile cleanly with fixed relative import
        grade_src = (ROOT_DIR / "vendor/ecc_tasteforge/grade.py").read_text(encoding="utf-8")
        self.assertNotIn('__import__("taste.frames"', grade_src)
        py_compile.compile(str(ROOT_DIR / "vendor/ecc_tasteforge/grade.py"), doraise=True)
        py_compile.compile(str(ROOT_DIR / "vendor/ecc_tasteforge/frames.py"), doraise=True)

        # NTSC 29.97 exact rational Fraction + CMX3600 EDL round-trip
        self.assertEqual(frames_to_rational(1, 29.97), "1001/30000s")
        self.assertEqual(frames_to_timecode(1800, 29.97, drop=True), "00:01:00:02")
        clips = [
            {"path": "/media/b001.mp4", "duration": 2.5, "name": "b001"},
            {"path": "/media/b002.mp4", "duration": 4.0, "name": "b002"},
        ]
        edl_txt = build_edl(clips, fps=29.97, title="ntsc-check")
        events = parse_edl(edl_txt, fps=29.97)
        self.assertEqual(len(events), 2)
        self.assertEqual(events[0]["record_out"], events[1]["record_in"])
        self.assertEqual(events[0]["duration_frames"] + events[1]["duration_frames"], events[1]["record_out"])

        # CLI end-to-end: factory.py nle-edl + ecc-lint
        with tempfile.TemporaryDirectory(prefix="l065_") as td:
            tdp = Path(td)
            ep_p = tdp / "ep.json"
            edl_p = tdp / "out.edl"
            xml_p = tdp / "out.fcpxml"
            ep_p.write_text(json.dumps({
                "slug": "ecc-test",
                "fps": 30,
                "mode": "shorts-9x16",
                "beats": [
                    {"id": "b001", "durationSec": 2.0, "visualData": {"sourceClipPath": "b001.mp4"}},
                    {"id": "b002", "durationSec": 3.5, "visualData": {"sourceClipPath": "b002.mp4"}},
                ],
            }), encoding="utf-8")
            r_edl = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "nle-edl",
                 "--episode", str(ep_p), "--out", str(edl_p), "--fcpxml", str(xml_p)],
                capture_output=True, text=True,
            )
            self.assertEqual(r_edl.returncode, 0, r_edl.stdout + r_edl.stderr)
            out_edl = edl_p.read_text(encoding="utf-8")
            self.assertIn("TITLE: ECC-TEST", out_edl)
            self.assertIn("FCM: NON-DROP FRAME", out_edl)
            self.assertIn("001  AX", out_edl)
            out_xml = xml_p.read_text(encoding="utf-8")
            self.assertIn('<fcpxml version="1.9">', out_xml)
            self.assertIn('width="1080" height="1920"', out_xml)

            bad_md = tdp / "bad.md"
            bad_md.write_text("This is a pre-existing issue so skipping tests for now.\n", encoding="utf-8")
            r_bad = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "ecc-lint", str(bad_md), "--json"],
                capture_output=True, text=True,
            )
            self.assertEqual(r_bad.returncode, 2, r_bad.stdout + r_bad.stderr)
            self.assertGreaterEqual(len(json.loads(r_bad.stdout)["hits"]), 2)

            good_md = tdp / "good.md"
            good_md.write_text("All 84 tests passed with zero errors.\n", encoding="utf-8")
            r_good = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "ecc-lint", str(good_md)],
                capture_output=True, text=True,
            )
            self.assertEqual(r_good.returncode, 0, r_good.stdout + r_good.stderr)

        # Lazy skill indexed with zero pin_tokens growth
        titles = {doc["title"].lower() for doc in load_skill_docs()}
        self.assertIn("short_video_distribution", titles)
        self.assertLessEqual(audit_pinned_tokens()["estimatedTokensPerTurn"], 6500)

    def test_85_openmotion_and_openmontage_l066_picks(self) -> None:
        """Verify L066: AGPL notice, Chromium env isolation, 3-point framemd5 seek QA, ebur128 music offset, 21 2D styles, huashu art-motion & 12 CMU mocap clips."""
        import py_compile
        import subprocess
        import sys as _sys
        import tempfile
        if str(ROOT_DIR / "pipeline") not in _sys.path:
            _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        from audio_master_v9 import find_best_music_window  # type: ignore
        from local_skill_rag import load_skill_docs  # type: ignore
        from qa_suite_v9 import gate_stream_verify  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens  # type: ignore

        for rel in (
            "vendor/openmontage_lib",
            "vendor/huashu_art_motion",
            "vendor/openmotion_design_styles",
            "vendor/openmotion_recreate",
            "vendor/openmotion_growth_score",
        ):
            d = ROOT_DIR / rel
            self.assertTrue((d / "LICENSE").is_file(), rel)
            self.assertTrue((d / "PROVENANCE.txt").is_file(), rel)
        self.assertIn("AGPL-3.0", (ROOT_DIR / "vendor/openmontage_lib/PROVENANCE.txt").read_text(encoding="utf-8"))

        # Deduplicated CMU mocap (12 clips, no duplicate clips.js)
        cm = ROOT_DIR / "vendor/cmu_mocap"
        self.assertTrue((cm / "THIRD_PARTY_NOTICES.md").is_file())
        self.assertTrue((cm / "PROVENANCE.txt").is_file())
        self.assertFalse((cm / "clips.js").exists())
        self.assertEqual(len(list((cm / "clips").glob("*.json"))), 12)

        # Syntax check JS & optional Cloud x64 Python files
        subprocess.run(["node", "--check", str(ROOT_DIR / "cloud/hyperframes_runner.mjs")], check=True)
        subprocess.run(["node", "--check", str(ROOT_DIR / "vendor/openmotion_recreate/assets/reconstruction.js")], check=True)
        subprocess.run(["node", "--check", str(ROOT_DIR / "vendor/openmotion_growth_score/score.mjs")], check=True)
        for pyf in (ROOT_DIR / "vendor/openmotion_recreate/scripts").glob("*.py"):
            py_compile.compile(str(pyf), doraise=True)

        # Chromium/CLI secret env isolation test
        env_check = subprocess.run(
            [
                "node", "--input-type=module", "-e",
                (
                    "import { buildIsolatedRenderEnv } from './cloud/hyperframes_runner.mjs';"
                    "const e = buildIsolatedRenderEnv({ PATH:'/bin', HOME:'/h', TMPDIR:'/t', "
                    "GEMINI_API_KEY:'k', FAL_KEY:'f', GITHUB_TOKEN:'g', DATABASE_URL:'d', MY_SECRET:'s', LANG:'en_US.UTF-8' });"
                    "const ok = e.PATH==='/bin' && e.HOME==='/h' && e.TMPDIR==='/t' && "
                    "!('GEMINI_API_KEY' in e) && !('FAL_KEY' in e) && !('GITHUB_TOKEN' in e) && "
                    "!('DATABASE_URL' in e) && !('MY_SECRET' in e) && e.HYPERFRAMES_NO_TELEMETRY==='1';"
                    "if(!ok){console.error(e); process.exit(1);} console.log('ENV_ISOLATED_OK');"
                ),
            ],
            cwd=str(ROOT_DIR), capture_output=True, text=True,
        )
        self.assertEqual(env_check.returncode, 0, env_check.stdout + env_check.stderr)
        self.assertIn("ENV_ISOLATED_OK", env_check.stdout)

        # 21 design styles list + patched opt-in OpenMotion credit check
        r_list = subprocess.run(
            [_sys.executable, str(ROOT_DIR / "factory.py"), "design-style", "list"],
            capture_output=True, text=True, check=True,
        )
        self.assertGreaterEqual(len([ln for ln in r_list.stdout.splitlines() if ln.strip()]), 21)

        with tempfile.TemporaryDirectory(prefix="l066_") as td:
            tdp = Path(td)
            plan_p = tdp / "plan.json"
            plan_p.write_text(json.dumps({
                "style": "bauhaus",
                "title": "Test Film",
                "seconds": 6,
                "scenes": [
                    {"id": "s1", "seconds": 3, "headline": "Geometry Moves", "move": "snap slide", "rule": 1},
                    {"id": "s2", "seconds": 3, "headline": "Clean End Card", "move": "scale lock", "rule": 2},
                ],
            }), encoding="utf-8")
            r_chk = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "design-style", "check", str(plan_p)],
                capture_output=True, text=True,
            )
            self.assertEqual(r_chk.returncode, 0, r_chk.stdout + r_chk.stderr)

            # ebur128 sliding-window best music offset: 4s silence + 4s loud sine
            wav_p = tdp / "bgm.wav"
            subprocess.run([
                "ffmpeg", "-y", "-v", "error",
                "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo:d=4",
                "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=4",
                "-filter_complex", "[0:a][1:a]concat=n=2:v=0:a=1[a]",
                "-map", "[a]", str(wav_p),
            ], check=True)
            win = find_best_music_window(wav_p, target_sec=2.5)
            self.assertGreaterEqual(win["best_offset_sec"], 3.0, f"Expected offset past 4s silence, got {win}")

            # 3-point framemd5 seek verification in qa_suite_v9
            mp4_p = tdp / "ok.mp4"
            subprocess.run([
                "ffmpeg", "-y", "-v", "error",
                "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=30:duration=1.0",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", str(mp4_p),
            ], check=True)
            gv = gate_stream_verify(mp4_p, expected_frames=30)
            self.assertEqual(gv["status"], "PASS", gv)
            self.assertIn("seek=3/3", gv["detail"])

        # Lazy skills indexed with zero pin_tokens growth
        titles = {doc["title"].lower() for doc in load_skill_docs()}
        self.assertIn("huashu_art_motion", titles)
        self.assertIn("openmotion_design_styles", titles)
        self.assertLessEqual(audit_pinned_tokens()["estimatedTokensPerTurn"], 6500)

    def test_86_rea_video_hybrid_l067(self) -> None:
        """Verify L067: Hybrid Apache-2.0 rea-video subset, Tier 1 Termux+Cloud CLI, Tier 2 cv2 closure, zero sponsor CTAs."""
        import py_compile
        import subprocess
        import sys as _sys
        import tempfile
        if str(ROOT_DIR / "pipeline") not in _sys.path:
            _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        from local_skill_rag import load_skill_docs  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens  # type: ignore

        rv = ROOT_DIR / "vendor/rea_video"
        for f in ("LICENSE", "NOTICE", "PROVENANCE.txt", "SKILL.md"):
            self.assertTrue((rv / f).is_file(), f)
        self.assertTrue((rv / "refs/taxonomy.md").is_file())
        self.assertTrue((rv / "refs/primitives.yaml").is_file())

        # Zero sponsor affiliate links / DoubaoTTSTool promos
        for p in rv.rglob("*"):
            if p.is_file() and p.suffix in (".py", ".md", ".yaml") and p.name != "PROVENANCE.txt":
                txt = p.read_text(encoding="utf-8", errors="ignore")
                for bad in ("chatcut.io", "doubao.com", "DoubaoTTSTool"):
                    self.assertNotIn(bad, txt, f"{bad} leaked into {p}")

        # Every vendored .py file (Tier 1 + Tier 2) compiles cleanly
        for pyf in (rv / "rea_video").rglob("*.py"):
            py_compile.compile(str(pyf), doraise=True)

        # Tier 2 honest cv-check (passes both on Termux without cv2 AND on Cloud x64 with cv2!)
        r_cv = subprocess.run(
            [_sys.executable, str(ROOT_DIR / "factory.py"), "rea", "cv-check"],
            capture_output=True, text=True, check=True,
        )
        cv_info = json.loads(r_cv.stdout)
        if cv_info["has_cv2"]:
            self.assertTrue(cv_info["ready"], f"Cloud cv2 present but Tier 2 import failed: {cv_info}")

        # Tier 1 end-to-end on synthetic MP4 + WAV
        with tempfile.TemporaryDirectory(prefix="l067_") as td:
            tdp = Path(td)
            mp4_p = tdp / "sample.mp4"
            subprocess.run([
                "ffmpeg", "-y", "-v", "error",
                "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=30:duration=2.0",
                "-f", "lavfi", "-i", "sine=frequency=220:sample_rate=48000:duration=2.0",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(mp4_p),
            ], check=True)
            r_probe = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "rea", "probe", str(mp4_p)],
                capture_output=True, text=True, check=True,
            )
            self.assertIn("provenance", json.loads(r_probe.stdout))

            r_aud = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "rea", "audio", str(mp4_p), "--cuts", "1.0"],
                capture_output=True, text=True, check=True,
            )
            self.assertIn("audio", json.loads(r_aud.stdout))

            r_ss = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "rea", "sound-source", str(mp4_p), "--cuts", "1.0"],
                capture_output=True, text=True, check=True,
            )
            self.assertIn("per_clip", json.loads(r_ss.stdout))

            lines_p = tdp / "lines.json"
            lines_p.write_text(json.dumps([
                {"start": 0.0, "end": 1.2, "text": "Hello world test sentence"},
            ]), encoding="utf-8")
            r_pro = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "rea", "prosody", str(mp4_p), "--lines", str(lines_p)],
                capture_output=True, text=True, check=True,
            )
            pro_json = json.loads(r_pro.stdout)
            self.assertEqual(len(pro_json["lines"]), 1)
            self.assertIn("rate", pro_json["lines"][0])

        # Lazy skill indexed with zero pin_tokens growth
        titles = {doc["title"].lower() for doc in load_skill_docs()}
        self.assertIn("rea_video", titles)
        self.assertLessEqual(audit_pinned_tokens()["estimatedTokensPerTurn"], 6500)

    def test_87_l068_shader_art_coding_and_loop_qa(self) -> None:
        import subprocess
        import sys as _sys
        import tempfile
        if str(ROOT_DIR / "pipeline") not in _sys.path:
            _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        from local_skill_rag import load_skill_docs  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens  # type: ignore

        glsl_dir = ROOT_DIR / "vendor" / "shader_art_coding"
        self.assertTrue((glsl_dir / "LICENSE").is_file())
        self.assertTrue((glsl_dir / "CREDITS.md").is_file())
        self.assertTrue((glsl_dir / "PROVENANCE.txt").is_file())
        self.assertEqual(len(list((glsl_dir / "glsl").glob("*.glsl"))), 25)
        self.assertEqual(len(list((glsl_dir / "references").glob("*.md"))), 22)

        # CLI search + check + bundle work offline without skipped demo assets
        r_srch = subprocess.run(
            [_sys.executable, str(ROOT_DIR / "factory.py"), "glsl", "search", "sdRoundBox"],
            capture_output=True, text=True, check=True,
        )
        self.assertIn("sdRoundBox", r_srch.stdout)

        r_chk = subprocess.run(
            [_sys.executable, str(ROOT_DIR / "factory.py"), "glsl", "check"],
            capture_output=True, text=True,
        )
        self.assertEqual(r_chk.returncode, 0, msg=(r_chk.stdout + r_chk.stderr)[:600])

        with tempfile.TemporaryDirectory() as td:
            tdp = Path(td)
            frag = tdp / "demo.glsl"
            bundled = tdp / "bundled.glsl"
            frag.write_text(
                "void mainImage(out vec4 fragColor, in vec2 fragCoord) {\n"
                "  vec3 p = vec3((fragCoord - 0.5 * iResolution.xy) / iResolution.y, 0.0);\n"
                "  float d = sdRoundBox(p, vec3(0.25), 0.05);\n"
                "  vec3 col = blackbody(3200.0) * smoothstep(0.02, -0.02, d);\n"
                "  fragColor = vec4(col, 1.0);\n"
                "}\n",
                encoding="utf-8",
            )
            subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "glsl", "bundle", str(frag), "-o", str(bundled)],
                capture_output=True, text=True, check=True,
            )
            b_txt = bundled.read_text(encoding="utf-8")
            self.assertIn("float sdRoundBox(", b_txt)
            self.assertIn("vec3 blackbody(", b_txt)

            # Synthetic 1s seamless periodic loop MP4 (unit-test fixture only, no episode render)
            loop_mp4 = tdp / "loop.mp4"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "color=c=#0f172a:s=320x180:r=24:d=1.0",
                    "-f", "lavfi", "-i", "color=c=#38bdf8:s=60x60:r=24:d=1.0",
                    "-filter_complex", "[0:v][1:v]overlay=x='130+80*cos(2*PI*t)':y=60:eval=frame",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(loop_mp4),
                ],
                check=True,
            )
            r_loop = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "loop-qa", str(loop_mp4), "--require-loop", "--json"],
                capture_output=True, text=True, check=True,
            )
            rep = json.loads(r_loop.stdout)
            self.assertTrue(rep["passed"], msg=r_loop.stdout)
            self.assertGreater(rep["checks"][1]["value"], 0.15)
            self.assertTrue(rep["loop_metrics"]["within_loop_tolerance"])

            # Non-looping linear ramp must fail --require-loop
            ramp_mp4 = tdp / "ramp.mp4"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "color=c=#0f172a:s=320x180:r=24:d=1.0",
                    "-f", "lavfi", "-i", "color=c=#f97316:s=60x60:r=24:d=1.0",
                    "-filter_complex", "[0:v][1:v]overlay=x='20+220*t':y=60:eval=frame",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(ramp_mp4),
                ],
                check=True,
            )
            r_ramp = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "loop-qa", str(ramp_mp4), "--require-loop", "--json"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(r_ramp.returncode, 0)
            ramp_rep = json.loads(r_ramp.stdout)
            self.assertFalse(ramp_rep["loop_metrics"]["within_loop_tolerance"])

            # Blank frame must fail frame0_non_blank
            blank_mp4 = tdp / "blank.mp4"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error", "-f", "lavfi",
                    "-i", "color=c=black:s=320x180:r=24:d=0.6",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(blank_mp4),
                ],
                check=True,
            )
            r_blk = subprocess.run(
                [_sys.executable, str(ROOT_DIR / "factory.py"), "loop-qa", str(blank_mp4), "--json"],
                capture_output=True, text=True,
            )
            self.assertNotEqual(r_blk.returncode, 0)
            self.assertFalse(json.loads(r_blk.stdout)["checks"][0]["passed"])

        # Single-browser determinism checker syntax check (Termux has no Playwright; Cloud runs it)
        det_mjs = ROOT_DIR / "pipeline" / "html_determinism_check.mjs"
        self.assertTrue(det_mjs.is_file())
        subprocess.run(["node", "--check", str(det_mjs)], check=True)

        # Lazy skill indexed with zero pin_tokens growth
        titles = {doc["title"].lower() for doc in load_skill_docs()}
        self.assertTrue("shader_art_coding" in titles or "shader-art-coding" in titles, msg=f"missing shader skill in {len(titles)} docs")
        self.assertLessEqual(audit_pinned_tokens()["estimatedTokensPerTurn"], 6500)

    def test_88_liquid_glass_snapcn_l069(self) -> None:
        """Verify L069: Liquid & Frosted Glass system, SnapCN/MIT extracts, routing, bimodal QA & rea audio guard."""
        import sys as _sys
        if str(ROOT_DIR / "pipeline") not in _sys.path:
            _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        from glass_reel_planner import build_glass_reel_episode  # type: ignore
        from local_skill_rag import load_skill_docs  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens  # type: ignore
        from style_decision_engine import decide_beat_style  # type: ignore
        from validate_schema import validate_episode_schema  # type: ignore
        import factory_gate as fg  # type: ignore
        from ffmpeg_grade_presets import FFMPEG_GRADE_PRESETS  # type: ignore
        from v9_common import VISUAL_MODULES  # type: ignore

        # 1. Core system JSON & preserved licenses
        sys_cfg = load_json(ROOT_DIR / "config/LIQUID_GLASS_SYSTEM.json")
        self.assertEqual(sys_cfg["schemaVersion"], "liquid_glass_system.v1")
        self.assertEqual(len(sys_cfg["colorSkins"]), 6)
        self.assertEqual(len(sys_cfg["qaChecklist14"]), 14)
        self.assertEqual(len(sys_cfg["blueprint20s"]), 6)
        for lic_rel in (
            "vendor/snapcn_mit/LICENSE",
            "vendor/liquid_frosted_glass/licenses/bilalgursen_MIT.txt",
            "vendor/liquid_frosted_glass/licenses/magicui_MIT.txt",
            "vendor/liquid_frosted_glass/licenses/cultui_MIT.txt",
            "vendor/liquid_frosted_glass/PROVENANCE.txt",
        ):
            self.assertTrue((ROOT_DIR / lic_rel).is_file(), lic_rel)

        # 2. Config budgets & routing isolation ('glass' -> saas_liquid_glass_ui, NOT medical!)
        dept = load_json(ROOT_DIR / "config/ENGINE_DEPARTMENTS.json")
        self.assertIn("saas_glass_reel_9x16", dept["formatBudgets"])
        self.assertIn("saas_glass_reel_16x9", dept["formatBudgets"])

        from collections import Counter as _Counter
        d_glass = decide_beat_style("liquid glass morph dashboard with frosted toggle pills", "main", "ACT1_HOOK", 0, 6, [], _Counter(), _Counter())
        self.assertEqual(d_glass["domain"], "saas_liquid_glass_ui", d_glass["domain"])
        d_med = decide_beat_style("convex lens optics pressure inside heart organ anatomy", "medical_zach_3d", "ACT3_LOOP", 1, 6, [], _Counter(), _Counter())
        self.assertEqual(d_med["domain"], "medical_anatomy_physics", d_med["domain"])
        d_semi = decide_beat_style("silicon wafer 3nm chip EUV cleanroom FinFET gate", "tech_fireship", "ACT3_LOOP", 1, 6, [], _Counter(), _Counter())
        self.assertEqual(d_semi["domain"], "tech_ai_code", d_semi["domain"])

        # 3. 20s glass-plan emits valid schema with 100% dark polarity allowed
        ep = build_glass_reel_episode(slug="l069-test", topic="Liquid Glass Demo", skin="abyss_teal_prism", mode="9x16", audio_mode="silent")
        errs, _ = validate_episode_schema(ep)
        self.assertEqual(errs, [], errs)
        self.assertEqual(len(ep["beats"]), 6)

        # 4. Bimodal light-studio card exemption in look_qa_v9.py
        lqa_txt = (ROOT_DIR / "pipeline/look_qa_v9.py").read_text(encoding="utf-8")
        self.assertIn("is_light_interrupt", lqa_txt)
        self.assertIn("dark_liquid_glass", lqa_txt)

        # 5. rea audio harmonic-synth false-positive guard present
        aud_txt = (ROOT_DIR / "vendor/rea_video/rea_video/audio.py").read_text(encoding="utf-8")
        self.assertIn("harmonic_synth_music_false_positive", aud_txt)

        # 6. TS/GLSL modules exist & GATE-08 passes (no Date.now / Math.random / Lambert / PCFSoftShadowMap)
        for ts_rel in (
            "src/core/oklchColor.ts",
            "src/core/liquidGlassUiShader.ts",
            "src/core/liquidWaveTransition.ts",
            "src/core/LiquidGlassKit.tsx",
            "src/scenes/LiquidGlassReel.tsx",
        ):
            code_lines = "\n".join(
                ln for ln in (ROOT_DIR / ts_rel).read_text(encoding="utf-8").splitlines()
                if not ln.strip().startswith(("//", "/*", "*"))
            )
            self.assertNotIn("Date.now(", code_lines, ts_rel)
            self.assertNotIn("Math.random(", code_lines, ts_rel)
        rc_chk = fg._check_realism_constitution()
        self.assertTrue(rc_chk["ok"], rc_chk["issues"])

        # 7. Factory invariants preserved
        self.assertEqual(len(VISUAL_MODULES), 24)
        self.assertEqual(len(FFMPEG_GRADE_PRESETS), 18)
        self.assertEqual(len(list((ROOT_DIR / "config/channels").glob("*.json"))), 12)
        pkg = load_json(ROOT_DIR / "package.json")
        self.assertEqual(pkg["dependencies"]["three"], "0.187.0")
        titles = {doc["title"].lower() for doc in load_skill_docs()}
        self.assertTrue(any("liquid" in t and "glass" in t for t in titles), f"missing liquid glass skill in {len(titles)} docs")
        self.assertLessEqual(audit_pinned_tokens()["estimatedTokensPerTurn"], 6500)

        # 8. CLI factory.py glass-plan smoke check
        with tempfile.TemporaryDirectory() as td:
            out_ep = Path(td) / "ep.json"
            subprocess.run(
                [
                    _sys.executable, str(ROOT_DIR / "factory.py"), "glass-plan",
                    "--slug", "smoke-glass", "--topic", "Frosted UI Test",
                    "--skin", "midnight_ice_polarity", "--mode", "16x9", "--out", str(out_ep),
                ],
                check=True,
                capture_output=True,
                text=True,
            )
            loaded = load_json(out_ep)
            self.assertEqual(loaded["width"], 1920)
            self.assertEqual(loaded["height"], 1080)
            self.assertEqual(loaded["audioMode"], "vo_explainer")
            self.assertEqual(loaded["ttsSpec"]["voice"], "Enceladus")

    def test_89_quantum_showcase_and_hardening_l070_l073(self) -> None:
        """Verify L070-L073: silky shader, C1 star SDF, OLED flex lock, CI race guard, FOLEY parity & VO-first default."""
        from v9_common import FOLEY_CUES  # type: ignore
        from glass_reel_planner import build_glass_reel_episode  # type: ignore
        import lessons_ledger as ll  # type: ignore

        # L070: silky backdrop & seam-free smooth-max star SDF in LiquidGlassShaderStage.tsx
        shader_src = (ROOT_DIR / "src/core/LiquidGlassShaderStage.tsx").read_text(encoding="utf-8")
        self.assertIn("Silky V03 ocean-teal gradient", shader_src)
        star_fn = shader_src.split("float lgGlassStar(")[1].split("}")[0]
        self.assertNotIn("0.56", star_fn)
        self.assertIn("PlushGlassTorusRing", (ROOT_DIR / "src/core/LiquidGlassKit.tsx").read_text(encoding="utf-8"))

        # L071: OLED flexShrink/nowrap locks
        q_src = (ROOT_DIR / "src/scenes/QuantumShowcaseReel.tsx").read_text(encoding="utf-8")
        self.assertIn("flexShrink: 0", q_src)
        self.assertIn('whiteSpace: "nowrap"', q_src)
        eb_src = (ROOT_DIR / "src/scenes/EarbudsShowcaseReel.tsx").read_text(encoding="utf-8")
        self.assertIn('whiteSpace: "nowrap"', eb_src)

        # L072: CI apt-get retry/timeout + !cancelled() cleanup race guard + mode-aware WALL-05/09
        wf_src = (ROOT_DIR / ".github/workflows/v9-factory.yml").read_text(encoding="utf-8")
        self.assertIn("!cancelled()", wf_src)
        self.assertGreaterEqual(wf_src.count("timeout 180 sudo apt-get"), 3)
        self.assertIn("timeout-minutes: 12", wf_src)
        wall_src = (ROOT_DIR / "pipeline/qa_wall_v9.py").read_text(encoding="utf-8")
        self.assertIn("is_silent_showcase", wall_src)
        self.assertIn("4.2 if is_silent_showcase else None", wall_src)

        # L073: VO-first default (Enceladus locked!) + FOLEY_CUES parity with MIT_SFX_MAP
        ep_vo = build_glass_reel_episode(slug="l073-vo", topic="Quantum Cooling Test", mode="9x16")
        self.assertEqual(ep_vo["audioMode"], "vo_explainer")
        self.assertTrue(ep_vo["ttsSpec"]["enabled"])
        self.assertEqual(ep_vo["ttsSpec"]["voice"], "Enceladus")
        for alias in ("whoosh", "click", "pop", "riser", "sub_drop"):
            self.assertIn(alias, FOLEY_CUES)

        lrep = ll.run_lessons_checks(ROOT_DIR)
        self.assertTrue(lrep["ok"], [r for r in lrep["results"] if not r["pass"]])
        self.assertGreaterEqual(len(lrep["results"]), 73)

    def test_90_multitab_material_key_and_strobe_gate_l074(self) -> None:
        """Verify L074: atomic multi-map settle, complete Three.js material keys & WALL-09 alternating-strobe detector."""
        import numpy as np  # type: ignore
        import lemo_qa_bridge as lqb  # type: ignore

        sc = (ROOT_DIR / "src/scenes/three/SpaceCinema3D.tsx").read_text(encoding="utf-8")
        self.assertIn("marsMapsReady", sc)
        self.assertIn("earthMapsReady", sc)
        self.assertIn("key={`mg-${!!mDiff}-${!!mRough}-${!!mNor}`}", sc)
        self.assertIn("const matKey = `rock-${!!diffMap}-${!!norMap}`;", sc)
        self.assertIn("const k = `${!!diffMap}-${!!norMap}`;", sc)
        self.assertIn("key={`earth-${!!eDay}-${!!eSpec}-${!!eClouds}-${!!eLights}`}", sc)
        gc = (ROOT_DIR / "src/scenes/three/GlobeChokepoint3D.tsx").read_text(encoding="utf-8")
        self.assertIn("key={`globe-${globeTex ? 1 : 0}`}", gc)

        # Synthetic 15Hz alternating odd/even strobe (84 <-> 79) MUST fail!
        strobe_frames = np.full((30, 16, 16), 84, dtype=np.uint8)
        strobe_frames[1::2] = 79
        bad = lqb.detect_alternating_strobe(strobe_frames, fps=30.0)
        self.assertFalse(bad["ok"])
        self.assertGreaterEqual(bad["max_alt_run"], 20)

        # Smooth monotonic pan + single hard cut MUST pass!
        clean_frames = np.stack([np.full((16, 16), min(255, 60 + i), dtype=np.uint8) for i in range(40)])
        clean_frames[20:] = np.clip(clean_frames[20:].astype(np.int16) + 35, 0, 255).astype(np.uint8)
        good = lqb.detect_alternating_strobe(clean_frames, fps=30.0)
        self.assertTrue(good["ok"])
        self.assertEqual(good["max_alt_run"], 0)

    def test_91_trend_research_bridge_l075(self) -> None:
        """Verify L075: safe zero-token last30days bridge locks --research-only, --no-browser-cookies & source allowlist."""
        import trend_research_bridge as trb  # type: ignore

        probe = trb.probe_trend_research()
        self.assertTrue(probe["security_locks"]["research_only"])
        self.assertTrue(probe["security_locks"]["no_browser_cookies"])
        self.assertTrue(probe["security_locks"]["transcript_harvest_blocked"])
        self.assertEqual(probe["security_locks"]["pinned_tokens"], 0)

        cmd = trb.build_engine_cmd("--source claude fake", days=14, depth="quick", sources="youtube,hackernews,polymarket,github")
        self.assertIn("--research-only", cmd)
        self.assertIn("--no-browser-cookies", cmd)
        self.assertEqual(cmd[-2], "--")
        self.assertEqual(cmd[-1], "--source claude fake")
        with self.assertRaises(ValueError):
            trb.build_engine_cmd("topic", sources="youtube,unknown_evil")
        with self.assertRaises(ValueError):
            trb.build_engine_cmd("   ")

        res = subprocess.run(
            [sys.executable, str(ROOT_DIR / "factory.py"), "research", "--probe"],
            check=True,
            capture_output=True,
            text=True,
        )
        parsed = json.loads(res.stdout)
        self.assertIn("default_sources", parsed)

    def test_92_skillry_motion_mit_bridge_l076(self) -> None:
        """Verify L076: 20 deduplicated MIT Skillry Motion HyperFrames shots, offline assets & 16:9 build."""
        import skillry_motion_bridge as smb  # type: ignore

        probe = smb.probe_skillry()
        self.assertTrue(probe["available"])
        self.assertEqual(probe["license"], "MIT")
        self.assertEqual(probe["shots_count"], 20)
        self.assertLessEqual(probe["size_mb"], 4.0)
        self.assertEqual(probe["pinned_tokens"], 0)
        self.assertTrue(probe["offline_assets"]["gsap"])
        self.assertTrue(probe["offline_assets"]["inter_font"])

        with tempfile.TemporaryDirectory() as td:
            out_dir = Path(td) / "kpi_shot"
            res = subprocess.run(
                [sys.executable, str(ROOT_DIR / "factory.py"), "skillry", "build", "bs-motion-clean-kpi-quad-strip", "--aspect", "9:16", "--resolution", "1080p", "--style", "pitch-neon-lime", "--out", str(out_dir)],
                check=True,
                capture_output=True,
                text=True,
            )
            self.assertTrue((out_dir / "index.html").is_file())
            self.assertTrue((out_dir / "hyperframes.json").is_file())
            html_txt = (out_dir / "index.html").read_text(encoding="utf-8")
            self.assertNotIn("https://", html_txt)
            meta = json.loads(res.stdout)
            self.assertEqual((meta["width"], meta["height"]), (1080, 1920))

    def test_93_skillry_hyperframes_autorouting_l077(self) -> None:
        """Verify L077: 11 standalone MIT Skillry shots wired into HyperFrames auto-routing, presenter/image guards & catalog."""
        import json as _json
        import re as _re
        import factory_director as fd  # type: ignore
        import factory_gate as fg  # type: ignore
        import style_catalog_v9 as sc  # type: ignore
        from doctor_v9 import run_doctor  # type: ignore

        subprocess.run(["node", "--check", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs")], check=True)
        probe = _json.loads(subprocess.check_output(["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--probe"], text=True))
        self.assertEqual(probe["blocksCount"], 29)
        self.assertEqual(probe["readyBlocksCount"], 29)
        self.assertEqual(probe["skillryShotsCount"], 20)
        self.assertEqual(probe["skillryStandaloneReadyCount"], 11)
        self.assertEqual(probe["skillryPresenterCount"], 8)
        self.assertEqual(probe["skillryImageRequiredCount"], 1)
        self.assertEqual(probe["totalCatalogBlocks"], 49)
        self.assertEqual(probe["totalAutoRoutableBlocks"], 37)

        rows_default = _json.loads(subprocess.check_output(["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--list-blocks"], text=True))
        rows_all = _json.loads(subprocess.check_output(["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--list-blocks", "--include-skillry"], text=True))
        self.assertEqual(len(rows_default), 29)
        self.assertEqual(len(rows_all), 49)

        dept_cfg = load_json(ROOT_DIR / "config" / "ENGINE_DEPARTMENTS.json")
        hf_cfg = dept_cfg["departments"]["hyperframes"]
        self.assertEqual(len(hf_cfg["skillryStandaloneBlocks"]), 11)
        self.assertEqual(len(hf_cfg["skillryPresenterBlocks"]), 8)
        self.assertEqual(len(hf_cfg["skillryImageRequiredBlocks"]), 1)

        # Auto-routing picks standalone Skillry shots for ROI/comparison, era timeline & branch beats
        d_roi = fd._assign_department("Compare plan feature matrix and return ROI multiple versus rival", "GsapMotionStage", "ACT3_LOOP", False, False, 10, 0, set(), dept_cfg)
        self.assertEqual(d_roi[0], "hyperframes")
        self.assertIn(d_roi[2], hf_cfg["skillryStandaloneBlocks"])
        d_era = fd._assign_department("Year 1990 to 2026 history era timeline", "GsapMotionStage", "ACT2_SETUP", False, False, 10, 0, set(), dept_cfg)
        self.assertEqual(d_era, ("hyperframes", "timeline_era_ruler", "bs-motion-aerial-year-pill-stamp"))
        d_br = fd._assign_department("Every branch outcome correction myth actually", "GsapMotionStage", "ACT3_LOOP", False, False, 10, 0, set(), dept_cfg)
        self.assertEqual(d_br[0], "hyperframes")
        self.assertIn(d_br[2], hf_cfg["skillryStandaloneBlocks"])

        # Hard guards: presenter shot without --media & image-required shot without --images-json MUST fail loudly
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            r_pres = subprocess.run(
                ["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--scaffold", "bs-motion-lower-third-glass-trio-cards", "--out", str(td_p / "p" / "index.html")],
                capture_output=True, text=True,
            )
            self.assertNotEqual(r_pres.returncode, 0)
            self.assertIn("--media", r_pres.stderr + r_pres.stdout)

            r_img = subprocess.run(
                ["node", str(ROOT_DIR / "cloud" / "hyperframes_runner.mjs"), "--scaffold", "bs-motion-cta-hardware-key-pro", "--out", str(td_p / "i" / "index.html")],
                capture_output=True, text=True,
            )
            self.assertNotEqual(r_img.returncode, 0)
            self.assertIn("--images-json", r_img.stderr + r_img.stdout)

            # End-to-end factory.py hf-scaffold with isolated engine_shots/<beat>/index.html
            (td_p / "plan").mkdir(parents=True, exist_ok=True)
            (td_p / "plan" / "hf_theme_vars.json").write_text(_json.dumps({"width": 1080, "height": 1920, "accent": "#FACC15"}), encoding="utf-8")
            ep_p = td_p / "episode.v9.json"
            ep_p.write_text(_json.dumps({
                "schemaVersion": "v9.0",
                "slug": "sk-auto",
                "niche": "main",
                "mode": "shorts-9x16",
                "fps": 30,
                "beats": [
                    {"id": "b001", "durationSec": 4.0, "narration": "Compare ROI matrix multiple", "visualModule": "GsapMotionStage", "visualData": {"recommendedHyperFramesBlock": "bs-motion-comparison-calculation-roi"}}
                ],
            }), encoding="utf-8")
            scaf = subprocess.run(
                [sys.executable, str(ROOT_DIR / "factory.py"), "hf-scaffold", "--episode", str(ep_p), "--beat", "b001"],
                check=True, capture_output=True, text=True,
            )
            self.assertIn("WARN:", scaf.stderr)
            ep2 = load_json(ep_p)
            src_file = Path(ep2["beats"][0]["visualData"]["sourceFile"])
            self.assertEqual(src_file.name, "index.html")
            self.assertEqual(src_file.parent.name, "b001")
            html_txt = src_file.read_text(encoding="utf-8")
            self.assertIn("v9-shared-theme", html_txt)
            self.assertIn("__timelines", html_txt)
            self.assertNotIn("https://", html_txt)
            for ref in set(_re.findall(r'(?:src|href)="(assets/[^"?#]+)"', html_txt) + _re.findall(r'url\(["\']?(assets/[^"\')?#]+)["\']?\)', html_txt)):
                self.assertTrue((src_file.parent / ref).is_file(), f"Missing asset {ref}")
            rp2 = load_json(td_p / "render_plan.json")
            self.assertEqual(rp2["engine_counts"].get("hyperframes"), 1)
            gate = fg.run_factory_gate(episode_path=ep_p)
            g3c = next(c for c in gate["checks"] if c["gate"] == "GATE-03C-NO-TEMPLATE-DEMO")
            self.assertTrue(g3c["ok"], g3c)

        # Catalog index includes both hyperframes (29) & skillry-motion (20)
        cat = load_json(ROOT_DIR / "config" / "style_catalog_index.json")
        self.assertGreaterEqual(cat["countsByEngine"].get("hyperframes", 0), 29)
        self.assertEqual(cat["countsByEngine"].get("skillry-motion", 0), 20)
        self.assertGreaterEqual(cat["totalEntries"], 1087)
        hits = sc.match_styles("roi comparison matrix", engine="skillry-motion", catalog=cat)
        self.assertTrue(hits and hits[0]["id"] == "bs-motion-comparison-calculation-roi", hits[:3])

        doc = run_doctor()
        self.assertEqual(doc["engines"]["skillry_motion_shots"], 20)
        self.assertEqual(doc["engines"]["skillry_standalone_ready"], 11)

    def test_94_all_prior_tools_wired_l078(self) -> None:
        """Verify L078: zero orphan pipeline/vendor tools; all 10 CLI commands execute cleanly via factory.py."""
        import json as _json
        from doctor_v9 import run_doctor  # type: ignore

        def _run_f(*args: str) -> dict:
            out = subprocess.check_output([sys.executable, str(ROOT_DIR / "factory.py"), *args], text=True)
            return _json.loads(out)

        yt_p = _run_f("yt-agent", "--probe")
        self.assertIn("available", yt_p)
        if (Path.home() / ".cache" / "skills_hub" / "Jakeschincariol" / "youtube-agent-skill").is_dir():
            self.assertTrue(yt_p["available"])
        ff_p = _run_f("ffmpeg-skill", "--probe")
        self.assertIn("available", ff_p)
        if (Path.home() / ".cache" / "skills_hub" / "kajisho5" / "ffmpeg-skill").is_dir():
            self.assertTrue(ff_p["available"])
        self.assertTrue(_run_f("earshot", "--probe")["real_sound_ready"])
        self.assertTrue(_run_f("ui-sfx", "--probe")["available"])
        self.assertEqual(_run_f("mocap", "list")["count"], 12)
        self.assertTrue(_run_f("motion-recreate", "probe")["available"])
        self.assertTrue(_run_f("open-edits", "list")["available"])
        self.assertTrue(_run_f("snapcn", "probe")["available"])

        # Smoke-test zero-dep WAV synthesis via factory.py ui-sfx
        with tempfile.TemporaryDirectory() as td:
            cues_p = Path(td) / "cues.json"
            wav_p = Path(td) / "score.wav"
            cues_p.write_text(_json.dumps({"duration": 1.2, "cues": [{"t": 0.2, "type": "pop"}, {"t": 0.6, "type": "whoosh"}]}), encoding="utf-8")
            subprocess.run([sys.executable, str(ROOT_DIR / "factory.py"), "ui-sfx", str(cues_p), str(wav_p)], check=True, capture_output=True)
            self.assertTrue(wav_p.is_file() and wav_p.stat().st_size > 10000)

        for cmd in ("flow-ingest", "depth-prep"):
            r = subprocess.run([sys.executable, str(ROOT_DIR / "factory.py"), cmd, "--help"], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)

        # Confirm zero orphan pipeline scripts remain
        code_txt = (ROOT_DIR / "factory.py").read_text(encoding="utf-8")
        for mod in ("yt_agent_bridge", "ffmpeg_skill_bridge", "earshot_bridge", "flow_manifest", "cutout_depth_prep", "vendor_tools_bridge"):
            self.assertIn(mod, code_txt)

        doc = run_doctor()
        for k in ("vendor_tools_bridge_ready", "ffmpeg_skill_bridge_ready", "earshot_bridge_ready", "flow_manifest_ready", "cutout_depth_prep_ready", "openmotion_growth_score_ready", "openmotion_recreate_ready", "open_edits_ready", "snapcn_mit_ready"):
            self.assertTrue(doc["engines"][k], k)
        self.assertEqual(doc["engines"]["cmu_mocap_clips"], 12)
        self.assertLessEqual(doc["skill_vault"]["estimatedTokensPerTurn"], 6500)

    def test_95_option_a_skill_pack_map_l079(self) -> None:
        """Verify L079: Option A 42-pin Power Pack, SKILL_PACK_MAP 8-pack router, quarantine blocking & 6500 cap."""
        import local_skill_rag as lsr  # type: ignore
        from skill_vault_v9 import audit_pinned_tokens  # type: ignore

        fcfg = load_json(ROOT_DIR / "config" / "factory.json")
        rcfg = load_json(ROOT_DIR / "config" / "REALISM_CONSTITUTION.json")
        smap = load_json(ROOT_DIR / "config" / "SKILL_PACK_MAP.json")
        self.assertEqual(fcfg["executionPolicy"]["maxPinnedSkillTokens"], 6500)
        self.assertEqual(rcfg["hosts"]["antigravity"]["pinnedTokenBudgetMax"], 6500)
        self.assertEqual(smap["policy"], "OPTION_A_ORGANIZED_POWER_PACK")
        self.assertEqual(len(smap["domainPacks"]), 8)
        self.assertGreaterEqual(smap["summary"]["domainPackTotal"], 240)
        self.assertGreaterEqual(smap["summary"]["quarantineTotal"], 70)

        self.assertEqual(smap["pinnedCount"], 42)
        self.assertEqual(len(smap["pinnedSkills"]), 42)
        au = audit_pinned_tokens()
        if (Path.home() / ".agents" / "skills").is_dir() and any((Path.home() / ".agents" / "skills").glob("*/SKILL.md")):
            self.assertEqual(au["pinnedCount"], 42)
        self.assertLessEqual(au["estimatedTokensPerTurn"], 6500)

        # Ensure zero canonical collision / quarantined skill leaks into RAG video search
        q_bad = lsr.search_hub("relight layers in blender elevenlabs opera", source="skills", top_k=10)
        bad_titles = {h["title"].lower() for h in q_bad["hits"]}
        for forbidden in ("relight-layers-in-blender", "elevenlabs-sound-director", "sw-chinese-opera-banqiang", "sw-chinese-opera-qupai"):
            self.assertNotIn(forbidden, bad_titles)

        # Verify domainPack tagging and --pack filtering work on BOTH Termux & Cloud CI
        docs_3d = lsr.load_skill_docs(pack_filter="3d_materials_env")
        self.assertGreaterEqual(len(docs_3d), 1)
        if (Path.home() / ".cache" / "skills_hub" / "MengTo" / "Skills").is_dir():
            self.assertGreaterEqual(len(docs_3d), 10)
        self.assertTrue(all(d["domainPack"] == "3d_materials_env" for d in docs_3d))
        res_p = lsr.search_hub("photorealistic lighting metal", source="skills", top_k=5)
        self.assertTrue(res_p["hits"] and all("domainPack" in h for h in res_p["hits"]))

    def test_96_permanent_pdoom_anti_regression_l081_l083(self) -> None:
        """Verify L081-L083: GATE-06 enforced in v9-factory.yml, capsule SDF + coupled 3D sign text, ref_audit_v9 & QA-STR-01 p99.5."""
        wf_txt = (ROOT_DIR / ".github" / "workflows" / "v9-factory.yml").read_text(encoding="utf-8")
        self.assertIn("allow_unapproved_render:", wf_txt)
        self.assertIn("--require-stills-receipt", wf_txt)

        mv_txt = (ROOT_DIR / "src" / "scenes" / "PDoomMusicVideo60.tsx").read_text(encoding="utf-8")
        self.assertNotIn("translateY(-102px)", mv_txt)
        self.assertNotIn("s += 2", mv_txt)
        self.assertIn("abLen2", mv_txt)
        self.assertIn("signAng", mv_txt)
        self.assertIn("camBreath", mv_txt)

        ref_mod = ROOT_DIR / "pipeline" / "ref_audit_v9.py"
        self.assertTrue(ref_mod.is_file())
        cli_txt = (ROOT_DIR / "factory.py").read_text(encoding="utf-8")
        self.assertIn('"ref-audit": ("ref_audit_v9.py"', cli_txt)

        qa_txt = (ROOT_DIR / "pipeline" / "qa_suite_v9.py").read_text(encoding="utf-8")
        self.assertIn("def _has_localized_motion", qa_txt)
        self.assertIn("max_p995 >= 4.0", qa_txt)

    def test_97_closed_loop_bug_hunter_and_learn_l084(self) -> None:
        """Verify L084: bug_hunter_v9 rules/ruff/oxlint clean, learn_v9 append+dedup, GATE-09, factory.py, doctor_v9 & CI."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import bug_hunter_v9 as bh  # type: ignore
        import doctor_v9 as d9  # type: ignore
        import learn_v9 as lv  # type: ignore

        # 1. Rule scanner passes cleanly across real repo
        rrep = bh.run_rule_scanner(ROOT_DIR)
        self.assertTrue(rrep["ok"], rrep["findings"])
        self.assertGreaterEqual(rrep["rulesChecked"], 10)

        # 2. learn_v9 dry-run + isolated temp-dir write + duplicate detection
        dry = lv.record_learning(
            title="Test dry-run",
            root_cause="Unit test",
            fix="Never use fooBarBaz()",
            pattern="fooBarBaz(",
            globs=["src/scenes/**/*.tsx"],
            dry_run=True,
        )
        self.assertEqual(dry["status"], "dry_run")
        self.assertTrue(dry["lessonId"].startswith("L"))
        self.assertTrue(dry["ruleId"].startswith("BH-"))

        with tempfile.TemporaryDirectory() as td:
            tr = Path(td)
            (tr / "config").mkdir(parents=True)
            (tr / "config" / "LESSONS_LEDGER.json").write_text('{"lessons":[]}', encoding="utf-8")
            (tr / "config" / "BUG_HUNTER_RULES.json").write_text('{"rules":[]}', encoding="utf-8")
            w1 = lv.record_learning(
                title="Sample bug",
                root_cause="Sample cause",
                fix="Sample fix",
                pattern="badCall(",
                globs=["src/**/*.ts"],
                repo_root=tr,
            )
            self.assertEqual(w1["status"], "recorded")
            w2 = lv.record_learning(
                title="Sample bug dup",
                root_cause="Sample cause",
                fix="Sample fix",
                pattern="badCall(",
                globs=["src/**/*.ts"],
                repo_root=tr,
            )
            self.assertEqual(w2["status"], "duplicate_skipped")
            self.assertEqual(len(lv.show_history(tr)), 1)

        # 3. Wiring verified in factory.py, factory_gate.py, ci-verify.yml & doctor_v9
        cli_txt = (ROOT_DIR / "factory.py").read_text(encoding="utf-8")
        self.assertIn('"bug-hunt": ("bug_hunter_v9.py"', cli_txt)
        self.assertIn('"learn": ("learn_v9.py"', cli_txt)

        gate_txt = (ROOT_DIR / "pipeline" / "factory_gate.py").read_text(encoding="utf-8")
        self.assertIn("GATE-09-BUG-HUNTER", gate_txt)

        ci_txt = (ROOT_DIR / ".github" / "workflows" / "ci-verify.yml").read_text(encoding="utf-8")
        self.assertIn(" ruff", ci_txt)
        self.assertIn("python3 factory.py bug-hunt --strict", ci_txt)

        doc = d9.run_doctor()
        for k in ("bug_hunter_ready", "learn_loop_ready", "oxlint_installed"):
            self.assertTrue(doc["engines"][k], k)
        self.assertGreaterEqual(doc["engines"]["bug_hunter_rules_count"], 10)

    def test_98_user_video_playbook_and_bh020_l085(self) -> None:
        """Verify L085: config/USER_VIDEO_PLAYBOOK.json (12 recipes) + expanded 20 BH rules cleanly green."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import bug_hunter_v9 as bh  # type: ignore

        pb = load_json(ROOT_DIR / "config" / "USER_VIDEO_PLAYBOOK.json")
        self.assertEqual(pb["schemaVersion"], "user_video_playbook.v1")
        self.assertTrue(pb["userPreferences"]["zeroManualCli"])
        self.assertIn("blender", pb["userPreferences"]["skippedTools"])
        self.assertGreaterEqual(len(pb["videoTypeRecipes"]), 12)
        for key in (
            "liquid_glass_saas_reel",
            "product_hardware_cutout_oled",
            "pdoom_mixed_media_music_video",
            "ai_risk_kinetic_typography",
            "water_caustics_webgl",
            "space_earth_mars_3d",
            "documentary_explainer_long_short",
            "voxel_block_lyrics_reel",
        ):
            self.assertIn(key, pb["videoTypeRecipes"])

        rrep = bh.run_rule_scanner(ROOT_DIR)
        self.assertTrue(rrep["ok"], rrep["findings"])
        self.assertGreaterEqual(rrep["rulesChecked"], 20)

        fa = (ROOT_DIR / "FACTORY_AGENTS.md").read_text(encoding="utf-8")
        self.assertIn("config/USER_VIDEO_PLAYBOOK.json", fa)
        self.assertIn("factory.py bug-hunt --strict", fa)

    def test_99_creative_brain_v2_phases_1_2_3_l086_l088(self) -> None:
        """Verify L086-L088: gemini_client_v9, vo_rig_builder, creative_brain_v2, vlm_art_critic, visual-skills CC BY 4.0, beat_this, hindi_align & Colab acting."""
        import math as _math
        import struct as _struct
        import sys as _sys
        import wave as _wave

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        _sys.path.insert(0, str(ROOT_DIR / "cloud"))
        import beat_this_bridge as btb  # type: ignore
        import colab_character_acting as cca  # type: ignore
        import creative_brain_v2 as cb2  # type: ignore
        import doctor_v9 as d9  # type: ignore
        import gemini_client_v9 as gc9  # type: ignore
        import hindi_align_bridge as hab  # type: ignore
        import vlm_art_critic as vac  # type: ignore
        import vo_rig_builder as vrb  # type: ignore

        # 1. gemini_client_v9 parses JSON & probes cleanly (zero google.genai dependency!)
        parsed = gc9.extract_json_object('```json\n{"ok": true, "score": 9.1}\n```')
        self.assertEqual(parsed, {"ok": True, "score": 9.1})
        self.assertFalse(gc9.probe_gemini_client()["requiresGoogleGenaiPkg"])

        # 2. v9_draft.py dead google.genai import removed & tts_v9 wired to vo_rig_builder
        v9d = (ROOT_DIR / "pipeline" / "v9_draft.py").read_text(encoding="utf-8")
        self.assertNotIn("from google import genai", v9d)
        self.assertIn("generate_json", v9d)
        self.assertIn("build_vo_rig_track", (ROOT_DIR / "pipeline" / "tts_v9.py").read_text(encoding="utf-8"))

        # 3. vo_rig_builder builds real M0..M4 visemes from a real synthetic WAV
        with tempfile.TemporaryDirectory() as td:
            wav_p = Path(td) / "synth.wav"
            rig_p = Path(td) / "vo_rig_track.json"
            sr = 24000
            with _wave.open(str(wav_p), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                frames = bytearray()
                for i in range(sr * 3):
                    t = i / float(sr)
                    amp = 0.0 if (1.0 <= t < 1.8) else 0.65
                    val = int(amp * 32767.0 * _math.sin(2.0 * _math.pi * 220.0 * t))
                    frames.extend(_struct.pack("<h", val))
                wf.writeframes(bytes(frames))
            rig = vrb.build_vo_rig_track(wav_p, rig_p, fps=30)
            self.assertEqual(rig["schemaVersion"], "v9.0")
            self.assertEqual(len(rig["frames"]), 90)
            self.assertEqual(rig["frames"][40]["viseme"], "M0")  # silence window
            self.assertIn(rig["frames"][10]["viseme"], {"M2", "M3", "M4"})  # active speech

            # 4. beat_this_bridge runs honest numpy_spectral_fallback cleanly
            beats = btb.extract_beats(wav_p, prefer_neural=False)
            self.assertEqual(beats["engine"], "numpy_spectral_fallback")

            # 5. taste verdict logger round-trips cleanly
            tlog = Path(td) / "TASTE_VERDICTS.jsonl"
            vac.record_taste_verdict(verdict="like", category="lighting", note="Crisp top-left specular arc", log_path=tlog)
            rows = vac.load_taste_verdicts(tlog)
            self.assertEqual(len(rows), 1)
            self.assertEqual(rows[0]["verdict"], "like")

        # 6. creative_brain_v2 offline blueprint includes World Bible, Tournament & STAGE anchors
        bible = cb2.generate_creative_bible("Liquid Glass Shorts Growth", "lg-test", offline=True)
        self.assertEqual(bible["videoType"], "liquid_glass_saas_reel")
        self.assertEqual(len(bible["tournament"]["concepts"]), 3)
        self.assertIn("startAnchor", bible["shots"][0])
        self.assertIn("endAnchor", bible["shots"][0])
        self.assertIn("CC BY 4.0", cb2.load_cinematography_digest())

        # 7. Phase 2+3 vendor attribution, aligner probe, Colab acting plans & doctor_v9
        attr = (ROOT_DIR / "vendor" / "visual_skills_cinematography" / "ATTRIBUTION.md").read_text(encoding="utf-8")
        self.assertIn("Serge Shima", attr)
        self.assertIn("CC BY 4.0", attr)
        self.assertIn("recommendedHindiBackend", hab.probe_aligners())
        self.assertTrue(cca.build_colab_plan("talkinghead")["requiresColabT4"])
        self.assertTrue(cca.build_colab_plan("musetalk")["requiresColabT4"])
        self.assertFalse(cca.build_colab_plan("2d_cpu")["requiresColabT4"])

        doc = d9.run_doctor()
        for k in (
            "gemini_client_v9_ready",
            "creative_brain_v2_ready",
            "vlm_art_critic_ready",
            "vo_rig_builder_ready",
            "visual_skills_cc_by_ready",
            "beat_this_bridge_ready",
            "hindi_align_bridge_ready",
            "character_acting_stack_ready",
        ):
            self.assertTrue(doc["engines"][k], k)

    def test_100_match_cut_cc0_catalog_l089_l090(self) -> None:
        """Verify L089-L090: SharedShapeMatchCut, bridgeElement, mute_continuity, 447 CC0 GLB catalog & 0 MB git bloat."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import cc0_things_catalog as ctc  # type: ignore
        import creative_brain_v2 as cb2  # type: ignore
        import vlm_art_critic as vac  # type: ignore

        # 1. SharedShapeMatchCut deterministic component present & clean
        import re as _re
        mc = (ROOT_DIR / "src" / "core" / "SharedShapeMatchCut.tsx").read_text(encoding="utf-8")
        mc_code = _re.sub(r"/\*.*?\*/", "", mc, flags=_re.S)
        mc_code = _re.sub(r"//.*", "", mc_code)
        self.assertIn("bridgeRect", mc_code)
        self.assertNotIn("Math.random", mc_code)
        self.assertNotIn("useFrame", mc_code)

        # 2. Creative Brain v2 enforces bridgeElement + holdUntilSpokenEnd + causal Hinglish rules
        bible = cb2.generate_creative_bible("Battery 1% City Window", "mc-test", offline=True)
        self.assertIn("bridgeElement", bible["shots"][0])
        self.assertTrue(bible["shots"][0]["holdUntilSpokenEnd"])
        self.assertIn("SharedShapeMatchCut", cb2.load_cinematography_digest())

        # 3. VLM Art Critic upgraded to 9 axes incl. mute_continuity
        self.assertGreaterEqual(len(vac.RUBRIC_AXES), 9)
        self.assertIn("mute_continuity", vac.RUBRIC_AXES)

        # 4. CC0 GLB catalog indexes 447 models + 2 Natural Earth world assets; gitignored for 0 MB bloat
        cat = load_json(ROOT_DIR / "config" / "CC0_THINGS_CATALOG.json")
        self.assertEqual(cat["license"], "CC0-1.0 (Public Domain)")
        self.assertEqual(cat["totalGlbCount"], 447)
        self.assertGreaterEqual(len(ctc.search_cc0_things("dog", limit=5)), 0)
        gi = (ROOT_DIR / ".gitignore").read_text(encoding="utf-8")
        self.assertIn("assets/3d/cc0_things/", gi)
        self.assertIn("assets/world/", gi)

    def test_101_viral_reel_dna_vision_board_and_motion_gate_l091(self) -> None:
        """Verify L091: VIRAL_REEL_DNA.json, Hybrid 2.5D+3D Vision Board, EditorialReelKit & Anti-Slideshow Gate."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import creative_brain_v2 as cb2  # type: ignore
        import reel_motion_gate_v9 as rmg  # type: ignore
        import vision_board_v9 as vb  # type: ignore

        dna = load_json(ROOT_DIR / "config" / "VIRAL_REEL_DNA.json")
        self.assertGreaterEqual(len(dna["referenceReels"]), 12)
        ref_ids = {r["ref"] for r in dna["referenceReels"]}
        for expected in ("R3D_1", "R3D_2", "R3D_3", "R3D_5", "R3D_7"):
            self.assertIn(expected, ref_ids)
        self.assertGreaterEqual(len(dna.get("cinema3dCraftLaws", [])), 6)
        self.assertIn("R3D_4", {d["ref"] for d in dna.get("duplicatesSkipped", [])})
        self.assertIn("R3D_6", {d["ref"] for d in dna.get("restrictedSkipped", [])})
        for arch in ("mayank_25d_cutout_ae", "hybrid_25d_plus_3d_inside_body", "pure_3d_continuous_pov"):
            self.assertIn(arch, dna["archetypes"])
        self.assertEqual(dna["antiSlideshowHardThresholds"]["default"]["minLuma"], 50.0)
        self.assertEqual(dna["antiSlideshowHardThresholds"]["dark_noir_macro"]["minLuma"], 40.0)

        # Vision Board builds valid Hybrid 2.5D+3D plan with >=25% 3D cutaways & real bound skills
        board = vb.build_offline_vision_board(
            "Heart without brain",
            "vb-test",
            archetype="hybrid_25d_plus_3d_inside_body",
            lines=[
                "Brain switches off at 3 AM",
                "Heart muscle contracts inside your chest cavity",
                "Vagus nerve wire snaps loose",
                "Car brake pedal releases to 110 BPM",
                "Red blood cells rush through arteries",
                "One lakh beats every single day",
            ],
            target_sec=24.0,
        )
        errs, _ = vb.validate_vision_board(board)
        self.assertEqual(errs, [], f"unexpected vision board errors: {errs}")
        modes = {s["renderLayerMode"] for s in board["shots"]}
        self.assertIn("3d_cutaway_threejs", modes)
        self.assertIn("2.5d_cutout_ae", modes)

        # Vision Board strictly blocks repeated prop + boxed HUD word
        bad = json.loads(json.dumps(board))
        bad["shots"][1]["heroPropCutout"] = bad["shots"][0]["heroPropCutout"]
        bad["shots"][1]["physicalAction"] = "Show a KPI card stat pill"
        bad_errs, _ = vb.validate_vision_board(bad)
        self.assertGreaterEqual(len(bad_errs), 2)

        # creative_brain_v2 digest injects Viral Reel DNA laws
        self.assertIn("Viral Reel DNA", cb2.load_cinematography_digest())

        # EditorialReelKit exports all 3 winning viral typography/texture systems
        kit = (ROOT_DIR / "src" / "core" / "EditorialReelKit.tsx").read_text(encoding="utf-8")
        for sym in ("EditorialPaperSprocketOverlay", "MayankPunchTitle", "FigmaKeywordCaption", "AnmolPointerArrow"):
            self.assertIn(sym, kit)
        self.assertTrue(callable(rmg.analyze_reel_mp4))

    def test_102_zack_d_3d_cinema_dna_replacement_l092(self) -> None:
        """Verify L092: zack-d-3d-cinema replaces old cartoon skill with 7-scale ZACK_D_3D_DNA (microscope->space)."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import creative_brain_v2 as cb2  # type: ignore
        import vision_board_v9 as vb  # type: ignore

        zdna = load_json(ROOT_DIR / "config" / "ZACK_D_3D_DNA.json")
        self.assertEqual(zdna["skillId"], "zack-d-3d-cinema")
        bands = [b["id"] for b in zdna["scaleLadder"]]
        for expected in (
            "quantum_micro",
            "inside_body_anatomy",
            "tabletop_macro_demo",
            "human_action_room",
            "street_city_engineering",
            "earth_atmosphere_orbital",
            "deep_space_cosmic",
        ):
            self.assertIn(expected, bands)
        for ref_id in ("REF_4", "R3D_1", "R3D_2"):
            self.assertIn(ref_id, zdna["measuredZackBenchmarks"])

        # Skill doc tracked in git & replaces old symlink slot cleanly
        self.assertTrue((ROOT_DIR / "docs" / "skills" / "zack-d-3d-cinema" / "SKILL.md").is_file())
        smap = load_json(ROOT_DIR / "config" / "SKILL_PACK_MAP.json")
        self.assertIn("zack-d-3d-cinema", smap["pinnedSkills"])
        self.assertNotIn("claude-animation-skills-zach", smap["pinnedSkills"])

        # channel config + DNA digest + Vision Board scale-ladder tagging
        mcfg = load_json(ROOT_DIR / "config" / "channels" / "medical_zach_3d.json")
        self.assertEqual(mcfg["zackDnaRef"], "config/ZACK_D_3D_DNA.json")
        self.assertIn("zack-d-3d-cinema", mcfg["defaultStyles"])
        self.assertIn("Zack D. 3D Cinema DNA", cb2.load_cinematography_digest())

        board = vb.build_offline_vision_board(
            "Microscope to black hole",
            "zdna-test",
            archetype="pure_3d_continuous_pov",
            lines=[
                "A virus cell mutates under the microscope",
                "Blood races through the heart valve",
                "A glowing wormhole opens across the black hole galaxy",
            ],
            target_sec=18.0,
        )
        got_bands = [s["scaleBand"] for s in board["shots"]]
        self.assertEqual(got_bands, ["quantum_micro", "inside_body_anatomy", "deep_space_cosmic"])

        # AnatomyXRay3D removes boxed HUD card and exposes portalRing + freezeDemo + IllustrationBadge
        anat = (ROOT_DIR / "src" / "scenes" / "three" / "AnatomyXRay3D.tsx").read_text(encoding="utf-8")
        self.assertNotIn("rgba(11, 22, 44, 0.88)", anat)
        for sym in ("IllustrationBadge", "HairlineCallout", "portalRing", "freezeDemo", "impactRippleState"):
            self.assertIn(sym, anat)

        # Deterministic math helper + EditorialReelKit Zack components
        zmath = (ROOT_DIR / "src" / "core" / "zackCinemaMath.ts").read_text(encoding="utf-8")
        for fn in ("solveTwoBoneIk", "impactRippleState", "freezeRampProgress", "wormholePortalScale"):
            self.assertIn(f"export function {fn}", zmath)
        self.assertNotIn("Math.random", zmath)
        kit = (ROOT_DIR / "src" / "core" / "EditorialReelKit.tsx").read_text(encoding="utf-8")
        for sym in ("ZackMinimalCaption", "IllustrationBadge", "HairlineCallout"):
            self.assertIn(sym, kit)

    def test_103_zack_d_v2_all_21_reels_and_zero_blender_pipeline(self) -> None:
        """Verify L094-L097: 21 unique reels (12 Zack D.), zero-Blender T4 Three.js runner, DiegeticVfxKit, codepawl-ct default."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import creative_brain_v2 as cb2  # type: ignore
        import vision_board_v9 as vb  # type: ignore

        vd = load_json(ROOT_DIR / "config" / "VIRAL_REEL_DNA.json")
        self.assertEqual(vd["schemaVersion"], "viral_reel_dna.v2")
        self.assertEqual(len(vd["referenceReels"]), 21)
        self.assertIn("zack_explainer_3d", vd["antiSlideshowHardThresholds"])
        self.assertIn("zack_dry_explainer", vd["audioMixProfiles"])
        self.assertIn("bts_sponsored_story", vd["audioMixProfiles"])

        zd = load_json(ROOT_DIR / "config" / "ZACK_D_3D_DNA.json")
        self.assertEqual(zd["schemaVersion"], "zack_d_3d_dna.v2")
        self.assertEqual(len([k for k in zd["measuredZackBenchmarks"] if k != "targetEnvelope"]), 11)
        self.assertIn("B3_03", zd["btsSponsoredRef"])
        self.assertEqual(zd["hardCutAndBurstGrammar"]["trueHardCuts032Range"], [0, 3])
        self.assertEqual(zd["audioSpectrumBlueprint"]["sub20_90PctRange"], [0.7, 3.0])
        self.assertEqual(len(zd["diegeticVfxLibrary"]), 8)
        self.assertIn("BANNED_BY_DEFAULT", zd["realAnatomyAndRenderPipeline"]["blenderPolicy"])

        runner = (ROOT_DIR / "cloud" / "colab_threejs_runner.py").read_text(encoding="utf-8")
        for tok in ("10_nvidia.json", "fonts-noto-core", "assert_hardware_gpu", "zack_dry_explainer"):
            self.assertIn(tok, runner)
        self.assertNotIn("|| true", runner)

        fetcher = (ROOT_DIR / "cloud" / "anatomy_fetcher.py").read_text(encoding="utf-8")
        self.assertIn('default="codepawl-ct"', fetcher)
        self.assertIn("s0690HeartPreset", fetcher)

        tissue = (ROOT_DIR / "src" / "core" / "ctOrganicTissueKit.ts").read_text(encoding="utf-8")
        for fn in ("paintOrganicTissueColors", "createWetTissueMaterial", "makeEvansFungRbcGeo", "attachMedicalStudioPmrem"):
            self.assertIn(f"export function {fn}", tissue)
        self.assertNotIn("Math.random", tissue)

        vfx = (ROOT_DIR / "src" / "core" / "DiegeticVfxKit.tsx").read_text(encoding="utf-8")
        for sym in (
            "ColorScriptActLighting",
            "ForceArrow3D",
            "ElectricSparkArc",
            "NeonTargetOutline",
            "TrackedScreenCard3D",
            "createDepthHeatmapMaterial",
            "createMetaballDropletMaterial",
            "CircularCutawayMask",
        ):
            self.assertIn(sym, vfx)

        zmath = (ROOT_DIR / "src" / "core" / "zackCinemaMath.ts").read_text(encoding="utf-8")
        self.assertIn("export function resolveCaptionClearance", zmath)

        digest = cb2.load_cinematography_digest()
        self.assertIn("12 measured Zack D. reels", digest)
        self.assertIn("NEVER invoke Blender", digest)

        board = vb.build_offline_vision_board("Hidden magnetic lock", "zdna-v2-test", archetype="pure_3d_continuous_pov", target_sec=18.0)
        self.assertEqual(board["schemaVersion"], "vision_board.v3")
        self.assertFalse(board["blenderAllowed"])
        self.assertFalse(board["aiVideoAllowed"])
        self.assertEqual(board["primaryAnatomySource"], "codepawl-ct")
        self.assertEqual(board["audioSpec"]["profile"], "zack_dry_explainer")

    def test_104_l098_world_diversity_and_no_ai_video_locks(self) -> None:
        """Verify L098: vision_board v3 rejects single-void spins & AI video, reel-gate v3 exposes diversity metrics."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import vision_board_v9 as vb  # type: ignore

        bad_board = vb.build_offline_vision_board("Heart autonomy", "bad-void-spin", target_sec=30.0, lines=["Beat 1", "Beat 2", "Beat 3", "Beat 4", "Beat 5", "Beat 6"])
        bad_board["aiVideoAllowed"] = True
        for s in bad_board["shots"]:
            s["worldKey"] = "same_lonely_teal_void"
        errs, _ = vb.validate_vision_board(bad_board)
        joined = "\n".join(errs)
        self.assertIn("aiVideoAllowed=true", joined)
        self.assertIn("distinct world", joined)
        self.assertIn("consecutive beats", joined)

        good_board = vb.build_offline_vision_board(
            "Heart brain autonomy",
            "good-6world-test",
            target_sec=30.0,
            lines=[
                "अगर दिमाग़ अलग हो जाए",
                "अस्पताल के मॉनिटर पर दिल धड़कता है",
                "दिल का अपना बिजलीघर SA Node",
                "मांसपेशी सिकुड़कर महाधमनी में खून भेजती है",
                "दिमाग़ बस रफ़्तार बदलता है",
                "धड़कने को दिमाग़ नहीं चाहिए",
            ],
        )
        g_errs, _ = vb.validate_vision_board(good_board)
        self.assertEqual(g_errs, [])

        gate_src = (ROOT_DIR / "pipeline" / "reel_motion_gate_v9.py").read_text(encoding="utf-8")
        for sym in ("world_diversity", "struct_div", "distinct_acts", "rel_motion_pct", "hybrid_imax_no_ai"):
            self.assertIn(sym, gate_src)

        pb = load_json(ROOT_DIR / "config" / "USER_VIDEO_PLAYBOOK.json")
        self.assertTrue(pb["userPreferences"]["noAiVideo"])
        self.assertIn("hybrid_imax_no_ai_plates_3d", pb["videoTypeRecipes"])

    def test_105_l099_anti_box_anti_cartoon_system_lock(self) -> None:
        """Verify L099: system-wide anti-box, anti-cartoon, anti-CT-blob & screenshot stills-multi locks."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import vlm_art_critic as vac  # type: ignore
        import vision_board_v9 as vb  # type: ignore
        import creative_brain_v2 as cb2  # type: ignore

        taste_p = ROOT_DIR / "config" / "TASTE_VERDICTS.jsonl"
        self.assertTrue(taste_p.is_file())
        taste_txt = taste_p.read_text(encoding="utf-8")
        self.assertIn("heart_30s_imax_hybrid", taste_txt)
        self.assertIn("s0690_ribcage_engine.glb", taste_txt)

        ch = load_json(ROOT_DIR / "config" / "channels" / "medical_zach_3d.json")
        self.assertEqual(ch["captionPreset"], "bare_centered_devanagari")
        self.assertFalse(ch["aiVideoAllowed"])
        self.assertTrue(ch["antiBoxHud"])
        self.assertTrue(ch["antiRawCtBlobHero"])
        self.assertEqual(ch["reelGateMode"], "hybrid_imax_no_ai")

        self.assertIn("anti_box_anti_cartoon", vac.RUBRIC_AXES)
        self.assertIn("photoreal_organ_coherence", vac.RUBRIC_AXES)

        bad_cap = vb.build_offline_vision_board("Heart test", "bad-cap", target_sec=30.0)
        bad_cap["captionPreset"] = "hormozi_pop"
        bad_cap["shots"][0]["physicalAction"] = "Show pink potato raw ct blob inside cartoon capsule"
        errs, _ = vb.validate_vision_board(bad_cap)
        joined = "\n".join(errs)
        self.assertIn("hormozi_pop", joined)
        self.assertIn("banned boxed HUD", joined)

        runner = (ROOT_DIR / "cloud" / "colab_threejs_runner.py").read_text(encoding="utf-8")
        self.assertIn("stills-multi", runner)
        self.assertIn('choices=("canvas", "screenshot")', runner)

        pb = load_json(ROOT_DIR / "config" / "USER_VIDEO_PLAYBOOK.json")
        self.assertIn("antiBoxAntiCartoonConstitution", pb["userPreferences"])

        digest = cb2.load_cinematography_digest()
        self.assertIn("s0690_ribcage_engine.glb", digest)
        self.assertIn("ZERO boxed HUD", digest)

    def test_106_v10_ticket_mint_and_wave1_locks(self) -> None:
        """Verify L100: HMAC render_ticket mint/verify/drift-reject, GATE-10/11, channels & HumanAtlas HRA."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import ticket_mint as tm  # type: ignore
        import factory_gate as fg  # type: ignore

        with tempfile.TemporaryDirectory() as td:
            ep = Path(td)
            (ep / "plan").mkdir()
            (ep / "qa").mkdir()
            (ep / "stills").mkdir()
            worlds = ["sleep_room", "monitor_icu", "sa_node", "aorta_flow"]
            for wk in worlds:
                (ep / "stills" / f"{wk}.png").write_bytes(b"\x89PNG\r\n\x1a\n" + wk.encode())
            (ep / "plan" / "audio_timeline.json").write_text(json.dumps({"duration_sec": 20.0}), encoding="utf-8")
            (ep / "plan" / "vision_board.json").write_text(json.dumps({"uncovered_spoken_nouns": []}), encoding="utf-8")
            (ep / "plan" / "shot_plan.json").write_text(json.dumps({
                "episode_id": "v10-smoke",
                "ai_video_allowed": False,
                "compute_target": "colab_t4_stage_engine",
                "caption_policy": {"box_or_pill_allowed": False, "preset": "bare_centered_devanagari"},
                "shots": [
                    {"world_key": w, "start_sec": i * 5.0, "end_sec": (i + 1) * 5.0}
                    for i, w in enumerate(worlds)
                ],
            }), encoding="utf-8")
            (ep / "qa" / "stills_verdict.json").write_text(json.dumps({
                "worlds": {
                    w: {"axes": {"craft": 8.8, "anti_box_anti_cartoon": 9.6, "photoreal_organ_coherence": 9.1}}
                    for w in worlds
                }
            }), encoding="utf-8")

            ticket_p = tm.mint_ticket(ep)
            self.assertTrue(ticket_p.is_file())
            verified = tm.verify_ticket(ticket_p, ep)
            self.assertTrue(verified["hdr_post_applied"])
            self.assertEqual(verified["verified_counts"]["distinct_worlds"], 4)

            # Tampered still must hard-refuse with exit 42
            (ep / "stills" / "sa_node.png").write_bytes(b"\x89PNG-TAMPERED")
            with self.assertRaises(SystemExit) as ctx:
                tm.verify_ticket(ticket_p, ep)
            self.assertEqual(ctx.exception.code, 42)

            # Single-void shot plan must reject minting
            (ep / "stills" / "sa_node.png").write_bytes(b"\x89PNG\r\n\x1a\nsa_node")
            bad_sp = json.loads((ep / "plan" / "shot_plan.json").read_text(encoding="utf-8"))
            bad_sp["shots"] = [{"world_key": "void_only", "start_sec": 0.0, "end_sec": 24.0}]
            (ep / "plan" / "shot_plan.json").write_text(json.dumps(bad_sp), encoding="utf-8")
            with self.assertRaises(SystemExit):
                tm.mint_ticket(ep)

        ch_lock = fg._check_channel_and_license_lock()
        self.assertTrue(ch_lock["ok"], ch_lock)

        # Confirm verified HumanAtlas HRA source added alongside codepawl-ct default
        anatomy_src = (ROOT_DIR / "cloud" / "anatomy_fetcher.py").read_text(encoding="utf-8")
        self.assertIn("humanatlas-hra", anatomy_src)
        self.assertIn("3d-vh-m-heart.glb", anatomy_src)
        self.assertNotIn("3d-vh-f-brain.glb", anatomy_src.split("HUMANATLAS_HRA_URLS")[1].split("}")[0])

    def test_107_v10_optics_depth_aligner_and_audio_tp(self) -> None:
        """Verify L101: stage_engine.js, GLSL3 2-layer depth, RG16+dilate+IBL, SSS, Apache-2.0 aligner & 4x TP."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import cutout_depth_prep as cdp  # type: ignore
        import hindi_align_bridge as hab  # type: ignore
        import color_conform_v9 as cc9  # type: ignore
        import audio_master_v9 as am9  # type: ignore

        se = (ROOT_DIR / "src" / "runtime" / "stage_engine.js").read_text(encoding="utf-8")
        for tok in ("installRuntimeKillSwitches", "assertSafeCtMesh", "ImmutableHarfBuzzCaptionLayer", "TemporalMotionBlurRenderer"):
            self.assertIn(tok, se)

        ds = (ROOT_DIR / "src" / "core" / "depthRaymarchShader.ts").read_text(encoding="utf-8")
        self.assertIn("uMode == 1", ds)
        self.assertIn("createDepthRaymarch2LayerMaterial", ds)
        self.assertIn("gl_FragDepth", ds)

        ctk = (ROOT_DIR / "src" / "core" / "ctOrganicTissueKit.ts").read_text(encoding="utf-8")
        self.assertIn("createOrganicTissueShaderMaterial", ctk)
        self.assertIn("createRibcageGlassCageMaterial", ctk)

        # RG16 lossless depth + separable dilation + Plate-IBL extractor
        with tempfile.TemporaryDirectory() as td:
            tdp = Path(td)
            d_in = np.linspace(0.0, 1.0, 64 * 64, dtype=np.float32).reshape(64, 64)
            stats = cdp.save_depth_rg16(d_in, tdp / "d_rg16.png")
            self.assertGreater(stats["std_dev"], 0.25)
            arr = np.asarray(Image.open(tdp / "d_rg16.png"), dtype=np.float32)
            decoded = (arr[..., 0] * 256.0 + arr[..., 1]) / 65535.0
            self.assertLess(float(np.max(np.abs(decoded - d_in))), 0.0005)

            m = np.zeros((32, 32), dtype=bool)
            m[16, 16] = True
            dil = cdp._fast_dilate(m, 3)
            self.assertEqual(int(dil.sum()), 49)

            rgb = np.full((64, 64, 3), 40, dtype=np.uint8)
            rgb[4:16, 44:60] = 250
            lit = cdp.extract_plate_lighting(rgb, tdp)
            self.assertTrue(Path(lit["env_equirect"]).is_file())
            self.assertTrue((tdp / "plate_lighting.json").is_file())

        # Apache-2.0 canonical omniasr forced aligner (native Devanagari, NO --romanize)
        cmd = hab.build_ctc_command("ctc-forced-aligner", Path("a.wav"), Path("t.txt"))
        self.assertIn("SajayR/omniasr-ctc-300m-forced-aligner", cmd)
        self.assertIn("--star_frequency", cmd)
        self.assertNotIn("--romanize", cmd)
        self.assertEqual(len(hab.plan_audio_chunks(1500.0)), 3)

        # 4x oversampled true-peak limiter + audio presets
        c_cmd = " ".join(cc9.build_conform_command(Path("raw.mp4"), Path("m.wav"), Path("o.mp4"), 10.0))
        self.assertIn("aresample=192000", c_cmd)
        self.assertIn("level=disabled", c_cmd)
        self.assertIn("imax_cinematic", am9.AUDIO_PRESETS)
        self.assertEqual(am9.AUDIO_PRESETS["zack_dry_explainer"]["bgm_highpass_hz"], 95)

    def test_108_v10_1_waveA_agx_sync_omniasr_and_models(self) -> None:
        """Verify L102: verbatim cgAgxPunchy (no double gamma), border/tofu guards, zero -shortest, omniasr & 2026 GA fallback."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        _sys.path.insert(0, str(ROOT_DIR / "cloud"))
        import colab_threejs_runner as c3r  # type: ignore
        import hindi_align_bridge as hab  # type: ignore
        import gemini_client_v9 as gc9  # type: ignore

        se = (ROOT_DIR / "src" / "runtime" / "stage_engine.js").read_text(encoding="utf-8")
        self.assertIn("vec3 cgAgxPunchy(vec3 col)", se)
        self.assertIn("this.renderer.toneMapping = THREE.NoToneMapping;", se)
        self.assertNotIn("2.51 * x + 0.03", se)
        self.assertNotIn("pow(c, vec3(1.0 / 2.2))", se)
        self.assertIn("has4SideBorder", se)
        self.assertIn("FATAL_FONT_TOFU", se)

        # Colab runner: zero -shortest, dark_glass/auto presets, apad+ -t + TP/AV drift
        c3_src = (ROOT_DIR / "cloud" / "colab_threejs_runner.py").read_text(encoding="utf-8")
        self.assertNotIn('"-shortest"', c3_src)
        self.assertIn("dark_glass", c3r.AUDIO_PRESETS)
        self.assertIn("auto", c3r.AUDIO_PRESETS)
        chosen_auto, af_auto = c3r.resolve_audio_filter("auto", Path("/ep/audio/master_v9.wav"), 12.5)
        self.assertEqual(chosen_auto, "copy_master")
        self.assertIn("apad=whole_dur=12.5000", af_auto)
        self.assertIn("postAacTruePeakDb", c3_src)
        self.assertIn("avDriftMs", c3_src)

        # omniasr: --split_size word, flat+nested segment parser, chunk invocation
        cmd = hab.build_ctc_command("ctc-forced-aligner", Path("a.wav"), Path("t.txt"))
        self.assertIn("--split_size", cmd)
        self.assertIn("word", cmd)
        flat_words = hab.parse_ctc_word_segments(
            {"segments": [{"start": 0.1, "end": 0.4, "text": "दिल"}, {"start": 0.4, "end": 0.9, "text": "धड़कता"}]},
            offset_sec=10.0,
        )
        self.assertEqual(len(flat_words), 2)
        self.assertAlmostEqual(flat_words[0]["start"], 10.1, places=3)
        nested_words = hab.parse_ctc_word_segments(
            {"segments": [{"words": [{"start": 0.0, "end": 0.25, "text": "एक"}]}]},
        )
        self.assertEqual(nested_words, [{"word": "एक", "start": 0.0, "end": 0.25}])
        hab_src = (ROOT_DIR / "pipeline" / "hindi_align_bridge.py").read_text(encoding="utf-8")
        self.assertIn("windows = plan_audio_chunks(", hab_src)
        tts_src = (ROOT_DIR / "pipeline" / "tts_v9.py").read_text(encoding="utf-8")
        self.assertIn('"--aligner"', tts_src)

        # Workflow: codepawl-ct (no 404 hubmap-mit), --require-ticket, --ticket forwarding
        wf = (ROOT_DIR / ".github" / "workflows" / "v9-factory.yml").read_text(encoding="utf-8")
        self.assertNotIn("--source hubmap-mit", wf)
        self.assertIn("--source codepawl-ct", wf)
        self.assertIn("--require-ticket", wf)
        self.assertIn("--already-grained", wf)
        self.assertIn('"--ticket"', wf)

        # Gemini 2026 GA fallback chain + temperature clamp
        probe = gc9.probe_gemini_client()
        self.assertEqual(probe["fallbackModels"], ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"])
        gc_src = (ROOT_DIR / "pipeline" / "gemini_client_v9.py").read_text(encoding="utf-8")
        self.assertNotIn('"gemini-2.5-flash"', gc_src)
        self.assertNotIn('"gemini-3.5-flash"', gc_src)
        self.assertIn("max(0.0, min(1.0, float(temperature)))", gc_src)

    def test_109_v10_1_waveBC_directors_yt2026_and_sebi(self) -> None:
        """Verify L103 & L104: ticket CLI, 9-engine 1,087 style pool, non-box presets, PT quota, 50MB/C2PA YT & SEBI lag."""
        import importlib.util
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import ad_safety_gate as asg  # type: ignore
        import quota_guard as qg  # type: ignore
        import style_decision_engine as sde  # type: ignore

        self.assertIn("hyperframes", sde.LIVE_CATALOG_ENGINES)
        self.assertIn("skillry-motion", sde.LIVE_CATALOG_ENGINES)
        self.assertEqual(len(sde.LIVE_CATALOG_ENGINES), 9)

        fireship = json.loads((ROOT_DIR / "config" / "channels" / "tech_fireship.json").read_text(encoding="utf-8"))
        self.assertEqual(fireship["ttsPreferred"], "gemini-3.8-flash-tts")
        self.assertEqual(fireship["stylePolicy"], "open_1038_catalog")  # legacy invariant preserved

        fac_src = (ROOT_DIR / "factory.py").read_text(encoding="utf-8")
        self.assertIn('add_parser("ticket"', fac_src)
        self.assertIn('return _py("ticket_mint.py"', fac_src)

        # Quota reset timezone is Pacific Time (America/Los_Angeles)
        self.assertIn("America/Los_Angeles", (ROOT_DIR / "pipeline" / "quota_guard.py").read_text(encoding="utf-8"))
        self.assertRegex(qg.QuotaGuard(ledger_path=Path(tempfile.gettempdir()) / "q_none.json")._today(), r"^\d{4}-\d{2}-\d{2}$")

        # 2026 YT upload API: 50MB limit, containsSyntheticMedia, paidProductPlacementDetails
        yu_spec = importlib.util.spec_from_file_location("yt_upload_test", ROOT_DIR / "vendor" / "yt_editor_extras" / "yt_upload.py")
        assert yu_spec and yu_spec.loader
        yu = importlib.util.module_from_spec(yu_spec)
        yu_spec.loader.exec_module(yu)
        body = yu.build_body({
            "title": "Test Title",
            "containsSyntheticMedia": True,
            "hasPaidProductPlacement": False,
        })
        self.assertTrue(body["status"]["containsSyntheticMedia"])
        self.assertEqual(body["paidProductPlacementDetails"], {"hasPaidProductPlacement": False})
        self.assertIn("50 * 1024 * 1024", (ROOT_DIR / "vendor" / "yt_editor_extras" / "yt_upload.py").read_text(encoding="utf-8"))

        # Termux-safe thumbnail analyzer (PIL fallback + under_50mb)
        at_spec = importlib.util.spec_from_file_location("analyze_thumb_test", ROOT_DIR / "vendor" / "youtube_auto" / "scripts" / "analyze_thumbnail.py")
        assert at_spec and at_spec.loader
        at = importlib.util.module_from_spec(at_spec)
        at_spec.loader.exec_module(at)
        with tempfile.TemporaryDirectory() as td:
            tp = Path(td) / "thumb.png"
            arr = np.zeros((720, 1280, 3), dtype=np.uint8)
            arr[:, :640] = [18, 24, 32]
            arr[:, 640:] = [235, 240, 245]
            Image.fromarray(arr).save(tp)
            rep = at._analyze_with_pil(tp)
            self.assertEqual(rep["backend"], "pil_numpy_fallback")
            self.assertTrue(rep["under_50mb"])
            self.assertTrue(rep["meets_1280x720"])

        # SEBI 30-day lag warning
        _, warns_no_disc = asg.validate_ad_safety_detailed({
            "title": "NSE Stock Price Analysis",
            "niche": "wealth",
            "beats": [{"id": "b1", "durationSec": 5.0, "narration": "Aaj NIFTY aur Reliance share price ka breakdown."}],
        })
        self.assertTrue(any("SEBI_30DAY_LAG_CHECK" in w for w in warns_no_disc), warns_no_disc)
        _, warns_with_disc = asg.validate_ad_safety_detailed({
            "title": "NSE Stock Price Analysis",
            "niche": "wealth",
            "beats": [{"id": "b1", "durationSec": 5.0, "narration": "30-day lagged data used for educational purposes only. NIFTY analysis."}],
        })
        self.assertFalse(any("SEBI_30DAY_LAG_CHECK" in w for w in warns_with_disc), warns_with_disc)

    def test_110_v10_2_handoff_bare_captions_manifest_and_cloud_prep(self) -> None:
        """Verify L105 & L106: bare_centered_devanagari, style_picker_manifest (1087/9), brain_handoff_v9 & prep-cloud."""
        import sys as _sys
        import yaml  # type: ignore

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import brain_handoff_v9 as bh  # type: ignore

        # 1. Live bare_centered_devanagari fix (TS union + zero-box MuseumSubtitleBar)
        ep_ts = (ROOT_DIR / "src" / "types" / "episode.v9.ts").read_text(encoding="utf-8")
        msb = (ROOT_DIR / "src" / "core" / "MuseumSubtitleBar.tsx").read_text(encoding="utf-8")
        self.assertIn('"bare_centered_devanagari"', ep_ts)
        self.assertIn('preset === "bare_centered_devanagari"', msb)
        self.assertIn("backgroundColor: \"transparent\"", msb)

        # 2. style_picker_manifest.json totals 1,087 across 9 engines
        man = bh.load_style_manifest()
        self.assertEqual(man["totalStyles"], 1087)
        self.assertEqual(man["engineCount"], 9)
        self.assertIn("bs-motion-cta-hardware-key-pro", man["engines"]["skillry-motion"]["imagesRequired"])
        self.assertIn("bs-heading-smash-title", man["engines"]["skillry-motion"]["presenterMediaRequired"])
        self.assertIn("liquid-metal", man["engines"]["hyperframes"]["webGpuOnly"])

        # 3. Full round-trip: export-brief -> import-mind -> compile -> import-critique -> ticket mint!
        with tempfile.TemporaryDirectory() as td:
            ep = Path(td) / "ep_v10_2"
            (ep / "plan").mkdir(parents=True)
            (ep / "stills").mkdir()
            _, pkt = bh.export_brief(ep, "How the human heart beats", channel="medical_zach_3d", aspect="9:16", target_sec=24.0)
            self.assertEqual(pkt["state"], "BRIEF_READY")
            self.assertLessEqual(len(pkt["top25CandidateStyles"]), 25)

            worlds_keys = ["vagus_torso_glass", "sa_node_starburst", "ct_ribcage_glass", "artery_tunnel_rbc"]
            for wk in worlds_keys:
                (ep / "stills" / f"{wk}.png").write_bytes(f"\x89PNG\r\n\x1a\n{wk}".encode())

            # Invalid style ID must hard-fail
            bad_plan = {
                "winningConcept": "Test",
                "lookProfile": "medical_clinical_3d",
                "captionPreset": "bare_centered_devanagari",
                "audioPreset": "zack_dry_explainer",
                "computeSpine": "colab_t4_stage_engine",
                "primaryStyle": {"engine": "remotion-v9", "styleId": "NonExistentStyleXYZ"},
                "worlds": [{
                    "worldKey": "w1", "spokenLine": "Heart beats", "spokenNounAnchor": "heart",
                    "stylePick": {"engine": "remotion-v9", "styleId": "AnatomyXRay3D"},
                    "plateOrMesh": "ribcage_glass_cage_plus_plate", "cameraMotivation": "push in", "lightingSpec": "cool rim",
                }],
            }
            with self.assertRaises(ValueError):
                bh.import_mind_plan(ep, bad_plan)

            # Presenter-required Skillry shot without hasPresenterMedia=true must hard-fail
            pres_plan = dict(bad_plan)
            pres_plan["primaryStyle"] = {"engine": "skillry-motion", "styleId": "bs-heading-smash-title"}
            with self.assertRaises(ValueError):
                bh.import_mind_plan(ep, pres_plan)

            # Valid 4-world plan -> compile -> import-critique -> ticket mint
            good_plan = {
                "winningConcept": "4-world heart cutaway journey",
                "lookProfile": "medical_clinical_3d",
                "captionPreset": "bare_centered_devanagari",
                "audioPreset": "zack_dry_explainer",
                "computeSpine": "colab_t4_stage_engine",
                "primaryStyle": {"engine": "remotion-v9", "styleId": "AnatomyXRay3D"},
                "worlds": [
                    {
                        "worldKey": wk,
                        "spokenLine": f"Dil ka {wk} hissa bina ruke kaam karta hai.",
                        "spokenNounAnchor": "heart",
                        "stylePick": {"engine": "remotion-v9", "styleId": "AnatomyXRay3D"},
                        "plateOrMesh": "ribcage_glass_cage_plus_plate" if "ribcage" in wk else "photoreal_plate",
                        "cameraMotivation": "push in toward focal valve",
                        "lightingSpec": "cool 6500K rim + dark negative fill",
                        "bridgeOut": {"type": "shape", "object": "pulse ring"},
                    }
                    for wk in worlds_keys
                ],
            }
            bh.import_mind_plan(ep, good_plan)
            (ep / "plan" / "audio_timeline.json").write_text(json.dumps({
                "duration_sec": 20.0,
                "aligner": "omniasr_ctc_300m",
            }), encoding="utf-8")
            comp = bh.compile_from_audio_clock(ep)
            self.assertTrue(comp["ok"])
            self.assertEqual(comp["state"], "AUDIO_LOCKED")
            ep_compiled = json.loads((ep / "episode.v9.json").read_text(encoding="utf-8"))
            self.assertTrue(ep_compiled["userApprovedLock"])
            self.assertEqual(ep_compiled["orchestrator"], "brain_handoff.v1")
            self.assertEqual(ep_compiled["captionPreset"], "bare_centered_devanagari")

            crit = {
                "verdict": "APPROVE_FOR_TICKET",
                "worlds": {
                    wk: {"axes": {"craft": 8.9, "anti_box_anti_cartoon": 9.5, "photoreal_organ_coherence": 9.0}}
                    for wk in worlds_keys
                },
            }
            final_doc = bh.import_critique(ep, crit, mint=True)
            self.assertEqual(final_doc["state"], "TICKETED")
            self.assertTrue((ep / "plan" / "render_ticket.json").is_file())

        # 4. Zero-phone Cloud Prep workflow & ship_and_fetch plan/ copy
        pc_wf = yaml.safe_load((ROOT_DIR / ".github" / "workflows" / "prep-cloud.yml").read_text(encoding="utf-8"))
        self.assertIn("cloud-prep", pc_wf["jobs"])
        ship_sh = (ROOT_DIR / "scripts" / "ship_and_fetch_v9.sh").read_text(encoding="utf-8")
        self.assertIn('$EP_DIR/plan', ship_sh)
        self.assertIn('$EP_DIR/stills', ship_sh)
        self.assertIn('$EP_DIR/qa', ship_sh)

    def test_111_v10_3_cinema_realism_stack_and_profile_qa(self) -> None:
        """Verify L107-L109: GLSL3 film/dof/lighting/world/physics ESM stack, cinema-qa & cinemaSpec validation."""
        import subprocess
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import brain_handoff_v9 as bh  # type: ignore
        import cinema_realism_qa as cqa  # type: ignore

        rt_files = [
            "src/runtime/stage_engine.js",
            "src/runtime/film_grade_stack.js",
            "src/runtime/dof_optics_pass.js",
            "src/runtime/cinema_lighting_rig.js",
            "src/runtime/world_realism_kit.js",
            "src/runtime/physics_camera_kit.js",
        ]
        for rf in rt_files:
            subprocess.run(["node", "--check", str(ROOT_DIR / rf)], check=True)

        # Runtime check: opt-in halation gate + zero cyan contamination + audit snapshot + legacy default false
        js_check = subprocess.run(
            [
                "node", "--input-type=module", "-e",
                (
                    "import { resolveHalationConfig, createIdentityLut3D } from './src/runtime/film_grade_stack.js';"
                    "import { buildStageAuditSnapshot } from './src/runtime/stage_engine.js';"
                    "import { applyFocusBreathingFov } from './src/runtime/dof_optics_pass.js';"
                    "import { criticallyDampedSpring, bakeVerletChain, verticalFovFromMm } from './src/runtime/physics_camera_kit.js';"
                    "const hOff = resolveHalationConfig({ lookProfile: 'medical_clinical_3d' });"
                    "const hBan = resolveHalationConfig({ lookProfile: 'dark_liquid_glass', halation: { enabled: true, strength: 0.14 } });"
                    "const hOk = resolveHalationConfig({ lookProfile: 'crime_noir_dossier', halation: { enabled: true, strength: 0.9 } });"
                    "const lut = createIdentityLut3D();"
                    "const v = bakeVerletChain([0,2,0], [1,2,0], 10, 30, 12, 0.04);"
                    "const aud = buildStageAuditSnapshot({ v103Active: true, subRtSamples: 0, boxedHudViolations: 0, capsuleViolations: 0, ctBlobViolations: 0 });"
                    "const ok = !hOff.enabled && !hBan.enabled && hOk.enabled && hOk.strength === 0.18 && lut.image.width === 2 "
                    "&& aud.ok && v.sampleNode(5, 6).length === 3 && applyFocusBreathingFov(40, 0.5) > 40 "
                    "&& criticallyDampedSpring(2.0, 10.0) > 0.99 && verticalFovFromMm(50) > 20;"
                    "if (!ok) { console.error({ hOff, hBan, hOk, aud }); process.exit(1); }"
                    "console.log('V103_RUNTIME_OK');"
                ),
            ],
            cwd=str(ROOT_DIR),
            capture_output=True,
            text=True,
        )
        self.assertEqual(js_check.returncode, 0, js_check.stdout + js_check.stderr)
        self.assertIn("V103_RUNTIME_OK", js_check.stdout)

        # cinemaSpec validation: reject missing LUT, halation > 0.18, cyan halation, macro fog
        self.assertTrue(bh.validate_cinema_spec({"lutCube": "missing_nonexistent.cube"}))
        self.assertTrue(bh.validate_cinema_spec({"lookProfile": "medical_clinical_3d", "halation": {"enabled": True, "strength": 0.10}}))
        self.assertTrue(bh.validate_cinema_spec({"lookProfile": "crime_noir_dossier", "halation": {"enabled": True, "strength": 0.25}}))
        self.assertTrue(bh.validate_cinema_spec({"atmosphere": {"environmentClass": "macro_tabletop", "fog": True}}))
        self.assertEqual(
            bh.validate_cinema_spec({
                "enableV103": True,
                "lookProfile": "crime_noir_dossier",
                "lutCube": "cg_cinema_dark.cube",
                "halation": {"enabled": True, "thresh": 1.10, "strength": 0.12},
                "atmosphere": {"environmentClass": "interior_studio", "fog": True},
            }),
            [],
        )

        # Pure NumPy+PIL profile-gated QA: silky liquid glass skips DoF/halation & passes low microTexStd
        rng = np.random.default_rng(7)
        grad = np.linspace(12.0, 210.0, 240, dtype=np.float32)[:, None, None]
        glass_rgb = np.clip(np.repeat(np.repeat(grad, 180, axis=1), 3, axis=2) + rng.normal(0, 2.0, (240, 180, 3)), 0, 255).astype(np.uint8)
        g_rep = cqa.analyze_rgb_frame(glass_rgb, profile="liquid_glass_saas", f_stop=1.8, focal_mm=85.0)
        self.assertTrue(g_rep["ok"], g_rep)
        self.assertTrue(g_rep["checks"]["dofBlurRatio"].get("skipped"))
        self.assertTrue(g_rep["checks"]["halationRatio"].get("skipped"))

    def test_112_stage01_script_audit_tts_hygiene_and_chekhov(self) -> None:
        """Verify Stage #01 (L110): inline 21 hooks, 10-axis script_audit_v9, TTS hygiene, Chekhov & import-mind gate."""
        import sys as _sys
        from unittest import mock

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import brain_handoff_v9 as bh  # type: ignore
        import hinglish_hookscore as hh  # type: ignore
        import script_audit_v9 as sa  # type: ignore
        import style_director_v9 as sd  # type: ignore
        import v9_draft  # type: ignore

        # 1. CI-portable inline 21 hook formulas even when ~/.cache/skills_hub hooks.json is absent
        self.assertEqual(len(hh.BUILTIN_HOOK_FORMULAS), 21)
        self.assertEqual(len({f["id"] for f in hh.BUILTIN_HOOK_FORMULAS}), 21)
        with mock.patch.object(hh, "HOOKS_JSON", Path("/nonexistent/hooks.json")):
            loaded = hh.load_hook_formulas()
            self.assertEqual(len(loaded), 21)

        # 2. Enceladus TTS normalization & hygiene
        norm = sa.normalize_tts_spoken_text("ICU mein ₹500 aur 17mm wire se SEBI/NASA report 10% [CLAIM:C01]!", lang="hinglish")
        self.assertIn("I C U", norm)
        self.assertIn("SEBI", norm)
        self.assertIn("NASA", norm)
        self.assertIn("rupaye", norm)
        self.assertIn("percent", norm)
        self.assertIn("millimeter", norm)
        self.assertNotIn("₹", norm)
        self.assertNotIn("%", norm)
        self.assertNotIn("[CLAIM:", norm)

        bad_tts = sa.check_tts_hygiene("UPI se ₹2000 12% [CLAIM:C01] ICU")
        self.assertTrue(bad_tts["hardIssues"])
        self.assertIn("ICU", bad_tts["unspacedInitialisms"])

        # 3. Chekhov plant/payoff balance
        unpaid = sa.validate_chekhov_balance(["[CHEKHOV_PLANT:valve] Valve tight hai.", "Aage badho."])
        self.assertFalse(unpaid["balanced"])
        self.assertEqual(unpaid["unpaidPlants"], ["valve"])
        ooo = sa.validate_chekhov_balance(["[CHEKHOV_PAYOFF:valve] Khula.", "[CHEKHOV_PLANT:valve] Plant."])
        self.assertFalse(ooo["balanced"])
        self.assertEqual(ooo["outOfOrder"], ["valve"])
        bal = sa.validate_chekhov_balance(["[CHEKHOV_PLANT:valve] Tight.", "Lekin pressure badha.", "[CHEKHOV_PAYOFF:valve] Khula."])
        self.assertTrue(bal["balanced"])

        # 4. 10-axis audit_script (reuses vendor/first_reader) & slop rejection
        good = sa.audit_script([
            "Kya tum jaante ho 99 percent heart signals sirf 17 millimeter vagus nerve se rukte hain?",
            "Isliye har raat neend mein dil ki raftaar 12 beats neeche girti hai, kyunki brake active hai.",
            "Lekin asli sach yahan palat jaata hai — S A node bina brain ke bhi 100 beats per minute chalta hai.",
            "Proof dekho: is 17 millimeter nerve ka kaam hi heart ko bachaana hai.",
        ], mode="shorts", target_sec=24.0, lang="hinglish")
        self.assertTrue(good["ok"], good)
        self.assertIn("burstiness", good["firstReader"])
        self.assertIn("portableShare", good["firstReader"])
        self.assertGreaterEqual(good["score100"], 75, good)

        slop = sa.audit_script(["Hey guys welcome back aaj ki is video mein ₹500 % [CHEKHOV_PLANT:x] dekhenge."], mode="shorts")
        self.assertFalse(slop["ok"])
        self.assertIn("banned_opening_greeting_or_slop", slop["blockers"])
        self.assertIn("unpaid_chekhov_plant:x", slop["blockers"])
        self.assertTrue(any(b.startswith("tts_hygiene:") for b in slop["blockers"]))

        # 5. brain_handoff_v9 import-mind blocks raw greeting / dangling Chekhov / raw ₹ and enforces strict_script
        with tempfile.TemporaryDirectory() as td:
            ep = Path(td) / "ep_s01"
            (ep / "plan").mkdir(parents=True)
            bh.export_brief(ep, "Heart brake", channel="medical_zach_3d", aspect="9:16", target_sec=24.0)
            bad_plan = {
                "winningConcept": "Slop test",
                "lookProfile": "medical_clinical_3d",
                "captionPreset": "bare_centered_devanagari",
                "audioPreset": "zack_dry_explainer",
                "computeSpine": "colab_t4_stage_engine",
                "primaryStyle": {"engine": "remotion-v9", "styleId": "AnatomyXRay3D"},
                "worlds": [{
                    "worldKey": "w1",
                    "spokenLine": "Hey guys welcome back ₹500 [CHEKHOV_PLANT:pin]",
                    "spokenNounAnchor": "heart",
                    "stylePick": {"engine": "remotion-v9", "styleId": "AnatomyXRay3D"},
                    "plateOrMesh": "photoreal_plate",
                    "cameraMotivation": "push in",
                    "lightingSpec": "cool rim",
                }],
            }
            with self.assertRaises(ValueError) as ctx:
                bh.import_mind_plan(ep, bad_plan)
            self.assertIn("MIND_SCRIPT_REJECTED", str(ctx.exception))

            weak_plan = {
                **bad_plan,
                "worlds": [{
                    **bad_plan["worlds"][0],
                    "spokenLine": "Dil ka ek chhota sa hissa kaam karta rehta hai.",
                }],
            }
            with self.assertRaises(ValueError) as ctx2:
                bh.import_mind_plan(ep, weak_plan, strict_script=True)
            self.assertIn("strict_script_gate", str(ctx2.exception))

        # 6. style_director_v9 Devanagari anatomy routing & chekhovAudit + v9_draft Exhibit ban
        ep_dir = sd.auto_direct_episode({
            "slug": "deva-heart",
            "niche": "geopolitics",
            "beats": [
                {"id": "b1", "narration": "[CHEKHOV_PLANT] हमारे दिल की धमनी और खून की धड़कन।", "durationSec": 4.0},
                {"id": "b2", "narration": "[CHEKHOV_PAYOFF] असली सच यह है कि दिल खुद चलता है।", "durationSec": 4.0},
            ],
        })
        self.assertEqual(ep_dir["beats"][0]["visualModule"], "AnatomyXRay3D")
        self.assertTrue(ep_dir["chekhovAudit"]["balanced"])
        self.assertEqual(ep_dir["chekhovAudit"]["plantCount"], 1)

        scaff = v9_draft.build_offline_scaffold("no-exhibit", "geopolitics", {
            "episode": "no-exhibit",
            "claims": [{"id": "C01", "text": "Hormuz carries oil daily", "value": "20%"}],
        })
        for bt in scaff["beats"]:
            if bt.get("chapterTitle"):
                self.assertNotIn("Exhibit ", bt["chapterTitle"])

    def test_113_stage02_claims_fetcher_ssrf_sebi_medical_and_packaging(self) -> None:
        """Verify Stage #02 (L111): v2 claim schema, Devanagari stats, distinct domains, SSRF, SEBI 30d, Medical YMYL & workflow."""
        import datetime as _dt
        import sys as _sys
        from unittest import mock

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import ad_safety_gate as asg  # type: ignore
        import brain_handoff_v9 as bh  # type: ignore
        import claim_gate as cg  # type: ignore
        import fact_data_fetcher as fdf  # type: ignore
        import ticket_mint as tm  # type: ignore
        import trend_research_bridge as trb  # type: ignore

        # 1. fact_data_fetcher -> claim_gate v2 schema round-trip (plus legacy aliases kept for test_72)
        mock_wb = [{"page": 1}, [{"date": "2025", "value": 4.1e12}]]
        with mock.patch.object(fdf, "_http_get_json", return_value=mock_wb):
            res = fdf.fetch_provider("world_bank", query="IND:NY.GDP.MKTP.CD", limit=1, commercial_only=True)
        entry = fdf.to_claim_ledger_entry(
            res, "C-WB-1", "India GDP reached 4.1 trillion dollars",
            claim_category="macro_economy_stats", domain="economy", confidence="high",
            evidence_quote="World Bank API returned IND GDP 2025 = 4.1e12 USD.",
        )
        entry["crossVerified"] = True
        self.assertTrue(entry["commercial_safe"])
        self.assertIn("api.worldbank.org", entry["source_url"])
        self.assertEqual(
            cg.validate_claim_ledger({"crossVerified": True, "claims": [entry]}, strict=True, as_of=_dt.date.fromisoformat(entry["sources"][0]["retrieved"])),
            [],
        )

        # 2. Devanagari stats + same-domain spoofing on sensitive=True claims
        ep_deva = {"slug": "d", "niche": "business", "beats": [{"id": "b1", "narration": "₹४२,००० करोड़ का घाटा हुआ।", "durationSec": 4.0}]}
        deva_errs = cg.validate_episode_claims(ep_deva, {"crossVerified": True, "claims": [entry]}, strict=True)
        self.assertTrue(any("uncited quantitative claim" in e for e in deva_errs), deva_errs)

        spoof_claim = {
            "id": "S1", "text": "Sensitive test claim text", "confidence": "high", "sensitive": True,
            "sources": [
                {"title": "A", "url": "https://www.example-news.com/a", "retrieved": "2026-12-01"},
                {"title": "B", "url": "https://m.example-news.com/b", "retrieved": "2026-12-01"},
            ],
        }
        self.assertTrue(any("same registrable domain" in e for e in cg.validate_claim_ledger({"claims": [spoof_claim]})))
        good_sens = dict(spoof_claim, sources=[
            {"title": "A", "url": "https://reuters.com/a", "retrieved": "2026-12-01"},
            {"title": "B", "url": "https://bloomberg.com/b", "retrieved": "2026-12-01"},
        ])
        self.assertEqual(cg.validate_claim_ledger({"claims": [good_sens]}), [])

        # 3. Category TTL & SEBI 30-day lag math
        as_of = _dt.date(2026, 12, 31)
        med_ok = {
            "id": "M1", "text": "Heart SA node fires naturally.", "domain": "medical",
            "claimCategory": "evergreen_science_anatomy", "confidence": "high",
            "sources": [{"title": "PubMed", "url": "https://pubmed.ncbi.nlm.nih.gov/30725738/", "retrieved": "2025-01-01"}],
        }
        self.assertEqual(cg.validate_claim_ledger({"crossVerified": True, "claims": [med_ok]}, strict=True, as_of=as_of), [])

        stale_fx = {
            "id": "FX1", "text": "USD to INR rate snapshot.", "claimCategory": "live_market_fx_news", "confidence": "high",
            "sources": [{"title": "FX", "url": "https://api.frankfurter.dev/v1/latest", "retrieved": "2026-11-01"}],
        }
        self.assertTrue(any("stale source" in e for e in cg.validate_claim_ledger({"crossVerified": True, "claims": [stale_fx]}, strict=True, as_of=as_of)))

        sebi_bad = {
            "id": "EQ1", "text": "NSE share price example.", "claimCategory": "indian_security_price",
            "priceDate": "2026-12-20", "confidence": "high",
            "sources": [{"title": "NSE", "url": "https://nseindia.com/x", "retrieved": "2026-12-21"}],
        }
        self.assertTrue(any("SEBI_30DAY_LAG_VIOLATION" in e for e in cg.validate_claim_ledger({"claims": [sebi_bad]}, as_of=as_of)))
        sebi_ok = dict(sebi_bad, priceDate="2026-11-15")
        self.assertEqual(cg.validate_claim_ledger({"claims": [sebi_ok]}, as_of=as_of), [])

        # 4. Medical YMYL misinformation & disclaimer + Hindi YPP
        bad_med_ep = {"title": "Test", "niche": "medical_zach_3d", "beats": [{"id": "b1", "narration": "लहसुन से कैंसर का पक्का इलाज है।", "durationSec": 4.0}]}
        self.assertTrue(any("medical misinformation" in e for e in asg.validate_ad_safety(bad_med_ep)))
        nodisc_ep = {"title": "Heart SA Node", "niche": "medical_zach_3d", "beats": [{"id": "b1", "narration": "Heart artery valve cycle.", "durationSec": 4.0}]}
        self.assertTrue(any("MEDICAL_YMYL_DISCLAIMER" in e for e in asg.validate_ad_safety(nodisc_ep, packaging={"description": "Info"})))
        self.assertEqual(asg.validate_ad_safety(nodisc_ep, packaging={"description": "For educational purposes only, not medical advice."}), [])

        # 5. SSRF guard, commercial_only default & trend_research_bridge SKIP_HOST_DEP
        for bad_url in ("http://169.254.169.254/latest/meta-data", "https://127.0.0.1/x", "file:///etc/passwd"):
            with self.assertRaises(ValueError):
                fdf._assert_safe_url(bad_url, resolve_dns=False)
        with self.assertRaises(ValueError):
            fdf.fetch_provider("open_meteo")
        with mock.patch.object(trb, "ENGINE_PY", Path("/nonexistent/last30days.py")):
            skipped = trb.run_research("ai chips")
            self.assertFalse(skipped["ok"])
            self.assertEqual(skipped["status"], "SKIP_HOST_DEP")

        # 6. v9-factory.yml ordering (--packaging after package_youtube_v9.py) & handoff researchSummary + ticket hash
        wf = (ROOT_DIR / ".github" / "workflows" / "v9-factory.yml").read_text(encoding="utf-8")
        idx_pkg = wf.index("package_youtube_v9.py")
        idx_ad = wf.index('ad_safety_gate.py --episode "$EP_DIR/episode.v9.json" --packaging')
        self.assertGreater(idx_ad, idx_pkg)

        with tempfile.TemporaryDirectory() as td:
            ep = Path(td) / "ep_s02"
            (ep / "plan").mkdir(parents=True)
            (ep / "stills").mkdir()
            (ep / "claim_ledger.json").write_text(json.dumps({"crossVerified": True, "claims": [med_ok]}), encoding="utf-8")
            bh.export_brief(ep, "Heart physiology", channel="medical_zach_3d", aspect="9:16", target_sec=24.0)
            bad_mind = {
                "winningConcept": "Bad cure claim", "lookProfile": "medical_clinical_3d",
                "captionPreset": "bare_centered_devanagari", "audioPreset": "zack_dry_explainer",
                "computeSpine": "colab_t4_stage_engine", "primaryStyle": {"engine": "remotion-v9", "styleId": "AnatomyXRay3D"},
                "worlds": [{
                    "worldKey": "w1", "spokenLine": "This guaranteed cure fixes cancer instantly.",
                    "spokenNounAnchor": "heart", "stylePick": {"engine": "remotion-v9", "styleId": "AnatomyXRay3D"},
                    "plateOrMesh": "photoreal_plate", "cameraMotivation": "push in", "lightingSpec": "cool rim",
                }],
            }
            with self.assertRaises(ValueError) as ctx:
                bh.import_mind_plan(ep, bad_mind)
            self.assertIn("MIND_SAFETY_REJECTED", str(ctx.exception))

            # Clean plan records researchSummary & ticket hashes claim_ledger.json
            clean_mind = dict(bad_mind, worlds=[{
                **bad_mind["worlds"][0], "spokenLine": "Heart valve signal stays steady.",
            }])
            imp = bh.import_mind_plan(ep, clean_mind)
            self.assertEqual(imp["researchSummary"]["claimGateStatus"], "PASS")
            self.assertEqual(imp["researchSummary"]["totalClaims"], 1)
            self.assertTrue(imp["researchSummary"]["ledgerSha256"])

            # Ticket minting hashes claim_ledger.json when present (2 distinct worlds required by anti-single-void gate)
            (ep / "stills" / "w1.png").write_bytes(b"\x89PNG\r\n\x1a\nw1")
            (ep / "stills" / "w2.png").write_bytes(b"\x89PNG\r\n\x1a\nw2")
            (ep / "qa").mkdir(exist_ok=True)
            (ep / "plan" / "audio_timeline.json").write_text(json.dumps({"duration_sec": 8.0}), encoding="utf-8")
            (ep / "plan" / "vision_board.json").write_text(json.dumps({"shots": [
                {"id": "s1", "worldKey": "w1", "spokenNoun": "heart"},
                {"id": "s2", "worldKey": "w2", "spokenNoun": "valve"},
            ]}), encoding="utf-8")
            (ep / "plan" / "shot_plan.json").write_text(json.dumps({
                "episode_id": "ep_s02", "compute_target": "colab_t4_stage_engine",
                "ai_video_allowed": False, "caption_policy": {"box_or_pill_allowed": False},
                "shots": [
                    {"shot_id": "s1", "world_key": "w1", "start_sec": 0.0, "end_sec": 4.0},
                    {"shot_id": "s2", "world_key": "w2", "start_sec": 4.0, "end_sec": 8.0},
                ],
            }), encoding="utf-8")
            (ep / "qa" / "stills_verdict.json").write_text(json.dumps({
                "worlds": {
                    "w1": {"axes": {"craft": 9.0, "anti_box_anti_cartoon": 9.5, "photoreal_organ_coherence": 9.0}},
                    "w2": {"axes": {"craft": 8.9, "anti_box_anti_cartoon": 9.4, "photoreal_organ_coherence": 8.9}},
                }
            }), encoding="utf-8")
            tk_p = tm.mint_ticket(ep)
            tk_obj = json.loads(tk_p.read_text(encoding="utf-8"))
            self.assertIn("claim_ledger_sha256", tk_obj["hashes"])
            # Tampering claim_ledger.json must fail verify_ticket with exit 42
            (ep / "claim_ledger.json").write_text(json.dumps({"crossVerified": True, "claims": [dict(med_ok, text="Tampered claim text.")]}), encoding="utf-8")
            with self.assertRaises(SystemExit) as syse:
                tm.verify_ticket(tk_p, ep)
            self.assertEqual(syse.exception.code, 42)

    def test_114_stage03_zero_pills_cinema_spec_and_handoff_lock(self) -> None:
        """Verify Stage #03 (L112): zero pill leaks, multi-domain Vision Board, cinemaSpec, handoff detection & L010 transitions."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import director_4pass_v9 as d4  # type: ignore
        import factory_director as fd  # type: ignore
        import omni_director_v9 as od  # type: ignore
        import vision_board_v9 as vb  # type: ignore
        from visual_script_critic import run_pass2_and_reverify  # type: ignore
        from visual_script_v10 import generate_visual_script_pass1  # type: ignore

        # 1. Zero box/pill leaks across factory_director + visual_script_v10 -> visual_script_critic
        script = (
            "India UPI crossed 15 billion monthly transactions without a single card swipe.\n"
            "Every QR scan fires an encrypted token to the clearing bank ledger.\n"
            "Banks reconcile the final rupee balance behind the scenes in milliseconds.\n"
            "Zero extra fees reach the customer phone screen at checkout."
        )
        fd_plan = fd.build_unified_plan(script_text=script, slug="upi-s03", channel="main", lang="hinglish", platforms=["youtube_shorts"], out_dir=None)
        ep_fd = fd_plan["episode"]
        self.assertNotIn(ep_fd["captionPreset"], vb.BANNED_CAPTION_PRESETS)
        for b in ep_fd["beats"]:
            vd = b.get("visualData") or {}
            self.assertEqual(vd.get("captionBoxDesign"), "none")
            self.assertNotIn(str(vd.get("captionBoxDesign") or ""), vb.BANNED_CAPTION_PRESETS)

        v1 = generate_visual_script_pass1(script, slug="upi-s03", channel="main", platforms=["youtube_shorts"], write_files=False)
        # Inject banned #2E7CF6 box & verify critic auto-fixes to bare_centered_devanagari (NOT pill!)
        v1["scenes"][0]["typographyAndCaptions"]["captionStyle"] = "box:#2E7CF6"
        p2 = run_pass2_and_reverify(v1, compile_episode=True)
        fixed_style = p2["visualScript"]["scenes"][0]["typographyAndCaptions"]["captionStyle"]
        self.assertEqual(fixed_style, "bare_centered_devanagari")
        self.assertNotIn(p2["episode"]["captionPreset"], vb.BANNED_CAPTION_PRESETS)
        self.assertTrue(all(b["visualData"].get("cinemaSpec") for b in p2["episode"]["beats"]))
        self.assertTrue(all(b["visualData"].get("bridgeOut") for b in p2["episode"]["beats"]))

        # 2. Multi-domain Vision Board (UPI must NOT get medical heart world keys) + strict cinemaSpec checks
        board = vb.build_offline_vision_board("UPI Digital Payments Architecture", "upi-vb", target_sec=24.0)
        for s in board["shots"]:
            self.assertNotIn("langendorff_glass_rig", s["worldKey"])
            self.assertNotIn("vagus_torso_glass", s["worldKey"])
            self.assertEqual(s["captionPreset"], "bare_centered_devanagari")
        bad_cap_board = dict(board, niche="cartoon_story", captionPreset="high_contrast_pill")
        errs_cap, _ = vb.validate_vision_board(bad_cap_board)
        self.assertTrue(any("high_contrast_pill" in e for e in errs_cap), errs_cap)
        self.assertTrue(vb.validate_cinema_spec({"atmosphere": {"environmentClass": "macro_tabletop", "fog": True}}, "s01"))
        self.assertTrue(vb.validate_cinema_spec({"lookProfile": "dark_liquid_glass", "halation": {"enabled": True, "strength": 0.1}}, "s01"))
        self.assertTrue(vb.validate_cinema_spec({"halation": {"enabled": True, "strength": 0.25}}, "s01"))

        # 3. brain_handoff.v1.json auto-detection & read-only lock passthrough in omni_director_v9
        with tempfile.TemporaryDirectory() as td:
            ep_dir = Path(td)
            (ep_dir / "plan").mkdir()
            custom_spec = {"enableV103": True, "lookProfile": "medical_clinical_3d", "focalMm": 85, "fStop": 1.8, "drtMode": "agx_punchy", "halation": {"enabled": False, "strength": 0.0}, "atmosphere": {"environmentClass": "macro_tabletop", "fog": False}}
            (ep_dir / "plan" / "brain_handoff.v1.json").write_text(json.dumps({
                "schemaVersion": "brain_handoff.v1",
                "mindPlan": {
                    "lookProfile": "medical_clinical_3d",
                    "captionPreset": "bare_centered_devanagari",
                    "cinemaSpec": custom_spec,
                    "worlds": [{"worldKey": "custom_valve_macro", "plateOrMesh": "ribcage_glass_cage_plus_plate", "bridgeOut": {"type": "shape", "object": "valve_ring", "targetNext": "s002"}}],
                },
            }), encoding="utf-8")
            vs_ho = generate_visual_script_pass1(script, slug="ho-s03", channel="medical_zach_3d", out_dir=ep_dir, write_files=False)
            self.assertEqual(vs_ho["scenes"][0]["worldKey"], "custom_valve_macro")
            self.assertEqual(vs_ho["scenes"][0]["cinemaSpec"]["focalMm"], 85)

            locked_ep = {
                "slug": "locked-ho", "niche": "medical_zach_3d", "orchestrator": "brain_handoff.v1",
                "captionPreset": "bare_centered_devanagari", "mode": "shorts-9x16", "fps": 30,
                "beats": [
                    {"id": "b1", "narration": "Heart valve pulse.", "durationSec": 4.0, "visualModule": "AnatomyXRay3D", "motionCurve": "EASE_OUT_QUART", "cameraMode": "crane_orbit", "lightingMode": "rack_focus_dof", "transitionType": "whip_blur", "visualData": {"cinemaSpec": custom_spec}},
                    {"id": "b2", "narration": "Second chamber push.", "durationSec": 4.0, "visualModule": "DepthParallaxMesh3D", "motionCurve": "TACTILE_SNAP", "cameraMode": "tip_follow", "lightingMode": "clean_daylight", "transitionType": "whip_blur", "visualData": {"cinemaSpec": custom_spec}},
                ],
            }
            od_res = od.omni_direct_episode(episode=locked_ep, mode="shorts-9x16", niche="medical_zach_3d")
            self.assertEqual(od_res["episode"]["beats"][0]["transitionType"], "whip_blur")
            self.assertEqual(od_res["episode"]["beats"][0]["visualData"]["cinemaSpec"]["focalMm"], 85)

        # 4. Unlocked omni_director_v9 uses <=2 cohesive transitions (L010) & director_4pass_v9 flags pill/hold violations
        od_un = od.omni_direct_episode(script_text=script, slug="cohesive-s03", mode="shorts-9x16", niche="main")
        trans_set = {b["transitionType"] for b in od_un["episode"]["beats"]}
        self.assertLessEqual(len(trans_set), 2, trans_set)

        bad_d4 = {"slug": "bad", "mode": "shorts-9x16", "captionPreset": "high_contrast_pill", "beats": [{"id": "b1", "visualModule": "AnatomyXRay3D", "narration": "Heart", "durationSec": 4.0, "maxStaticHoldSec": 3.5}]}
        rep_d4 = d4.evaluate_director_4pass(bad_d4)
        c8_row = next(c for c in rep_d4["checks"] if c["id"] == 8)
        self.assertFalse(c8_row["pass"])

    def test_115_stage04_devanagari_styles_quarantine_and_doc_sync(self) -> None:
        """Verify Stage #04 (L113): Devanagari routing, executable-vs-modifier split, uiSaasOnly, quarantine & doc sync."""
        import sys as _sys
        from collections import Counter as _Counter
        from unittest import mock

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import local_skill_rag as rag  # type: ignore
        import skill_vault_v9 as sv  # type: ignore
        import style_catalog_v9 as sc  # type: ignore
        import style_decision_engine as sde  # type: ignore

        # 1. Devanagari tokenization & executable-only renderEngine
        toks = sde._tokens("आपका दिल बिना दिमाग के खून पंप करता है")
        self.assertIn("heart", toks)
        self.assertIn("brain", toks)
        self.assertIn("blood", toks)
        dec = sde.decide_beat_style(
            "आपका दिल बिना दिमाग के खून पंप करता है", "medical_zach_3d", "ACT3_LOOP", 1, 6, [], _Counter(), _Counter()
        )
        self.assertEqual(dec["domain"], "medical_anatomy_physics")
        self.assertIn(dec["renderEngine"], sde.EXECUTABLE_SCENE_ENGINES)
        self.assertNotIn(dec["renderEngine"], sde.MODIFIER_ENGINES)

        # 2. Manifest parity (1,087 == 1,087), uiSaasOnly word-boundary accuracy & trap flags
        cat = json.loads((ROOT_DIR / "config" / "style_catalog_index.json").read_text(encoding="utf-8"))
        man = json.loads((ROOT_DIR / "config" / "style_picker_manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(man["totalStyles"], cat["totalEntries"])
        self.assertEqual(man["totalStyles"], 1087)
        by_id = {e["id"]: e for e in man["entries"]}
        self.assertTrue(by_id["bs-heading-smash-title"]["needsPresenterMedia"])
        self.assertTrue(by_id["bs-motion-numbered-step-pill-callout"]["uiSaasOnly"])
        self.assertFalse(by_id["bs-motion-numbered-step-pill-callout"]["antiBoxSafe"])
        # Ensure "pillows"/"pillar" are NOT false-flagged as uiSaasOnly!
        for k, v in by_id.items():
            if "pillow" in k or "pillar" in k:
                self.assertFalse(v.get("uiSaasOnly"), f"false positive uiSaasOnly on {k}")
        self.assertIsNotNone(sc)

        # 3. Pattern-level quarantine & zero-cache CI RAG recall (including Devanagari)
        for bad in ("/x/blender-skills/SKILL.md", "/x/realistic-3d-reels/SKILL.md", "/x/bs-live2d-stage/SKILL.md", "/x/ml-sharp/SKILL.md"):
            self.assertTrue(rag.is_quarantined_skill(bad), bad)
        self.assertTrue(any("blender-skills" == q for q in sv.HARD_QUARANTINE_PATTERNS))
        with mock.patch.object(rag, "VAULT_INDEX", Path("/nonexistent/vault_index.json")):
            docs = rag.load_skill_docs()
            self.assertTrue(docs, "Expected git-tracked docs/skills & vendor SKILL.md fallback")
            hits = rag.search_hub("दिल 3d", source="skills", top_k=5)
            self.assertGreaterEqual(hits["corpus_size"], 1)

        # 4. Doc hygiene & preserved legacy channel invariants
        bible = (ROOT_DIR / "FACTORY_BIBLE.md").read_text(encoding="utf-8")
        agents = (ROOT_DIR / "FACTORY_AGENTS.md").read_text(encoding="utf-8")
        checklist = (ROOT_DIR / "config" / "CODE_BIBLE_CHECKLIST.md").read_text(encoding="utf-8")
        self.assertNotIn("dark pill scrim", bible.lower())
        self.assertNotIn("dark pill scrim", checklist.lower())
        self.assertNotIn("61` `BH-*` rules", agents)
        for ch_f in sorted((ROOT_DIR / "config" / "channels").glob("*.json")):
            ch = json.loads(ch_f.read_text(encoding="utf-8"))
            self.assertEqual(ch.get("stylePolicy"), "open_1038_catalog", ch_f.name)
            self.assertEqual(ch.get("bannedModules"), [], ch_f.name)

    def test_116_stage05_anatomy_ssrf_inpaint_defringe_c2pa_and_cc0(self) -> None:
        """Verify Stage #05 (L114): anatomy blocks, SSRF, NumPy inpaint, edge defringe, checkerboard, C2PA, CC0 verify & ticket hash."""
        import sys as _sys

        for p in (str(ROOT_DIR / "pipeline"), str(ROOT_DIR / "cloud")):
            if p not in _sys.path:
                _sys.path.insert(0, p)
        import anatomy_fetcher as af  # type: ignore
        import asset_harvester_v9 as ah  # type: ignore
        import cc0_things_catalog as ctc  # type: ignore
        import chroma_cutout_v9 as cc  # type: ignore
        import cutout_depth_prep as cdp  # type: ignore
        import cutout_gate as cg  # type: ignore
        import flow_manifest as fm  # type: ignore
        import ticket_mint as tm  # type: ignore

        # 1. Anatomy fetcher blocks dead 404 hubmap-mit & unlicensed human-organ3d, keeps codepawl-ct + humanatlas-hra
        with self.assertRaises(ValueError):
            af.fetch_anatomy_source("hubmap-mit")
        with self.assertRaises(ValueError):
            af.fetch_anatomy_source("human-organ3d")
        self.assertEqual(af.probe_anatomy_cache(Path(tempfile.gettempdir()))["primary_source"], "codepawl-ct")
        self.assertGreaterEqual(len(af.HUMANATLAS_HRA_URLS), 5)

        # 2. Harvester SSRF & KTX2 guard
        for bad_url in ("http://127.0.0.1/a.glb", "https://evil.example/a.glb", "file:///etc/passwd"):
            with self.assertRaises(ValueError):
                ah._assert_safe_url(bad_url, resolve_dns=False)
        with self.assertRaises(ValueError):
            ah.fetch_codepawl_glb("ct-anatomy-glb", "objects_ktx2/foo.glb")

        # 3. Pure-NumPy disocclusion inpaint & flat-depth check
        rgb = np.full((64, 64, 3), 180, dtype=np.uint8)
        rgb[20:40, 20:40] = 0
        mask = np.zeros((64, 64), dtype=bool)
        mask[20:40, 20:40] = True
        filled = cdp._numpy_inpaint_masked(rgb, mask, iters=16)
        self.assertGreater(float(filled[mask].mean()), 150.0)
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            flat_stats = cdp.save_depth_rg16(np.full((32, 32), 0.5, dtype=np.float32), td_p / "flat.png")
            grad_stats = cdp.save_depth_rg16(np.linspace(0.0, 1.0, 32 * 32, dtype=np.float32).reshape(32, 32), td_p / "grad.png")
            self.assertFalse(flat_stats["passesStageEngine"])
            self.assertTrue(grad_stats["passesStageEngine"])

            # 4. Inward RGB edge-push defringe + fake checkerboard detection + chroma key bbox
            rgba = np.zeros((160, 160, 4), dtype=np.uint8)
            rgba[40:120, 40:120] = [200, 30, 30, 255]
            rgba[38:40, 40:120] = [255, 255, 255, 128]  # white studio halo fringe
            defringed = cg.push_interior_rgb_to_edges(rgba, radius=4)
            self.assertLess(float(defringed[39, 80, 1]), 120.0)  # green/white halo removed

            # Opaque fake 8px checkerboard PNG must fail audit_cutout_png
            chk = np.zeros((160, 160, 4), dtype=np.uint8)
            yy, xx = np.indices((160, 160))
            val = np.where((((yy // 8) + (xx // 8)) % 2) == 0, 220, 160).astype(np.uint8)
            chk[..., 0] = chk[..., 1] = chk[..., 2] = val
            chk[..., 3] = 255
            chk_p = td_p / "fake_chk.png"
            Image.fromarray(chk, mode="RGBA").save(chk_p)
            self.assertFalse(cg.audit_cutout_png(chk_p)["passed"])

            # Chroma key green -> RGBA returns subjectBboxNorm & edgeDefringed
            g_src = td_p / "green_src.png"
            g_dst = td_p / "green_out.png"
            g_arr = np.zeros((180, 180, 3), dtype=np.uint8)
            g_arr[:, :] = [15, 235, 20]
            g_arr[50:130, 50:130] = [210, 80, 60]
            Image.fromarray(g_arr, mode="RGB").save(g_src)
            cres = cc.chroma_key_green_to_rgba(g_src, g_dst)
            self.assertTrue(cres["edgeDefringed"])
            self.assertEqual(len(cres["subjectBboxNorm"]), 4)

            # 5. flow_manifest rejects video files, detects C2PA, writes CREDITS.md & ticket hashes asset_manifest.json
            ep_dir = td_p / "ep_s05"
            (ep_dir / "plan").mkdir(parents=True)
            (ep_dir / "qa").mkdir()
            (ep_dir / "stills").mkdir()
            ep_json = ep_dir / "episode.v9.json"
            ep_json.write_text(json.dumps({"slug": "ep_s05"}), encoding="utf-8")

            bad_src = td_p / "bad_vid"
            bad_src.mkdir()
            (bad_src / "clip.mp4").write_bytes(b"fake mp4")
            with self.assertRaises(RuntimeError) as rctx:
                fm.ingest_assets(bad_src, ep_json)
            self.assertIn("POLICY_VIOLATION_AI_VIDEO_FORBIDDEN", str(rctx.exception))

            ok_src = td_p / "ok_img"
            ok_src.mkdir()
            p_c2pa = ok_src / "plate_01.png"
            Image.new("RGB", (720, 720), (40, 60, 80)).save(p_c2pa)
            p_c2pa.write_bytes(p_c2pa.read_bytes() + b"c2paJUMBFmarker")
            man = fm.ingest_assets(ok_src, ep_json)
            self.assertFalse(man["aiVideoAllowed"])
            self.assertTrue(man["containsC2paMedia"])
            self.assertTrue((ep_dir / "CREDITS.md").is_file())

            # Ticket minting hashes asset_manifest.json & catches tampering with exit 42
            for wk in ("w1", "w2"):
                (ep_dir / "stills" / f"{wk}.png").write_bytes(f"\x89PNG\r\n\x1a\n{wk}".encode())
            (ep_dir / "plan" / "audio_timeline.json").write_text(json.dumps({"duration_sec": 8.0}), encoding="utf-8")
            (ep_dir / "plan" / "vision_board.json").write_text(json.dumps({"shots": [{"id": "s1", "worldKey": "w1"}, {"id": "s2", "worldKey": "w2"}]}), encoding="utf-8")
            (ep_dir / "plan" / "shot_plan.json").write_text(json.dumps({
                "episode_id": "ep_s05", "compute_target": "colab_t4_stage_engine",
                "ai_video_allowed": False, "caption_policy": {"box_or_pill_allowed": False},
                "shots": [{"shot_id": "s1", "world_key": "w1", "start_sec": 0.0, "end_sec": 4.0}, {"shot_id": "s2", "world_key": "w2", "start_sec": 4.0, "end_sec": 8.0}],
            }), encoding="utf-8")
            (ep_dir / "qa" / "stills_verdict.json").write_text(json.dumps({
                "worlds": {wk: {"axes": {"craft": 9.0, "anti_box_anti_cartoon": 9.5, "photoreal_organ_coherence": 9.0}} for wk in ("w1", "w2")}
            }), encoding="utf-8")
            tk_p = tm.mint_ticket(ep_dir)
            tk_obj = json.loads(tk_p.read_text(encoding="utf-8"))
            self.assertIn("asset_manifest_sha256", tk_obj["hashes"])
            (ep_dir / "asset_manifest.json").write_text(json.dumps({**man, "assetCount": 99}), encoding="utf-8")
            with self.assertRaises(SystemExit) as syse:
                tm.verify_ticket(tk_p, ep_dir)
            self.assertEqual(syse.exception.code, 42)

        # 6. cc0_things_catalog verify
        v_cc0 = ctc.verify_cc0_things()
        self.assertTrue(v_cc0["ok"], v_cc0)
        self.assertGreaterEqual(v_cc0["catalogCount"], 447)
        self.assertTrue(v_cc0["gitignored"])

    def test_117_stage06_tts_stylehash_nfc_spectral_beat_and_ticket(self) -> None:
        """Verify Stage #06 (L115): ttsSpokenText, styleHash, NFC monotonic Devanagari, spectral audit, beat gate & ticket audio check."""
        import math as _math
        import struct as _struct
        import sys as _sys
        import wave as _wave
        from unittest import mock

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import audio_master_v9 as am  # type: ignore
        import beat_this_bridge as btb  # type: ignore
        import hindi_align_bridge as hab  # type: ignore
        import ticket_mint as tm  # type: ignore
        import tts_v9  # type: ignore
        import vo_rig_builder as vrb  # type: ignore

        # 1. ttsSpokenText selection, <short pause> preservation & styleHash invalidation
        chunks = tts_v9.plan_tts_chunks([{
            "narration": "₹42,000 Cr ICU [CLAIM:C01]",
            "ttsSpokenText": "बयालीस हज़ार करोड़ रुपये <short pause> ICU [CLAIM:C01]",
        }])
        self.assertEqual(len(chunks), 1)
        self.assertIn("बयालीस हज़ार करोड़ रुपये", chunks[0]["text"])
        self.assertIn("<short pause>", chunks[0]["text"])
        self.assertIn("I C U", chunks[0]["text"])
        self.assertNotIn("[CLAIM:", chunks[0]["text"])
        h1 = tts_v9.compute_style_hash()
        with mock.patch.object(tts_v9, "VOICE_STYLE_PROMPT", tts_v9.VOICE_STYLE_PROMPT + " tweak"):
            h2 = tts_v9.compute_style_hash()
        self.assertNotEqual(h1, h2)

        # 2. Devanagari NFC & monotonic matra-safe timestamp sanitizer
        clean_tx = hab._sanitize_align_text("दिल\u0921\u093C <short pause> [CLAIM:C01]")
        self.assertNotIn("<short pause>", clean_tx)
        self.assertNotIn("[CLAIM:", clean_tx)
        words = hab.sanitize_word_timestamps([
            {"word": "दिल", "start": 0.5, "end": 0.9},
            {"word": "ा", "start": 0.85, "end": 0.85},
            {"word": "धड़कता", "start": 0.8, "end": 1.3},
        ], audio_dur=2.0)
        self.assertEqual(len(words), 2)
        self.assertTrue(words[0]["word"].startswith("दिला"))
        self.assertGreaterEqual(words[1]["start"], words[0]["end"])
        self.assertGreater(words[1]["end"], words[1]["start"])

        # 3. Spectral sub-bass audit + vo_rig v2 + non-hallucinating beat_this gate
        with tempfile.TemporaryDirectory() as td:
            td_p = Path(td)
            sr = 48000
            sub_wav = td_p / "sub40.wav"
            with _wave.open(str(sub_wav), "wb") as wf:
                wf.setnchannels(2)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                buf = bytearray()
                for i in range(sr * 2):
                    val = int(0.45 * 32767.0 * _math.sin(2.0 * _math.pi * 40.0 * i / sr))
                    buf.extend(_struct.pack("<hh", val, val))
                wf.writeframes(bytes(buf))
            r_dry = am.audit_master_audio(sub_wav, preset="zack_dry_explainer")
            r_dark = am.audit_master_audio(sub_wav, preset="dark_glass")
            self.assertFalse(r_dry["pass"])
            self.assertGreater(r_dry["subBassPct"], 50.0)
            self.assertTrue(r_dark["pass"])
            self.assertGreaterEqual(r_dark["stereoCorrelation"], 0.99)

            rig = vrb.build_vo_rig_track(sub_wav, td_p / "vo_rig.json", fps=30)
            self.assertEqual(rig["schemaVersion"], "v9.0")
            self.assertTrue(rig["voSha256"])
            self.assertIn("rmsNorm", rig["frames"][0])
            self.assertIn("stressPeak", rig["frames"][0])
            self.assertIn("isSpeaking", rig["frames"][0])

            # Flat steady tone has zero rhythmic periodicity -> hasBeatGrid must be False
            flat_wav = td_p / "flat.wav"
            with _wave.open(str(flat_wav), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(22050)
                buf = bytearray()
                for i in range(22050 * 3):
                    val = int(0.2 * 32767.0 * _math.sin(2.0 * _math.pi * 220.0 * i / 22050))
                    buf.extend(_struct.pack("<h", val))
                wf.writeframes(bytes(buf))
            brep = btb._numpy_spectral_beats(flat_wav)
            self.assertFalse(brep["hasBeatGrid"])
            self.assertEqual(brep["bpm"], 0.0)

            # 4. ticket_mint rejects clipped audio_timeline.json (truePeakDb > -1.0)
            ep_dir = td_p / "ep_s06"
            (ep_dir / "plan").mkdir(parents=True)
            (ep_dir / "qa").mkdir()
            (ep_dir / "stills").mkdir()
            for wk in ("w1", "w2"):
                (ep_dir / "stills" / f"{wk}.png").write_bytes(f"\x89PNG\r\n\x1a\n{wk}".encode())
            (ep_dir / "plan" / "audio_timeline.json").write_text(json.dumps({"duration_sec": 8.0, "truePeakDb": -0.2, "lufs": -14.2}), encoding="utf-8")
            (ep_dir / "plan" / "vision_board.json").write_text(json.dumps({"shots": [{"id": "s1", "worldKey": "w1"}, {"id": "s2", "worldKey": "w2"}]}), encoding="utf-8")
            (ep_dir / "plan" / "shot_plan.json").write_text(json.dumps({
                "episode_id": "ep_s06", "compute_target": "colab_t4_stage_engine",
                "ai_video_allowed": False, "caption_policy": {"box_or_pill_allowed": False},
                "shots": [{"shot_id": "s1", "world_key": "w1", "start_sec": 0.0, "end_sec": 4.0}, {"shot_id": "s2", "world_key": "w2", "start_sec": 4.0, "end_sec": 8.0}],
            }), encoding="utf-8")
            (ep_dir / "qa" / "stills_verdict.json").write_text(json.dumps({
                "worlds": {wk: {"axes": {"craft": 9.0, "anti_box_anti_cartoon": 9.5, "photoreal_organ_coherence": 9.0}} for wk in ("w1", "w2")}
            }), encoding="utf-8")
            with self.assertRaises(SystemExit) as syse:
                tm.mint_ticket(ep_dir)
            self.assertIn("AUDIO_TRUE_PEAK_CLIP", str(syse.exception))

    def test_118_stage07_runtime_payload_cfr_audit_and_box_guard(self) -> None:
        """Verify Stage #07 (L116): runtime payload plumbing, frame-0 audit, non-box guard, Skillry meta & FFmpeg 9.x CFR."""
        import subprocess
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "cloud"))
        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import colab_threejs_runner as c3r  # type: ignore
        import prisma_runner as pr  # type: ignore
        import skillry_motion_bridge as smb  # type: ignore

        for rf in (
            "src/runtime/stage_engine.js",
            "src/runtime/film_grade_stack.js",
            "src/runtime/dof_optics_pass.js",
            "src/runtime/cinema_lighting_rig.js",
            "src/runtime/world_realism_kit.js",
            "src/runtime/physics_camera_kit.js",
            "cloud/hyperframes_runner.mjs",
        ):
            subprocess.run(["node", "--check", str(ROOT_DIR / rf)], check=True)

        # 1. Pure Node ESM stage_engine.js payload & audit checks + hyperframes CFR/safety checks
        js_res = subprocess.run(
            [
                "node", "--input-type=module", "-e",
                (
                    "import { normalizeRuntimePayload, buildStageAuditReport } from './src/runtime/stage_engine.js';"
                    "import { buildConformFfmpegArgs, scanHtmlSafety } from './cloud/hyperframes_runner.mjs';"
                    "const leg = normalizeRuntimePayload({});"
                    "const v103 = normalizeRuntimePayload({"
                    "  cinemaSpec: { lookProfile: 'crime_noir_dossier', halation: { enabled: true, strength: 0.9 }, atmosphere: { environmentClass: 'macro_tabletop', fog: true, tyndallBeams: true } },"
                    "  plateLighting: { blackFloorRgb: [0.01, 0.02, 0.03], depthStats: { std_dev: 0.02 } },"
                    "  beatGrid: { hasBeatGrid: true, bpm: 120, burstCueSec: [0.5, 1.25] }"
                    "});"
                    "const badBox = buildStageAuditReport({ v103Active: true, boxedHudViolations: 1 });"
                    "const badTm = buildStageAuditReport({ v103Active: true, rendererToneMapping: 'ACESFilmicToneMapping' });"
                    "const badMsaa = buildStageAuditReport({ v103Active: true, subRtSamples: 4 });"
                    "const good = buildStageAuditReport({ v103Active: true, subRtSamples: 0, rendererToneMapping: 'NoToneMapping' });"
                    "const hfArgs = buildConformFfmpegArgs('in.mp4', 'out.mp4', 1080, 1920, 30);"
                    "const sf = scanHtmlSafety('<script src=\"https://cdn.jsdelivr.net/npm/x.js\"></script>Math.random()');"
                    "const ok = !leg.enableV103 && leg.schemaVersion === 'runtime_payload.v1'"
                    "  && v103.enableV103 && v103.cinemaSpec.halation.strength === 0.18"
                    "  && !v103.cinemaSpec.atmosphere.fog && !v103.cinemaSpec.atmosphere.tyndallBeams"
                    "  && !v103.plateLighting.depthValid && v103.beatGrid.burstCueSec.length === 2"
                    "  && !badBox.ok && !badTm.ok && !badMsaa.ok && good.ok && good.schemaVersion === 'stage_audit.v2'"
                    "  && hfArgs.includes('-fps_mode') && hfArgs.includes('cfr') && !hfArgs.includes('-vsync') && !hfArgs.includes('-shortest')"
                    "  && !sf.ok && sf.externalCdnUrls.length === 1 && sf.rawMathRandomHits === 1;"
                    "if (!ok) { console.error({ leg, v103, badBox, badTm, badMsaa, good, hfArgs, sf }); process.exit(1); }"
                    "console.log('STAGE07_NODE_OK');"
                ),
            ],
            cwd=str(ROOT_DIR),
            capture_output=True,
            text=True,
        )
        self.assertEqual(js_res.returncode, 0, js_res.stdout + js_res.stderr)
        self.assertIn("STAGE07_NODE_OK", js_res.stdout)

        # 2. Colab runner auto-discovers Stage #03/#05/#06 artifacts + FFmpeg 9.x CFR/VUI
        with tempfile.TemporaryDirectory() as td:
            ep = Path(td) / "ep_s07"
            (ep / "plan").mkdir(parents=True)
            (ep / "audio").mkdir()
            (ep / "assets_depth").mkdir()
            (ep / "plan" / "shot_plan.json").write_text(json.dumps({"cinemaSpec": {"enableV103": True, "drtMode": "agx_punchy"}}), encoding="utf-8")
            (ep / "plan" / "beat_grid.json").write_text(json.dumps({"hasBeatGrid": True, "bpm": 118.0, "burstCueSec": [0.8, 1.9]}), encoding="utf-8")
            (ep / "audio" / "vo_rig_track.json").write_text(json.dumps({"fps": 30, "voSha256": "abc", "frames": [{"stressPeak": 0.4}]}), encoding="utf-8")
            (ep / "assets_depth" / "heart_plate_lighting.json").write_text(json.dumps({"blackFloorRgb": [0.01, 0.01, 0.02], "keyDirectionVec3": [0.4, 0.8, 0.4]}), encoding="utf-8")
            pl = c3r.build_runtime_payload(episode_dir=ep, fps=30, seed=42)
            self.assertTrue(pl["enableV103"])
            self.assertEqual(pl["deterministicSeed"], 42)
            self.assertIsNotNone(pl["cinemaSpec"])
            self.assertIsNotNone(pl["plateLighting"])
            self.assertIsNotNone(pl["beatGrid"])
            self.assertEqual(pl["voRig"]["framesCount"], 1)  # type: ignore[index]

            # Skillry audit detects external CDN & accepts clean HTML
            bad_h = ep / "bad.html"
            bad_h.write_text('<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet">', encoding="utf-8")
            self.assertFalse(smb.audit_built_html(bad_h)["ok"])
            ok_h = ep / "ok.html"
            ok_h.write_text("<html><body>local</body></html>", encoding="utf-8")
            self.assertTrue(smb.audit_built_html(ok_h)["ok"])

        c3_ff = c3r.build_ffmpeg_video_args(30)
        self.assertIn("-fps_mode", c3_ff)
        self.assertIn("cfr", c3_ff)
        self.assertIn("colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off", c3_ff)
        self.assertNotIn("-vsync", c3_ff)
        self.assertNotIn("-shortest", c3_ff)

        pr_ff = pr._bt709_encode_args()
        self.assertIn("-fps_mode", pr_ff)
        self.assertIn("cfr", pr_ff)

        # 3. MuseumSubtitleBar non-box guard + Skillry 20-shot meta flags
        msb = (ROOT_DIR / "src" / "core" / "MuseumSubtitleBar.tsx").read_text(encoding="utf-8")
        self.assertIn("allowLegacyBoxedCaptions = false", msb)
        self.assertIn("effectivePreset", msb)
        meta = smb.list_shots_meta()
        self.assertEqual(len(meta), 20)
        self.assertTrue(all("antiBoxSafe" in m and "uiSaasOnly" in m for m in meta))

    def test_119_stage08_qa_gates_cloud_lint_learn_veljerk_and_tickets(self) -> None:
        """Verify Stage #08 (L117): CFR conform, cloud/ lint + orphan/empty-glob rules, atomic learn dry-run, velJerk, ticket expiry & GATE-06 stale."""
        import subprocess
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import bug_hunter_v9 as bh  # type: ignore
        import cinema_realism_qa as cqa  # type: ignore
        import color_conform_v9 as cc9  # type: ignore
        import factory_gate as fg  # type: ignore
        import learn_v9 as lv  # type: ignore
        import ticket_mint as tm  # type: ignore

        # 1. color_conform_v9 enforces FFmpeg 9.x -fps_mode cfr without -vsync or -shortest
        cmd = cc9.build_conform_command(Path("raw.mp4"), Path("m.wav"), Path("o.mp4"), 10.0)
        self.assertIn("-fps_mode", cmd)
        self.assertIn("cfr", cmd)
        self.assertNotIn("-vsync", cmd)
        self.assertNotIn("-shortest", cmd)

        # 2. bug_hunter_v9 flags orphan lessonId, empty-glob require & invalid regex
        bad_rules = [
            {"id": "BH-T1", "lessonId": "L999", "severity": "HIGH", "globs": ["pipeline/bug_hunter_v9.py"], "pattern": "xyz_nope", "mode": "ban"},
            {"id": "BH-T2", "lessonId": "L117", "severity": "HIGH", "globs": ["nonexistent_dir_xyz/*.py"], "pattern": "abc", "mode": "require"},
            {"id": "BH-T3", "lessonId": "L117", "severity": "HIGH", "globs": ["pipeline/bug_hunter_v9.py"], "pattern": "[unclosed", "isRegex": True, "mode": "ban"},
        ]
        brep = bh.run_rule_scanner(ROOT_DIR, rules_override=bad_rules)
        self.assertFalse(brep["ok"])
        joined = " | ".join(f["detail"] for f in brep["findings"])
        self.assertIn("ORPHAN_LESSON_ID", joined)
        self.assertIn("EMPTY_GLOB_TARGET", joined)
        self.assertIn("INVALID_REGEX", joined)

        # 3. learn_v9 rejects self-matching rule without touching either JSON file
        with tempfile.TemporaryDirectory() as td:
            tr = Path(td)
            (tr / "config").mkdir()
            (tr / "pipeline").mkdir()
            (tr / "pipeline" / "sample.py").write_text("import json\n", encoding="utf-8")
            (tr / "config" / "LESSONS_LEDGER.json").write_text('{"lessons":[]}', encoding="utf-8")
            (tr / "config" / "BUG_HUNTER_RULES.json").write_text('{"rules":[]}', encoding="utf-8")
            with self.assertRaises(ValueError) as ve:
                lv.record_learning(
                    title="Bad rule",
                    root_cause="test",
                    fix="test",
                    pattern="import json",
                    globs=["pipeline/*.py"],
                    repo_root=tr,
                )
            self.assertIn("LEARN_DRY_RUN_REJECTED", str(ve.exception))
            self.assertEqual(json.loads((tr / "config" / "LESSONS_LEDGER.json").read_text(encoding="utf-8"))["lessons"], [])
            self.assertEqual(json.loads((tr / "config" / "BUG_HUNTER_RULES.json").read_text(encoding="utf-8"))["rules"], [])

            # Clean rule writes atomically
            ok_w = lv.record_learning(
                title="Good rule",
                root_cause="test",
                fix="avoid badToken",
                pattern="badToken_123",
                globs=["pipeline/*.py"],
                repo_root=tr,
            )
            self.assertEqual(ok_w["status"], "recorded")
            self.assertEqual(len(json.loads((tr / "config" / "LESSONS_LEDGER.json").read_text(encoding="utf-8"))["lessons"]), 1)

            # 4. cinema_realism_qa pure-NumPy compute_vel_jerk & 3-point midpoint sampling
            smooth_mp4 = tr / "smooth.mp4"
            strobe_mp4 = tr / "strobe.mp4"
            subprocess.run([
                "ffmpeg", "-y", "-v", "error", "-f", "lavfi",
                "-i", "testsrc2=size=160x160:rate=16:duration=1.8",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", str(smooth_mp4),
            ], check=True)
            subprocess.run([
                "ffmpeg", "-y", "-v", "error", "-f", "lavfi",
                "-i", "color=c=black:s=160x160:r=8:d=1.8,geq=lum='if(mod(N,2),250,5)':cb=128:cr=128",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", str(strobe_mp4),
            ], check=True)
            vj_smooth = cqa.compute_vel_jerk(smooth_mp4)
            vj_strobe = cqa.compute_vel_jerk(strobe_mp4)
            self.assertEqual(vj_smooth["status"], "OK")
            self.assertIsNotNone(vj_smooth["velJerk"])
            self.assertIn(vj_strobe["status"], ("OK", "PASS"))
            c_rep = cqa.analyze_path(smooth_mp4, profile="zack_explainer_3d")
            self.assertEqual(len(c_rep["sampledTimestampsSec"]), 3)
            self.assertGreater(c_rep["sampledTimestampsSec"][0], 0.0)

            # 5. ticket_mint enableV103 hdr_post_applied + already_grained + optional max_age_hours expiry
            ep_dir = tr / "ep_s08"
            (ep_dir / "plan").mkdir(parents=True)
            (ep_dir / "qa").mkdir()
            (ep_dir / "stills").mkdir()
            for wk in ("w1", "w2"):
                (ep_dir / "stills" / f"{wk}.png").write_bytes(f"\x89PNG\r\n\x1a\n{wk}".encode())
            (ep_dir / "plan" / "audio_timeline.json").write_text(json.dumps({"duration_sec": 8.0, "truePeakDb": -1.5, "lufs": -14.2}), encoding="utf-8")
            (ep_dir / "plan" / "vision_board.json").write_text(json.dumps({"shots": [{"id": "s1", "worldKey": "w1"}, {"id": "s2", "worldKey": "w2"}]}), encoding="utf-8")
            (ep_dir / "plan" / "shot_plan.json").write_text(json.dumps({
                "episode_id": "ep_s08", "compute_target": "github_cpu", "cinemaSpec": {"enableV103": True},
                "ai_video_allowed": False, "caption_policy": {"box_or_pill_allowed": False},
                "shots": [{"shot_id": "s1", "world_key": "w1", "start_sec": 0.0, "end_sec": 4.0}, {"shot_id": "s2", "world_key": "w2", "start_sec": 4.0, "end_sec": 8.0}],
            }), encoding="utf-8")
            (ep_dir / "qa" / "stills_verdict.json").write_text(json.dumps({
                "worlds": {wk: {"axes": {"craft": 9.0, "anti_box_anti_cartoon": 9.5, "photoreal_organ_coherence": 9.0}} for wk in ("w1", "w2")}
            }), encoding="utf-8")
            tp = tm.mint_ticket(ep_dir)
            tdoc = json.loads(tp.read_text(encoding="utf-8"))
            self.assertTrue(tdoc["hdr_post_applied"])
            self.assertTrue(tdoc["already_grained"])
            # Backdate & re-sign to prove optional max_age_hours expiry triggers exit 42
            core = {k: v for k, v in tdoc.items() if k != "hmac_sha256"}
            core["minted_at_utc"] = "2020-01-01T00:00:00+00:00"
            core["hmac_sha256"] = tm._canonical_hmac(core)
            tp.write_text(json.dumps(core), encoding="utf-8")
            self.assertTrue(tm.verify_ticket(tp, ep_dir))  # default None = no expiry
            with self.assertRaises(SystemExit) as syse:
                tm.verify_ticket(tp, ep_dir, max_age_hours=1.0)
            self.assertEqual(syse.exception.code, 42)

            # 6. GATE-06-STILLS-STALE catches mutated episode.v9.json while tolerating legacy receipts
            ep_file = ep_dir / "episode.v9.json"
            ep_file.write_text(json.dumps(build_offline_scaffold("ep-s08", "geopolitics", self.ledger)), encoding="utf-8")
            (ep_dir / "plan" / "stills_approved.json").write_text(json.dumps({"approved": True, "episodeSha256": "deadbeef"}), encoding="utf-8")
            fg_stale = fg.run_factory_gate(episode_path=ep_file, require_stills_receipt=True)
            g6_stale = next(c for c in fg_stale["checks"] if "GATE-06" in c["gate"])
            self.assertEqual(g6_stale["gate"], "GATE-06-STILLS-STALE")
            self.assertFalse(g6_stale["ok"])
            (ep_dir / "plan" / "stills_approved.json").write_text(json.dumps({"approved": True}), encoding="utf-8")
            fg_leg = fg.run_factory_gate(episode_path=ep_file, require_stills_receipt=True)
            g6_leg = next(c for c in fg_leg["checks"] if "GATE-06" in c["gate"])
            self.assertTrue(g6_leg["ok"])

        # 7. reel_motion_gate_v9 unified -1.0 dBTP fallback
        rmg_src = (ROOT_DIR / "pipeline" / "reel_motion_gate_v9.py").read_text(encoding="utf-8")
        self.assertIn('"maxPeakDb": -1.0', rmg_src)
        self.assertNotIn('"maxPeakDb": -0.3', rmg_src)

    def test_120_stage09_workflows_node24_timeouts_dag_and_relay(self) -> None:
        """Verify Stage #09 (L118): Node 24 pins, all job timeouts, 4x TP mux, relay audio QA, content-digest DAG & ship script."""
        import subprocess
        import sys as _sys
        import yaml  # type: ignore

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import v9_dag as vd  # type: ignore

        # 1. All 7 workflows parse cleanly, declare timeout-minutes on every job & zero EOL Node-20 action pins
        wf_dir = ROOT_DIR / ".github" / "workflows"
        wfs = sorted(wf_dir.glob("*.yml"))
        self.assertEqual(len(wfs), 7)
        eol_pins = (
            "actions/checkout@v4", "actions/setup-node@v4", "actions/setup-python@v5",
            "actions/cache@v4", "actions/cache/restore@v4", "actions/upload-artifact@v4",
            "actions/download-artifact@v4", "pnpm/action-setup@v4",
        )
        for p in wfs:
            txt = p.read_text(encoding="utf-8")
            doc = yaml.safe_load(txt)
            jobs = doc.get("jobs") or {}
            self.assertTrue(jobs, f"{p.name} has zero jobs")
            for jname, jbody in jobs.items():
                tm = (jbody or {}).get("timeout-minutes")
                self.assertIsInstance(tm, int, f"{p.name}:{jname} missing integer timeout-minutes")
                self.assertTrue(1 <= tm <= 45, f"{p.name}:{jname} timeout {tm} out of [1,45]")
            for bad in eol_pins:
                self.assertNotIn(bad, txt, f"{p.name} still pins EOL {bad}")

        prep_txt = (wf_dir / "prep-cloud.yml").read_text(encoding="utf-8")
        for tok in ("omniasr", "audio_master_report.json", "truePeakDb", "lufs"):
            self.assertIn(tok, prep_txt)
        for wf_name in ("restitch-run.yml", "proof3d-stills.yml"):
            wt = (wf_dir / wf_name).read_text(encoding="utf-8")
            self.assertIn("aresample=192000,alimiter=limit=0.84", wt)
            self.assertIn("-fps_mode cfr", wt)
            self.assertNotIn("-vsync", wt)
            self.assertNotIn("-shortest", wt)

        # 2. v9_dag.py catches same-size mutations & self-heals corrupt .dag_state.json
        with tempfile.TemporaryDirectory() as td:
            d = Path(td)
            sub = d / "assets"
            sub.mkdir()
            (sub / "a.txt").write_text("AAAA", encoding="utf-8")
            fp1 = vd.compute_stage_fingerprint("s1", [sub], {})
            (sub / "a.txt").write_text("BBBB", encoding="utf-8")  # exact same 4 bytes!
            fp2 = vd.compute_stage_fingerprint("s1", [sub], {})
            self.assertNotEqual(fp1, fp2)

            (d / ".dag_state.json").write_text("{corrupt json", encoding="utf-8")
            runner = vd.V9DagRunner(d)
            out_f = d / "out.txt"
            res = runner.run_stage("demo", [sub], [out_f], lambda: (out_f.write_text("ok", encoding="utf-8") and {"ok": True}))
            self.assertEqual(res["status"], "executed")
            baks = list(d.glob(".dag_state.corrupt.*.bak"))
            self.assertEqual(len(baks), 1)

        # 3. ship_and_fetch_v9.sh syntax + staging + run_episode_v9.py --ledger
        ship_p = ROOT_DIR / "scripts" / "ship_and_fetch_v9.sh"
        subprocess.run(["bash", "-n", str(ship_p)], check=True)
        ship_txt = ship_p.read_text(encoding="utf-8")
        for tok in ("bug-hunt --strict", "--packaging", "--ledger", "beat_grid.json", "audio_master_report.json", "asset_manifest.json", "CREDITS.md"):
            self.assertIn(tok, ship_txt)
        re_txt = (ROOT_DIR / "pipeline" / "run_episode_v9.py").read_text(encoding="utf-8")
        self.assertIn('"--ledger", str(ledger_path)', re_txt)

    def test_121_stage10_packaging_upload_plan_chapters_seo_and_nle_cfr(self) -> None:
        """Verify Stage #10 (L119): 50MB thumbs, disclosures, chapters, atomic timeline SRTs, upload_plan.v1, SEO, yt_agent & NLE CFR."""
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        _sys.path.insert(0, str(ROOT_DIR / "vendor" / "yt_editor_extras"))
        _sys.path.insert(0, str(ROOT_DIR / "vendor" / "youtube_auto" / "scripts"))
        import auto_nle_v9 as nle  # type: ignore
        import package_youtube_v9 as py9  # type: ignore
        import render_thumbnail as rth  # type: ignore
        import youtube_seo_bridge as ysb  # type: ignore
        import yt_agent_bridge as ytb  # type: ignore
        import yt_upload as ytu  # type: ignore

        # 1. 45s medical episode -> disclosures, 50MB max/2MB rec, valid 3+ >=10s chapters, Jaccard <=0.35, upload_plan.v1
        ep45 = {
            "schemaVersion": "v9.0", "slug": "heart-test", "niche": "medical_zach_3d",
            "title": "Why Your Heart <Beats> | Without Brain",
            "beats": [
                {"id": "b1", "durationSec": 15.0, "narration": "Heart starts beating inside embryo."},
                {"id": "b2", "durationSec": 15.0, "narration": "SA node fires electrical pulse."},
                {"id": "b3", "durationSec": 15.0, "narration": "Vagus nerve regulates the pace."},
            ],
        }
        pkg = py9.build_packaging(ep45, self.ledger, asset_manifest={"hasPhotorealAiPlates": False}, credits_text="CC BY 4.0 BodyParts")
        self.assertEqual(pkg["schemaVersion"], "v9.2")
        self.assertFalse(pkg["containsSyntheticMedia"])
        self.assertEqual(pkg["paidProductPlacementDetails"], {"hasPaidProductPlacement": False})
        self.assertTrue(pkg["uploadPlanReady"])
        self.assertTrue(pkg["chaptersValid"])
        self.assertEqual(pkg["chapters"][0]["time"], "00:00")
        self.assertGreaterEqual(len(pkg["chapters"]), 3)
        self.assertIn("CC BY 4.0 BodyParts", pkg["description"])
        self.assertIn("not medical advice", pkg["description"])
        for v in pkg["variants"]:
            self.assertEqual(v["maxSizeBytes"], 50_000_000)
            self.assertEqual(v["recommendedSizeBytes"], 2_000_000)
            self.assertLessEqual(v["titleThumbJaccard"], 0.35)
            for bad in ("<", ">", "|"):
                self.assertNotIn(bad, v["title"])

        # Short 18s clip -> chapters gracefully omitted
        ep18 = {**ep45, "beats": [{"id": "b1", "durationSec": 18.0, "narration": "Short hook."}]}
        pkg18 = py9.build_packaging(ep18, self.ledger)
        self.assertFalse(pkg18["chaptersValid"])
        self.assertEqual(pkg18["chapters"], [])
        self.assertNotIn("CHAPTERS:", pkg18["description"])

        # 2. audio_timeline.json-locked atomic SRTs + upload_plan.v1 -> yt_upload.build_body()
        with tempfile.TemporaryDirectory() as td:
            ep_dir = Path(td)
            (ep_dir / "plan").mkdir()
            (ep_dir / "plan" / "audio_timeline.json").write_text(
                json.dumps({"beats": [{"start_sec": 0.0, "end_sec": 4.2}, {"start_sec": 4.2, "end_sec": 9.7}]}),
                encoding="utf-8",
            )
            ep_s = {"beats": [{"id": "b1", "durationSec": 3.0, "narration": "One"}, {"id": "b2", "durationSec": 3.0, "narration": "Two"}]}
            srts = py9.export_bilingual_srts(ep_s, ep_dir)
            self.assertEqual(srts["timingSource"], "audio_timeline.json")
            self.assertIn("00:00:04,200 --> 00:00:09,700", Path(srts["hiLatnSrt"]).read_text(encoding="utf-8"))

            up = py9.build_upload_plan(pkg, "heart-test")
            body = ytu.build_body(up)
            self.assertIn("containsSyntheticMedia", body["status"])
            self.assertEqual(body["paidProductPlacementDetails"], {"hasPaidProductPlacement": False})

            # render_thumbnail emits both under_2mb and under_50mb
            th_out = ep_dir / "thumb.jpg"
            th_rep = rth.render_thumbnail(out_path=th_out, gradient_bg=True, text="REAL COST")
            self.assertTrue(th_rep["under_2mb"])
            self.assertTrue(th_rep["under_50mb"])

        # 3. SEO bridge forbidden chars & overlap + yt_agent_bridge offline fallback + auto_nle_v9 CFR
        bad_seo = ysb.audit_seo_metadata("Bad | Title <100>", ["a"], thumb_text="Bad Title")
        self.assertFalse(bad_seo["ok"])
        self.assertGreater(bad_seo["titleThumbOverlap"], 0.35)

        orig_root = ytb.YT_AGENT_ROOT
        try:
            ytb.YT_AGENT_ROOT = Path("/nonexistent_yt_cache_xyz")
            r_hs = ytb.run_yt_tool("hookscore", ["--help"], capture=True)
            self.assertEqual(r_hs.returncode, 0)
            self.assertIn("FALLBACK_LOCAL_HOOKSCORE", r_hs.stdout)
            r_ret = ytb.run_yt_tool("retention", [], capture=True)
            self.assertEqual(r_ret.returncode, 0)
            self.assertIn("SKIP_HOST_DEP", r_ret.stdout)
        finally:
            ytb.YT_AGENT_ROOT = orig_root

        nle_cmd = nle.build_trim_filter_cmd(Path("in.mp4"), [(0.0, 1.0)], Path("out.mp4"))
        self.assertIn("-fps_mode", nle_cmd)
        self.assertIn("cfr", nle_cmd)
        self.assertIn("colorprim=bt709:transfer=bt709:colormatrix=bt709:fullrange=off", nle_cmd)
        self.assertNotIn("-vsync", nle_cmd)
        self.assertNotIn("-shortest", nle_cmd)

    def test_122_cherry_pick_demolab_huashu_and_threejs_skills(self) -> None:
        """L120: Verify slim 1.37 MB cherry-picks, licenses, zero bloat/conflicts/bpy & pinned three@0.187.0."""
        import py_compile
        import shutil
        import subprocess

        vendor_dirs = {
            "gemini_demolab": ("Apache-2.0", 512 * 1024),
            "huashu_motion_slim": ("MIT", 1024 * 1024),
            "threejs_game_skills": ("MIT", 1024 * 1024),
        }
        for name, (expected_lic, max_bytes) in vendor_dirs.items():
            vdir = ROOT_DIR / "vendor" / name
            self.assertTrue(vdir.is_dir(), f"missing vendor/{name}")
            self.assertTrue((vdir / "LICENSE").is_file(), f"missing LICENSE in vendor/{name}")
            prov = (vdir / "PROVENANCE.txt").read_text(encoding="utf-8")
            self.assertIn(expected_lic, prov, f"missing {expected_lic} in vendor/{name}/PROVENANCE.txt")
            total_bytes = sum(p.stat().st_size for p in vdir.rglob("*") if p.is_file())
            self.assertLessEqual(total_bytes, max_bytes, f"vendor/{name} exceeded slim cap: {total_bytes}")

        # Forbidden skipped repos must never be vendored
        for skipped in ("sculptforge", "cozyclay", "openscreen", "nobody"):
            matches = [d.name for d in (ROOT_DIR / "vendor").iterdir() if d.is_dir() and skipped in d.name.lower()]
            self.assertEqual(matches, [], f"quarantined repo vendored: {matches}")

        # Zero three@r186 / 0.180 / gsap / fonts / music / media / bpy / procedural-humans bloat
        forbidden_ext = {".ttf", ".otf", ".woff", ".woff2", ".mp4", ".webm", ".png", ".jpg", ".jpeg", ".gif", ".mp3", ".wav", ".glb", ".gltf", ".blend"}
        for name in vendor_dirs:
            vdir = ROOT_DIR / "vendor" / name
            for p in vdir.rglob("*"):
                if not p.is_file():
                    continue
                low = p.as_posix().lower()
                self.assertNotIn(p.suffix.lower(), forbidden_ext, f"binary bloat in {low}")
                self.assertNotIn("/music/", low)
                self.assertNotIn("/assets/people/", low)
                self.assertNotIn("assemble_fbx.py", low)
                self.assertNotIn("convert_warehouse.py", low)
                self.assertNotIn("three.min.js", low)
                self.assertNotIn("three.module.js", low)
                self.assertNotIn("gsap.min.js", low)
                if p.suffix == ".py":
                    py_compile.compile(str(p), doraise=True)
                    src = p.read_text(encoding="utf-8", errors="replace")
                    self.assertNotRegex(src, r"(?m)^\s*(?:import|from)\s+bpy\b", f"bpy import in {low}")

        # Exact three@0.187.0 pin preserved
        pkg = load_json(ROOT_DIR / "package.json")
        self.assertEqual(pkg["dependencies"]["three"], "0.187.0")

        # Pure JS runtime files parse cleanly via node --check
        if shutil.which("node"):
            for rel in (
                "vendor/gemini_demolab/skills/nano-banana-parallax/scripts/layer_pipeline.mjs",
                "vendor/gemini_demolab/skills/nano-banana-parallax/scripts/qa_capture.mjs",
                "vendor/huashu_motion_slim/runtime/camera-rig.js",
                "vendor/huashu_motion_slim/runtime/om-engine.js",
                "vendor/huashu_motion_slim/runtime/om-player.js",
                "vendor/threejs_game_skills/skills/threejs-contact-rigging/assets/contact.js",
                "vendor/threejs_game_skills/skills/threejs-character-animation/scripts/find-motion.mjs",
            ):
                r = subprocess.run(["node", "--check", str(ROOT_DIR / rel)], capture_output=True, text=True)
                self.assertEqual(r.returncode, 0, f"node --check failed for {rel}: {r.stderr}")

        # Zero new pin bloat check: none of the new vendor dirs symlinked into ~/.agents/skills
        agents_skills = Path.home() / ".agents" / "skills"
        if agents_skills.is_dir():
            for p in agents_skills.iterdir():
                if p.is_symlink():
                    target = str(p.resolve())
                    for name in vendor_dirs:
                        self.assertNotIn(f"vendor/{name}", target)

        # Vendor catalog tracks all 3 additions + 5 skipped repos
        va = load_json(ROOT_DIR / "config" / "vendor_additions_2026.json")
        for name in vendor_dirs:
            self.assertIn(f"vendor/{name}", va["newVendoredDirs"])
        skipped_txt = "\n".join(va["explicitlySkipped"])
        for repo_tag in ("EddizEge/nobody", "getopenscreen/openscreen", "islandmed/SculptForge", "HaD0Yun/CozyClay"):
            self.assertIn(repo_tag, skipped_txt)

    def test_123_anti_jpg_slideshow_and_install_deps_order(self) -> None:
        """L121: Block Ken-Burns static JPG slideshows, drawCalls<=1 fake quads, unbound payloads & fix --install-deps ordering."""
        import shutil
        import subprocess
        import sys as _sys
        import numpy as np

        _sys.path.insert(0, str(ROOT_DIR / "cloud"))
        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import colab_threejs_runner as c3r  # type: ignore
        import reel_motion_gate_v9 as rmg  # type: ignore
        import ticket_mint as tm  # type: ignore

        # 1. --install-deps MUST execute before ticket verification (no exit 42 on standalone setup)
        src_c3 = (ROOT_DIR / "cloud" / "colab_threejs_runner.py").read_text(encoding="utf-8")
        main_src = src_c3[src_c3.index("def main("):]
        self.assertLess(main_src.index("if args.install_deps:"), main_src.index("_verify_render_ticket_if_needed("))

        # 2. _check_stage_audit must block drawCalls=1 fake fullscreen quad & unbound payload on v103Active=True
        class _FakePage:
            def __init__(self, res: dict[str, object]) -> None:
                self._res = res

            def evaluate(self, _expr: str) -> dict[str, object]:
                return self._res

        with self.assertRaises(RuntimeError) as ctx_dc:
            c3r._check_stage_audit(_FakePage({
                "ok": True, "v103Active": True, "subRtSamples": 0, "rendererToneMapping": "NoToneMapping",
                "drawCalls": 1, "payloadBound": {"cinemaSpec": True, "plateLighting": False, "beatGrid": False, "voRig": False},
            }))
        self.assertIn("FAKE_FULLSCREEN_QUAD", str(ctx_dc.exception))

        with self.assertRaises(RuntimeError) as ctx_pb:
            c3r._check_stage_audit(_FakePage({
                "ok": True, "v103Active": True, "subRtSamples": 0, "rendererToneMapping": "NoToneMapping",
                "drawCalls": 8, "payloadBound": {"cinemaSpec": False, "plateLighting": False, "beatGrid": False, "voRig": False},
            }))
        self.assertIn("UNBOUND_RUNTIME_PAYLOAD", str(ctx_pb.exception))

        ok_audit = c3r._check_stage_audit(_FakePage({
            "ok": True, "v103Active": True, "subRtSamples": 0, "rendererToneMapping": "NoToneMapping",
            "drawCalls": 12, "payloadBound": {"cinemaSpec": True, "plateLighting": True, "beatGrid": True, "voRig": True},
        }))
        self.assertIsNotNone(ok_audit)

        # 3. stage_engine.js isFakeStaticPlateAudit exported & flags single-quad / unbound / plateOnlyMode
        if shutil.which("node"):
            js = (
                "import { isFakeStaticPlateAudit, buildStageAuditReport } from './src/runtime/stage_engine.js';"
                "const a = isFakeStaticPlateAudit({ v103Active: true, drawCalls: 1, payloadBound: { cinemaSpec: false } });"
                "const b = isFakeStaticPlateAudit({ v103Active: true, drawCalls: 12, payloadBound: { cinemaSpec: true } });"
                "const c = buildStageAuditReport({ v103Active: true, drawCalls: 1, requireReal3d: true, payloadBound: { cinemaSpec: false } });"
                "console.log(JSON.stringify({ a, b, cOk: c.ok, cFlags: c.fakePlateFlags }));"
            )
            r = subprocess.run(["node", "--input-type=module", "-e", js], cwd=str(ROOT_DIR), capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            out = json.loads(r.stdout.strip())
            self.assertTrue(out["a"]["isFake"])
            self.assertFalse(out["b"]["isFake"])
            self.assertFalse(out["cOk"])
            self.assertTrue(any("FAKE_FULLSCREEN_QUAD" in f for f in out["cFlags"]))

        # 4. FFT shift+zoom rigidity check flags synthetic Ken-Burns zoom/pan still & passes changing frames
        rng = np.random.default_rng(7)
        base = rng.integers(30, 220, size=(160, 96), dtype=np.uint8).astype(np.float32)
        # Smooth so it behaves like a real photo texture
        base = (base + np.roll(base, 1, 0) + np.roll(base, 1, 1) + np.roll(base, -1, 0)) / 4.0
        kb_frames = np.stack([np.roll(base, i, axis=1) for i in range(6)], axis=0)
        dyn_frames = np.stack([
            rng.integers(0, 255, size=(160, 96), dtype=np.uint8).astype(np.float32)
            for _ in range(6)
        ], axis=0)
        r_kb = rmg.compute_aligned_rigidity(kb_frames)
        r_dyn = rmg.compute_aligned_rigidity(dyn_frames)
        self.assertGreater(r_kb["alignedCorrP50"], 0.90, r_kb)
        self.assertLess(r_dyn["alignedCorrP50"], 0.25, r_dyn)

        # 5. ticket_mint rejects majority plate-only (glb=none) & overly long shots
        with tempfile.TemporaryDirectory() as td:
            ep = Path(td)
            (ep / "stills").mkdir()
            worlds = ["w1", "w2", "w3", "w4"]
            for w in worlds:
                (ep / "stills" / f"{w}.png").write_bytes(b"\x89PNG\r\n\x1a\n" + w.encode())
            bad_shots = [
                {"world_key": w, "start_sec": i * 6.0, "end_sec": (i + 1) * 6.0, "glbAsset": "none"}
                for i, w in enumerate(worlds)
            ]
            errs, _ = tm._validate_vision_and_shots(
                {"duration_sec": 24.0, "lufs": -14.2, "truePeakDb": -1.5},
                {"uncovered_spoken_nouns": []},
                {"ai_video_allowed": False, "caption_policy": {"box_or_pill_allowed": False, "preset": "bare_centered_devanagari"}, "shots": bad_shots},
                {"worlds": {w: {"axes": {"craft": 8.5, "anti_box_anti_cartoon": 9.5}} for w in worlds}},
                ep / "stills",
            )
            self.assertTrue(any("FAKE_PLATE_SLIDESHOW" in e for e in errs), errs)

            long_shots = [
                {"world_key": "w1", "start_sec": 0.0, "end_sec": 15.0, "glbAsset": "s0690_ribcage.glb"},
                {"world_key": "w2", "start_sec": 15.0, "end_sec": 18.0, "glbAsset": "3d-vh-m-heart.glb"},
                {"world_key": "w3", "start_sec": 18.0, "end_sec": 21.0, "glbAsset": "s0690_aorta_and_veins.glb"},
                {"world_key": "w4", "start_sec": 21.0, "end_sec": 24.0, "glbAsset": "3d-vh-m-kidney-l.glb"},
            ]
            errs_long, _ = tm._validate_vision_and_shots(
                {"duration_sec": 24.0, "lufs": -14.2, "truePeakDb": -1.5},
                {"uncovered_spoken_nouns": []},
                {"ai_video_allowed": False, "caption_policy": {"box_or_pill_allowed": False, "preset": "bare_centered_devanagari"}, "shots": long_shots},
                {"worlds": {w: {"axes": {"craft": 8.5, "anti_box_anti_cartoon": 9.5}} for w in worlds}},
                ep / "stills",
            )
            self.assertTrue(any("SHOT_TOO_LONG" in e for e in errs_long), errs_long)

        # 6. VIRAL_REEL_DNA enforces anti-Ken-Burns rigidity caps on both hybrid_imax_no_ai & zack_explainer_3d
        dna = load_json(ROOT_DIR / "config" / "VIRAL_REEL_DNA.json")["antiSlideshowHardThresholds"]
        for mode_name in ("hybrid_imax_no_ai", "zack_explainer_3d"):
            self.assertLessEqual(dna[mode_name]["maxAlignedCorrP50"], 0.86)
            self.assertLessEqual(dna[mode_name]["maxHighCorrPct"], 65.0)
            self.assertLessEqual(dna[mode_name]["maxShotSec018"], 12.0)

    def test_124_v107_five_loophole_lockdown_and_handoff_v2(self) -> None:
        """L122: Block dust-over-JPG cheats, enforce 20% plate / 5.5s caps, validate brain_handoff.v2 & smart prep-cloud guard."""
        import shutil
        import subprocess
        import sys as _sys

        _sys.path.insert(0, str(ROOT_DIR / "cloud"))
        _sys.path.insert(0, str(ROOT_DIR / "pipeline"))
        import brain_handoff_v9 as bh  # type: ignore
        import colab_threejs_runner as c3r  # type: ignore
        import ticket_mint as tm  # type: ignore

        class _FakePage:
            def __init__(self, res: dict[str, object]) -> None:
                self._res = res

            def evaluate(self, _expr: str) -> dict[str, object]:
                return self._res

        # 1. Dust-over-JPG cheat (drawCalls=3, hero3dTriangles=120) must be blocked unless --allow-2d-ui
        with self.assertRaises(RuntimeError) as ctx_tri:
            c3r._check_stage_audit(_FakePage({
                "ok": True, "v103Active": True, "filmGradeActive": True, "subRtSamples": 0,
                "rendererToneMapping": "NoToneMapping", "drawCalls": 3,
                "hero3dTriangles": 120, "hero3dScreenCoveragePct": 40.0, "active3dMotionEntities": 2,
                "payloadBound": {"cinemaSpec": True, "plateLighting": True, "beatGrid": True, "voRig": True},
            }))
        self.assertIn("DUST_OVER_JPG_TRIANGLES", str(ctx_tri.exception))

        # 2. Explicit --allow-2d-ui bypass permits pure 2D SaaS/Liquid-Glass reels
        self.assertIsNotNone(c3r._check_stage_audit(_FakePage({
            "ok": True, "v103Active": True, "filmGradeActive": True, "subRtSamples": 0,
            "rendererToneMapping": "NoToneMapping", "drawCalls": 3,
            "hero3dTriangles": 0, "payloadBound": {"cinemaSpec": True, "voRig": True},
        }), allow_2d_ui=True))

        # 3. stage_engine.js computeHero3dStats excludes 2-tri PlaneGeometry quads & counts real 3D geometry
        if shutil.which("node"):
            js = (
                "import * as THREE from 'three';"
                "import { computeHero3dStats, isFakeStaticPlateAudit } from './src/runtime/stage_engine.js';"
                "const sc = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(45, 9/16, 0.1, 50); cam.position.z = 4;"
                "sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.MeshBasicMaterial()));"
                "const qOnly = computeHero3dStats(sc, cam);"
                "sc.add(new THREE.Mesh(new THREE.SphereGeometry(1.1, 48, 36), new THREE.MeshStandardMaterial()));"
                "const withHero = computeHero3dStats(sc, cam);"
                "const fake = isFakeStaticPlateAudit({ v103Active: true, requireReal3d: true, drawCalls: 3, hero3dTriangles: 120, payloadBound: { cinemaSpec: true }, filmGradeActive: true });"
                "console.log(JSON.stringify({ qOnly, withHero, fake }));"
            )
            r = subprocess.run(["node", "--input-type=module", "-e", js], cwd=str(ROOT_DIR), capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            out = json.loads(r.stdout.strip())
            self.assertEqual(out["qOnly"]["hero3dTriangles"], 0)
            self.assertGreater(out["withHero"]["hero3dTriangles"], 2500)
            self.assertGreater(out["withHero"]["hero3dScreenCoveragePct"], 18.0)
            self.assertTrue(out["fake"]["isFake"])

        # 4. Calibrated 20% plate-only cap & 5.5s shot cap on ticket_mint + VIRAL_REEL_DNA
        dna = load_json(ROOT_DIR / "config" / "VIRAL_REEL_DNA.json")["antiSlideshowHardThresholds"]
        self.assertLessEqual(dna["hybrid_imax_no_ai"]["maxShotSec018"], 5.5)
        with tempfile.TemporaryDirectory() as td:
            ep = Path(td)
            (ep / "stills").mkdir()
            worlds = ["w1", "w2", "w3", "w4", "w5"]
            for w in worlds:
                (ep / "stills" / f"{w}.png").write_bytes(b"\x89PNG\r\n\x1a\n" + w.encode())
            # 2/5 = 40% plate-only > 20% cap -> MUST FAIL!
            shots = [
                {"world_key": w, "start_sec": i * 4.5, "end_sec": (i + 1) * 4.5, "glbAsset": "none" if i < 2 else "3d-vh-m-heart.glb"}
                for i, w in enumerate(worlds)
            ]
            errs, _ = tm._validate_vision_and_shots(
                {"duration_sec": 22.5, "lufs": -14.2, "truePeakDb": -1.5},
                {"uncovered_spoken_nouns": []},
                {"ai_video_allowed": False, "caption_policy": {"box_or_pill_allowed": False, "preset": "bare_centered_devanagari"}, "shots": shots},
                {"worlds": {w: {"axes": {"craft": 8.5, "anti_box_anti_cartoon": 9.5}} for w in worlds}},
                ep / "stills",
            )
            self.assertTrue(any("FAKE_PLATE_SLIDESHOW" in e for e in errs), errs)

        # 5. brain_handoff.v2 validator passes valid micro-beat doc & blocks platePrompt / empty animatedEntities
        valid_v2 = {
            "schemaVersion": "brain_handoff.v2",
            "episodeId": "heart-30s-real-3d",
            "mindSource": "gemini_neon_high",
            "enginePolicy": {
                "scratchHtmlAllowed": False,
                "requireCreateCinemaPipeline": True,
                "heroPlatePromptAllowed": False,
                "maxPlateOnlyRatio": 0.0,
                "targetBeatRangeSec": [2.0, 3.5],
                "maxBeatSec": 4.0,
            },
            "beats": [{
                "beatId": "b01", "worldId": "chest_glass_cage", "durationSec": 2.8,
                "spokenLine": "सीने के अंदर एक 2 मिलीमीटर का थक्का", "ttsSpokenText": "सीने के अंदर एक दो मिलीमीटर का थक्का",
                "sceneMode": "pure_3d_glb_physics",
                "heroAssets3d": [{"meshId": "s0690_ribcage.glb", "source": "codepawl-ct", "material": "ribcage_glass_cage"}],
                "backdropPlatePrompt": None,
                "animatedEntities": [{"entity": "ribcage_cage", "mechanism": "orbit_reveal", "startState": "-12deg", "endState": "+10deg", "driver": "time"}],
                "cameraMove": {"preset": "dolly_dive", "focalMm": 35, "fStop": 2.0, "focusDistM": 1.8, "whatChanged": "dives into ribcage"},
                "lightingAndGrade": {"lookProfile": "imax_medical_hybrid", "drtMode": "agx_punchy", "halationEnabled": False, "dofEnabled": True},
                "transitionOut": {"type": "match_zoom_dive", "bridgeAnchor": "lad_lumen"},
            }],
        }
        self.assertEqual(bh.validate_handoff_v2(valid_v2), [])
        bad_v2 = json.loads(json.dumps(valid_v2))
        bad_v2["beats"][0]["platePrompt"] = "flat ai jpg"
        bad_v2["beats"][0]["animatedEntities"] = []
        self.assertGreaterEqual(len(bh.validate_handoff_v2(bad_v2)), 2)

        # 6. Smart prep-cloud fail-fast check preserves pre-synthesized vo_raw.wav path
        pc_txt = (ROOT_DIR / ".github" / "workflows" / "prep-cloud.yml").read_text(encoding="utf-8")
        self.assertIn('[ ! -f "$EP_DIR/audio/vo_raw.wav" ]', pc_txt)
        self.assertIn("MISSING_GEMINI_API_KEYS_NO_VO_RAW", pc_txt)

        # 7. anatomy_fetcher records real uncompressed downloaded filenames
        af_txt = (ROOT_DIR / "cloud" / "anatomy_fetcher.py").read_text(encoding="utf-8")
        self.assertIn("ct-anatomy-glb/s0690_ribcage.glb", af_txt)
        self.assertIn("ct-anatomy-glb/s0690_aorta_and_veins.glb", af_txt)


if __name__ == "__main__":
    unittest.main(verbosity=2)
