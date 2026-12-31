#!/usr/bin/env python3
"""Single Unforgettable CLI Entrypoint for the Unified `doc-engine-v9` YouTube Factory.

Commands:
  python3 factory.py status                     # Live health, vendor core, catalog, lessons, tokens
  python3 factory.py index                      # Rebuild full multi-engine style catalog index
  python3 factory.py lessons                    # Check all 15+ persistent anti-amnesia guards
  python3 factory.py plan --script <txt> --slug <slug> [--channel main] [--lang hinglish] [--platforms youtube_shorts]
  python3 factory.py visual-plan --script <txt> --slug <slug> [--channel main] [--platforms youtube_shorts|youtube_long]
  python3 factory.py visual-fix <path/to/visual_script.v1.json> [--no-compile]
  python3 factory.py scene-edit <path/to/visual_script.v2.json> --scene s002 --set durationSec=2.4 --set visualMode=2.5D --note "..."
  python3 factory.py visual-compile <path/to/visual_script.v2.json>
  python3 factory.py decide "<beat narration>" [--channel main] [--act ACT3_LOOP]
  python3 factory.py audit [--episode <json>] [--mp4 <mp4>] [--require-stills-receipt]
  python3 factory.py approve-stills --episode <json> --note "9/9 stills inspected clean"
  python3 factory.py package --title <t> --tags <a,b,c> [--seed 42]
  python3 factory.py data --list | --provider <name> --query <q> [--out <json>] [--svg-out <svg>] [--emit-claim <id>]
  python3 factory.py codepawl --list | --search <dataset> <query> | --fetch <dataset> <repo_path>
  python3 factory.py glb-check <path/to/model.glb> [--require-normals] [--require-uvs]
  python3 factory.py fidelity probe | ground-share <img> | compare-look --style <ref> <inputs...> | fidelity --ref <mp4> --cand <mp4> | safe-probe <media> | validate-url <url>
  python3 factory.py prisma probe | build | preflight-glb <glb> | validate <recipe> | scaffold --episode <json> --beat <id> | still-to-clip ... | render ... | animate ... | stitch ...
  python3 factory.py enrich --episode <json> [--max-beats 8] [--dry-run] [--force]
  python3 factory.py hf-scaffold --episode <json> --beat b003 [--block <id>] [--vars-json <json>]
  python3 factory.py loop-qa <mp4> [--require-loop] [--json]
  python3 factory.py glass-plan --slug <slug> --topic "<topic>" [--skin abyss_teal_prism] [--mode 9x16|16x9] [--audio-mode vo|silent] [--out <json>]
  python3 factory.py research --probe | "<topic>" [--days 30] [--depth quick|default|deep] [--sources youtube,hackernews,polymarket,github] [--emit json|md|brief] [--out <path>]
  python3 factory.py skillry probe | list | schema <slug> | build <slug> --out <dir> [--aspect 16:9|9:16] [--style <id>] [--data <json>]
  python3 factory.py yt-agent --probe | --tool <hookscore|title|deadair|retention|chapters|swipe> [-- <args>]
  python3 factory.py ffmpeg-skill --probe | --list-tools | --prepare-template <name> --out <dir> | --tool <name> [-- <args>]
  python3 factory.py earshot --probe | --mix-cues <cues.json> --out <wav> | --mux-video <mp4> --audio <wav> --out <mp4> | --qa <wav>
  python3 factory.py flow-ingest ingest <src_dir> --episode <json> [--despill]
  python3 factory.py depth-prep <image> --out-dir <dir>
  python3 factory.py ref-audit --ref <ref.mp4> [--our <our.mp4>] [--start 6 --dur 30] [--out <dir>] [--json]
  python3 factory.py bug-hunt [--strict] [--json] [--skip-ruff] [--skip-oxlint]
  python3 factory.py learn --history | --title "..." --root-cause "..." --fix "..." --pattern "..." --glob "src/scenes/**/*.tsx"
  python3 factory.py brainstorm --topic "<topic>" --slug <slug> [--video-type <type>] [--mode 9x16|16x9|1x1] [--offline-blueprint]
  python3 factory.py vision-board build --topic "<topic>" --slug <slug> [--archetype mayank_25d_cutout_ae|hybrid_25d_plus_3d_inside_body|pure_3d_continuous_pov] [--script <txt>] | validate <board.json>
  python3 factory.py reel-gate <mp4> [--mode default|continuous_3d|dark_noir_macro|zack_explainer_3d|hybrid_imax_no_ai] [--json]
  python3 factory.py vlm-critique critique <still.png...> [--golden-ref <ref.png>] [--goal "..."] | taste-log --history | --verdict like|reject --note "..."
  python3 factory.py vo-rig <vo.wav> --out <vo_rig_track.json> [--fps 30]
  python3 factory.py beats --probe | <audio_or_video> [--out beats.json]
  python3 factory.py align --probe | <audio> [--transcript txt] [--lang hin] [--out words.json]
  python3 factory.py char-acting --list | --plan 2d_cpu|talkinghead|musetalk|latentsync [--audio vo.wav]
  python3 factory.py things stats | search <query> [--category <cat>] [--limit 20]
  python3 factory.py draft --episode-dir <dir> [--niche main] [--live-api] [--script <txt>]
  python3 factory.py ui-sfx --probe | <cues.json> <out.wav>
  python3 factory.py mocap list | info <clip> | path <clip> | convert <in.bvh> <out.json>
  python3 factory.py motion-recreate probe | measure | observe | register [args]
  python3 factory.py open-edits list | study [args] | scaffold [args]
  python3 factory.py snapcn probe | anti-patterns | analyze-music [args]
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PIPE = ROOT / "pipeline"
sys.path.insert(0, str(PIPE))


def _py(script: str, args: list[str]) -> int:
    return subprocess.run([sys.executable, str(PIPE / script), *args], cwd=str(ROOT)).returncode


def main(argv: list[str] | None = None) -> int:
    raw_argv = list(sys.argv[1:] if argv is None else argv)
    passthrough = {
        "yt-agent": ("yt_agent_bridge.py", ["--probe"]),
        "ffmpeg-skill": ("ffmpeg_skill_bridge.py", ["--probe"]),
        "earshot": ("earshot_bridge.py", ["--probe"]),
        "flow-ingest": ("flow_manifest.py", ["--help"]),
        "depth-prep": ("cutout_depth_prep.py", ["--help"]),
        "ref-audit": ("ref_audit_v9.py", ["--help"]),
        "bug-hunt": ("bug_hunter_v9.py", []),
        "learn": ("learn_v9.py", ["--history"]),
        "brainstorm": ("creative_brain_v2.py", ["--help"]),
        "vision-board": ("vision_board_v9.py", ["--help"]),
        "reel-gate": ("reel_motion_gate_v9.py", ["--help"]),
        "vlm-critique": ("vlm_art_critic.py", ["taste-log", "--history"]),
        "vo-rig": ("vo_rig_builder.py", ["--help"]),
        "beats": ("beat_this_bridge.py", ["--probe"]),
        "align": ("hindi_align_bridge.py", ["--probe"]),
        "things": ("cc0_things_catalog.py", ["stats"]),
        "draft": ("v9_draft.py", ["--help"]),
    }
    if raw_argv and raw_argv[0] == "char-acting":
        return subprocess.run(
            [sys.executable, str(ROOT / "cloud" / "colab_character_acting.py"), *(raw_argv[1:] or ["--list"])],
            cwd=str(ROOT),
        ).returncode
    if raw_argv and raw_argv[0] in passthrough:
        script, default_args = passthrough[raw_argv[0]]
        return _py(script, raw_argv[1:] or default_args)
    vendor_passthrough = {"ui-sfx", "mocap", "motion-recreate", "open-edits", "snapcn"}
    if raw_argv and raw_argv[0] in vendor_passthrough:
        return _py("vendor_tools_bridge.py", raw_argv)

    ap = argparse.ArgumentParser(prog="factory.py", description="Unified doc-engine-v9 YouTube Factory CLI")
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("status")
    sub.add_parser("index")
    sub.add_parser("lessons")

    p_plan = sub.add_parser("plan")
    p_plan.add_argument("--script", type=Path, required=True)
    p_plan.add_argument("--slug", required=True)
    p_plan.add_argument("--channel", default="main")
    p_plan.add_argument("--lang", default="hinglish")
    p_plan.add_argument("--platforms", default="youtube_shorts")
    p_plan.add_argument("--target-sec", type=float, default=None)
    p_plan.add_argument("--fetch-data", action="store_true", help="Auto-enrich beats via verified zero-key public APIs (cached, offline-safe)")

    p_vp = sub.add_parser("visual-plan")
    p_vp.add_argument("--script", type=Path, required=True)
    p_vp.add_argument("--slug", required=True)
    p_vp.add_argument("--channel", default="main")
    p_vp.add_argument("--lang", default="hinglish")
    p_vp.add_argument("--platforms", default="youtube_shorts")
    p_vp.add_argument("--target-sec", type=float, default=None)

    p_vf = sub.add_parser("visual-fix")
    p_vf.add_argument("visual_script", type=Path)
    p_vf.add_argument("--no-compile", action="store_true")

    p_se = sub.add_parser("scene-edit")
    p_se.add_argument("visual_script", type=Path)
    p_se.add_argument("--scene", required=True)
    p_se.add_argument("--set", action="append", default=[])
    p_se.add_argument("--note", default="User override")

    p_vc = sub.add_parser("visual-compile")
    p_vc.add_argument("visual_script", type=Path)

    p_dec = sub.add_parser("decide")
    p_dec.add_argument("text")
    p_dec.add_argument("--channel", default="main")
    p_dec.add_argument("--act", default="ACT3_LOOP")

    p_aud = sub.add_parser("audit")
    p_aud.add_argument("--episode", type=Path, default=None)
    p_aud.add_argument("--mp4", type=Path, default=None)
    p_aud.add_argument("--require-stills-receipt", action="store_true")
    p_aud.add_argument("--allow-preview-fallback", action="store_true")
    p_aud.add_argument("--json", action="store_true")

    p_app = sub.add_parser("approve-stills")
    p_app.add_argument("--episode", type=Path, required=True)
    p_app.add_argument("--note", default="Visually inspected preview stills")

    p_pkg = sub.add_parser("package")
    p_pkg.add_argument("--title", required=True)
    p_pkg.add_argument("--tags", default="")
    p_pkg.add_argument("--seed", type=int, default=42)

    p_data = sub.add_parser("data", help="Fetch live verified data, CC0 3D search, or SVG icons/logos")
    p_data.add_argument("--list", action="store_true")
    p_data.add_argument("--provider", default=None)
    p_data.add_argument("--query", default="")
    p_data.add_argument("--limit", type=int, default=5)
    p_data.add_argument("--commercial-only", action="store_true")
    p_data.add_argument("--out", type=Path, default=None)
    p_data.add_argument("--svg-out", type=Path, default=None)
    p_data.add_argument("--emit-claim", default=None)

    p_enr = sub.add_parser("enrich", help="Auto-route & fetch cached live public API data/SVGs/claims for an episode")
    p_enr.add_argument("--episode", type=Path, required=True)
    p_enr.add_argument("--max-beats", type=int, default=8)
    p_enr.add_argument("--include-non-commercial", action="store_true")
    p_enr.add_argument("--dry-run", action="store_true")
    p_enr.add_argument("--force", action="store_true")

    p_hf = sub.add_parser("hf-scaffold", help="Scaffold a ready HyperFrames or MIT Skillry Motion block into an episode beat using shared theme tokens")
    p_hf.add_argument("--episode", type=Path, required=True)
    p_hf.add_argument("--beat", required=True)
    p_hf.add_argument("--block", default=None, help="Override recommendedHyperFramesBlock")
    p_hf.add_argument("--vars-json", default=None, help="Optional JSON string or path for data-composition-variables / Skillry data")
    p_hf.add_argument("--data-json", default=None, help="Optional Skillry content JSON file or string")
    p_hf.add_argument("--images-json", default=None, help="Optional Skillry slot image map JSON file")
    p_hf.add_argument("--media", default=None, help="Optional presenter MP4 for presenter Skillry shots")
    p_hf.add_argument("--style", default=None, help="Optional Skillry theme ID (default pitch-neon-lime)")
    p_hf.add_argument("--resolution", default=None, choices=["720p", "1080p", "4k"])
    p_hf.add_argument("--authored", action="store_true")

    p_cp = sub.add_parser("codepawl", help="Browse/search/fetch legal huggingface.co/codepawl GLBs + attribution sidecar")
    p_cp.add_argument("--list", action="store_true")
    p_cp.add_argument("--search", nargs=2, metavar=("DATASET", "QUERY"), default=None)
    p_cp.add_argument("--fetch", nargs=2, metavar=("DATASET", "REPO_PATH"), default=None)
    p_cp.add_argument("--out", type=Path, default=None)
    p_cp.add_argument("--limit", type=int, default=12)
    p_cp.add_argument("--include-trademark-caution", action="store_true")
    p_cp.add_argument("--force", action="store_true")

    p_glb = sub.add_parser("glb-check", help="Deep glTF 2.0 validation incl. EXT_meshopt/Draco/KTX2 checks")
    p_glb.add_argument("glb", type=Path)
    p_glb.add_argument("--min-triangles", type=int, default=1)
    p_glb.add_argument("--require-normals", action="store_true")
    p_glb.add_argument("--require-uvs", action="store_true")

    p_fid = sub.add_parser("fidelity", help="Run zero-Blender MIT visual fidelity / flat-share / safe-media tools")
    p_fid.add_argument("args", nargs=argparse.REMAINDER)

    p_pr = sub.add_parser("prisma", help="Apache-2.0 Prisma Render Studio CPU/Photoreal hero insert runner")
    p_pr.add_argument("args", nargs=argparse.REMAINDER)

    p_fr = sub.add_parser("first-reader", help="Apache-2.0 zero-lookahead script retention & trust-ledger reader (skim|signals|feed|recall|ask|room)")
    p_fr.add_argument("tool", choices=["skim", "signals", "feed", "recall", "ask", "room"])
    p_fr.add_argument("args", nargs=argparse.REMAINDER)

    p_nt = sub.add_parser("notary", help="Apache-2.0 numeric report receipt checker (check|run)")
    p_nt.add_argument("args", nargs=argparse.REMAINDER)

    p_edl = sub.add_parser("nle-edl", help="Export episode.v9.json to CMX3600 EDL (+ optional rational FCPXML 1.9)")
    p_edl.add_argument("--episode", required=True, type=Path)
    p_edl.add_argument("--out", required=True, type=Path)
    p_edl.add_argument("--fps", type=float, default=None)
    p_edl.add_argument("--reel", default="AX")
    p_edl.add_argument("--fcpxml", type=Path, default=None)

    p_el = sub.add_parser("ecc-lint", help="MIT anti-laziness rationalization & disk-space report linter")
    p_el.add_argument("file", nargs="?", type=Path)
    p_el.add_argument("--min-gb", type=int, default=0)
    p_el.add_argument("--json", action="store_true")

    p_ds = sub.add_parser("design-style", help="Apache-2.0 21 named 2D design styles (list|show|check|fonts)")
    p_ds.add_argument("action", choices=["list", "show", "check", "fonts"])
    p_ds.add_argument("target", nargs="?")
    p_ds.add_argument("out_dir", nargs="?")
    p_ds.add_argument("--require-credit", action="store_true")

    p_rea = sub.add_parser("rea", help="Hybrid Apache-2.0 rea-video forensics (Tier 1 Termux+Cloud: probe|audio|prosody|sound-source|cv-check)")
    p_rea.add_argument("action", choices=["probe", "audio", "prosody", "sound-source", "cv-check"])
    p_rea.add_argument("input", nargs="?", type=Path)
    p_rea.add_argument("--cuts", default="", help="Comma-separated cut timestamps in seconds")
    p_rea.add_argument("--lines", type=Path, default=None, help="JSON list of {start,end,text} lines for prosody")

    p_glsl = sub.add_parser("glsl", help="MIT shader-art-coding GLSL library (search|bundle|check|index)")
    p_glsl.add_argument("args", nargs=argparse.REMAINDER)

    p_loop = sub.add_parser("loop-qa", help="Clean-room frame-0 spread, 0.5s motion & optional loop-seam ratio QA")
    p_loop.add_argument("mp4", type=Path)
    p_loop.add_argument("--require-loop", action="store_true")
    p_loop.add_argument("--json", action="store_true")

    p_gp = sub.add_parser("glass-plan", help="Generate a 20s Liquid & Frosted Glass Reel episode.v9.json (L069)")
    p_gp.add_argument("--slug", required=True)
    p_gp.add_argument("--topic", required=True)
    p_gp.add_argument("--skin", default="abyss_teal_prism")
    p_gp.add_argument("--mode", choices=["9x16", "16x9"], default="9x16")
    p_gp.add_argument("--audio-mode", choices=["vo", "silent"], default="vo", help="Default 'vo' (locked Enceladus narrator); use 'silent' strictly for visual testing")
    p_gp.add_argument("--out", type=Path, default=None)

    p_rs = sub.add_parser("research", help="Live 30-day trend & community research via safe last30days bridge (yt-dlp + HN + Polymarket + GitHub; 0 pinned tokens)")
    p_rs.add_argument("topic", nargs="?", default=None)
    p_rs.add_argument("--probe", action="store_true")
    p_rs.add_argument("--days", type=int, default=30)
    p_rs.add_argument("--depth", choices=["quick", "default", "deep"], default="quick")
    p_rs.add_argument("--sources", default="youtube,hackernews,polymarket,github")
    p_rs.add_argument("--emit", choices=["json", "md", "brief", "compact"], default="json")
    p_rs.add_argument("--out", type=Path, default=None)
    p_rs.add_argument("--timeout", type=int, default=180)

    p_sk = sub.add_parser("skillry", help="20 deduplicated MIT Skillry Motion HyperFrames/GSAP shots (16 themes, 9:16/16:9, offline)")
    p_sk.add_argument("args", nargs=argparse.REMAINDER)

    p_yta = sub.add_parser("yt-agent", help="6 pure-Python YouTube channel tools (hookscore|title|deadair|retention|chapters|swipe)")
    p_yta.add_argument("args", nargs=argparse.REMAINDER)

    p_ffs = sub.add_parser("ffmpeg-skill", help="21 non-overlapping FFmpeg skill tools with Android TMPDIR & phone heavy-op guard")
    p_ffs.add_argument("args", nargs=argparse.REMAINDER)

    p_es = sub.add_parser("earshot", help="Earshot + real-sound + asetpts audio bridge (probe|mix-cues|mux-video|qa|sfx)")
    p_es.add_argument("args", nargs=argparse.REMAINDER)

    p_fi = sub.add_parser("flow-ingest", help="Ingest Flow/Nano Banana assets + cutout gate into episode workspace")
    p_fi.add_argument("args", nargs=argparse.REMAINDER)

    p_dp = sub.add_parser("depth-prep", help="2.5D DA2S depth map, disocclusion mask & 3 static DOF mips")
    p_dp.add_argument("args", nargs=argparse.REMAINDER)

    p_usfx = sub.add_parser("ui-sfx", help="Zero-dep procedural Node.js UI/score WAV synthesizer (openmotion_growth_score)")
    p_usfx.add_argument("args", nargs=argparse.REMAINDER)

    p_mc = sub.add_parser("mocap", help="12 CMU 2D character mocap JSON clips + BVH converter")
    p_mc.add_argument("args", nargs=argparse.REMAINDER)

    p_mr = sub.add_parser("motion-recreate", help="OpenMotion optical-flow/homography motion measurement (Cloud x64 cv2)")
    p_mr.add_argument("args", nargs=argparse.REMAINDER)

    p_oe = sub.add_parser("open-edits", help="MIT open-edits reverse-engineer study/scaffold & PIL templates")
    p_oe.add_argument("args", nargs=argparse.REMAINDER)

    p_sn = sub.add_parser("snapcn", help="MIT snapcn motion-check, anti-patterns & music analyzer")
    p_sn.add_argument("args", nargs=argparse.REMAINDER)

    p_tk = sub.add_parser("ticket", help="Mint or verify v10 HMAC plan/render_ticket.json (exit 42 on drift/tamper)")
    p_tk.add_argument("action", choices=["mint", "verify"])
    p_tk.add_argument("--episode-dir", type=Path, required=True)
    p_tk.add_argument("--ticket", type=Path, default=None)

    p_ho = sub.add_parser("handoff", help="Single-spine Mind↔Harness controller (v10.2 brain_handoff.v1.json)")
    p_ho.add_argument("args", nargs=argparse.REMAINDER)

    p_cqa = sub.add_parser("cinema-qa", help="Profile-gated 6-signal Film-Realism QA (NumPy+PIL, zero cv2, v10.3)")
    p_cqa.add_argument("args", nargs=argparse.REMAINDER)

    p_sa = sub.add_parser("script-audit", help="Stage #01 10-axis Script, Hook, Chekhov & TTS Hygiene Auditor")
    p_sa.add_argument("args", nargs=argparse.REMAINDER)

    ns = ap.parse_args(argv)
    if ns.cmd == "status":
        rc1 = _py("doctor_v9.py", ["--compact"])
        rc2 = _py("lessons_ledger.py", [])
        cat_p = ROOT / "config" / "style_catalog_index.json"
        if cat_p.is_file():
            cat = json.loads(cat_p.read_text(encoding="utf-8"))
            print(f"STYLE CATALOG: {cat.get('totalEntries')} entries -> {cat.get('countsByEngine')}")
        else:
            print("STYLE CATALOG: missing (run: python3 factory.py index)")
        print(f"VENDOR CORE: {len([p for p in (ROOT / 'vendor').iterdir() if p.is_dir()]) if (ROOT / 'vendor').is_dir() else 0} vendored toolkits")
        return 0 if (rc1 == 0 and rc2 == 0) else 1

    if ns.cmd == "index":
        return _py("style_catalog_v9.py", ["build"])

    if ns.cmd == "lessons":
        return _py("lessons_ledger.py", ["--strict"])

    if ns.cmd == "plan":
        # Unified single path (zero duplicate/clash!): Pass 1 Draft -> Pass 2 Auto-Fix -> Pass 2b Re-Verify -> Compile episode.v9.json
        args = ["--script", str(ns.script), "--slug", ns.slug, "--channel", ns.channel, "--lang", ns.lang, "--platforms", ns.platforms]
        if ns.target_sec is not None:
            args.extend(["--target-sec", str(ns.target_sec)])
        rc1 = _py("visual_script_v10.py", args)
        if rc1 != 0:
            return rc1
        vs_v1 = ROOT / "episodes" / ns.slug / "plan" / "visual_script.v1.json"
        rc2 = _py("visual_script_critic.py", ["fix", str(vs_v1)])
        if rc2 != 0:
            return rc2
        ep_json = ROOT / "episodes" / ns.slug / "episode.v9.json"
        if ep_json.is_file():
            if getattr(ns, "fetch_data", False):
                _py("auto_data_enricher.py", ["--episode", str(ep_json)])
            return _py("hybrid_director_v9.py", ["--episode", str(ep_json)])
        return 0

    if ns.cmd == "visual-plan":
        args = ["--script", str(ns.script), "--slug", ns.slug, "--channel", ns.channel, "--lang", ns.lang, "--platforms", ns.platforms]
        if ns.target_sec is not None:
            args.extend(["--target-sec", str(ns.target_sec)])
        return _py("visual_script_v10.py", args)

    if ns.cmd == "visual-fix":
        args = ["fix", str(ns.visual_script)]
        if ns.no_compile:
            args.append("--no-compile")
        return _py("visual_script_critic.py", args)

    if ns.cmd == "scene-edit":
        args = ["edit", str(ns.visual_script), "--scene", ns.scene, "--note", ns.note]
        for kv in ns.set:
            args.extend(["--set", kv])
        return _py("visual_script_critic.py", args)

    if ns.cmd == "visual-compile":
        return _py("visual_script_critic.py", ["compile", str(ns.visual_script)])

    if ns.cmd == "decide":
        return _py("style_decision_engine.py", [ns.text, "--channel", ns.channel, "--act", ns.act])

    if ns.cmd == "audit":
        args: list[str] = []
        if ns.episode:
            args.extend(["--episode", str(ns.episode)])
        if ns.mp4:
            args.extend(["--mp4", str(ns.mp4)])
        if ns.require_stills_receipt:
            args.append("--require-stills-receipt")
        if ns.allow_preview_fallback:
            args.append("--allow-preview-fallback")
        if ns.json:
            args.append("--json")
        return _py("factory_gate.py", args)

    if ns.cmd == "approve-stills":
        import hashlib

        rc_path = ns.episode.parent / "plan" / "stills_approved.json"
        rc_path.parent.mkdir(parents=True, exist_ok=True)
        ep_sha = hashlib.sha256(ns.episode.read_bytes()).hexdigest() if ns.episode.is_file() else ""
        payload = {
            "approved": True,
            "episode": str(ns.episode),
            "episodeSha256": ep_sha,
            "timestamp": dt.datetime.now(dt.timezone.utc).isoformat(),
            "note": ns.note,
        }
        tmp_rc = rc_path.with_suffix(".json.tmp")
        tmp_rc.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        tmp_rc.replace(rc_path)
        print(f"Wrote stills approval receipt: {rc_path}")
        return 0

    if ns.cmd == "package":
        rc1 = _py("youtube_seo_bridge.py", ["audit-seo", "--title", ns.title, "--tags", ns.tags])
        rc2 = _py("youtube_seo_bridge.py", ["blueprint", "--seed", str(ns.seed)])
        return 0 if (rc1 == 0 and rc2 == 0) else 2

    if ns.cmd == "data":
        d_args: list[str] = []
        if ns.list:
            d_args.append("--list")
        if ns.provider:
            d_args.extend(["--provider", ns.provider])
        if ns.query:
            d_args.extend(["--query", ns.query])
        d_args.extend(["--limit", str(ns.limit)])
        if ns.commercial_only:
            d_args.append("--commercial-only")
        if ns.out:
            d_args.extend(["--out", str(ns.out)])
        if ns.svg_out:
            d_args.extend(["--svg-out", str(ns.svg_out)])
        if ns.emit_claim:
            d_args.extend(["--emit-claim", ns.emit_claim])
        return _py("fact_data_fetcher.py", d_args)

    if ns.cmd == "enrich":
        e_args = ["--episode", str(ns.episode), "--max-beats", str(ns.max_beats)]
        if ns.include_non_commercial:
            e_args.append("--include-non-commercial")
        if ns.dry_run:
            e_args.append("--dry-run")
        if ns.force:
            e_args.append("--force")
        return _py("auto_data_enricher.py", e_args)

    if ns.cmd == "hf-scaffold":
        ep_p = ns.episode.resolve()
        ep = json.loads(ep_p.read_text(encoding="utf-8"))
        beat = next((b for b in ep.get("beats") or [] if b.get("id") == ns.beat), None)
        if beat is None:
            print(f"ERROR: Beat '{ns.beat}' not found in {ep_p}", file=sys.stderr)
            return 2
        vd = beat.setdefault("visualData", {})
        block_id = ns.block or vd.get("recommendedHyperFramesBlock")
        if not block_id:
            print(f"ERROR: Beat '{ns.beat}' has no recommendedHyperFramesBlock; pass --block <id>", file=sys.stderr)
            return 2
        ep_dir = ep_p.parent
        is_skillry = str(block_id).startswith("bs-")
        out_html = ep_dir / "engine_shots" / ns.beat / "index.html" if is_skillry else ep_dir / "engine_shots" / f"{ns.beat}.html"
        cmd = [
            "node", str(ROOT / "cloud" / "hyperframes_runner.mjs"),
            "--scaffold", str(block_id),
            "--out", str(out_html),
            "--duration", str(float(beat.get("durationSec") or 4.0) + 0.5),
        ]
        theme_p = ep_dir / "plan" / "hf_theme_vars.json"
        if theme_p.is_file():
            cmd.extend(["--theme-json", str(theme_p)])
        elif is_skillry:
            ep_mode = str(ep.get("mode") or "")
            cmd.extend(["--aspect", "9:16" if "9x16" in ep_mode or "short" in ep_mode else "16:9"])
        if ns.vars_json:
            cmd.extend(["--vars-json", str(ns.vars_json)])
        if ns.data_json:
            cmd.extend(["--data-json", str(ns.data_json)])
        if ns.images_json:
            cmd.extend(["--images-json", str(ns.images_json)])
        if ns.media:
            cmd.extend(["--media", str(ns.media)])
        if ns.style:
            cmd.extend(["--style", str(ns.style)])
        if ns.resolution:
            cmd.extend(["--resolution", str(ns.resolution)])
        if ns.authored:
            cmd.append("--authored")
        rc = subprocess.run(cmd, cwd=str(ROOT)).returncode
        if rc != 0:
            return rc
        if is_skillry and not (ns.data_json or ns.vars_json):
            print(
                f"WARN: Skillry shot '{block_id}' scaffolded without --data-json/--vars-json. "
                "Replace upstream demo copy before Cloud render (GATE-03C).",
                file=sys.stderr,
            )
        rel_html = str(out_html.relative_to(ROOT)) if ROOT in out_html.parents else str(out_html)
        vd["department"] = "hyperframes"
        vd["renderEngine"] = "hyperframes"
        vd["engineStyleId"] = str(block_id)
        vd["sourceFile"] = rel_html
        vd["brollPresentation"] = "full_stage"
        ep_p.write_text(json.dumps(ep, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        return _py("hybrid_director_v9.py", ["--episode", str(ep_p)])

    if ns.cmd == "codepawl":
        c_args: list[str] = []
        if ns.list or (not ns.search and not ns.fetch):
            c_args.append("--codepawl-list")
        if ns.search:
            c_args.extend(["--codepawl-search", ns.search[0], ns.search[1], "--limit", str(ns.limit)])
        if ns.fetch:
            c_args.extend(["--codepawl-fetch", ns.fetch[0], ns.fetch[1]])
        if ns.out:
            c_args.extend(["--codepawl-out", str(ns.out)])
        if ns.include_trademark_caution:
            c_args.append("--include-trademark-caution")
        if ns.force:
            c_args.append("--force")
        return _py("asset_harvester_v9.py", c_args)

    if ns.cmd == "glb-check":
        g_args = [str(ns.glb), "--min-triangles", str(ns.min_triangles)]
        if ns.require_normals:
            g_args.append("--require-normals")
        if ns.require_uvs:
            g_args.append("--require-uvs")
        return _py("validate_glb.py", g_args)

    if ns.cmd == "fidelity":
        return _py("visual_fidelity_bridge.py", list(ns.args or ["probe"]))

    if ns.cmd == "prisma":
        return subprocess.run([sys.executable, str(ROOT / "cloud" / "prisma_runner.py"), *list(ns.args or ["probe"])], cwd=str(ROOT)).returncode

    if ns.cmd == "first-reader":
        script = ROOT / "vendor" / "first_reader" / "scripts" / f"{ns.tool}.py"
        return subprocess.run([sys.executable, str(script), *list(ns.args or [])], cwd=str(ROOT)).returncode

    if ns.cmd == "notary":
        script = ROOT / "vendor" / "notary" / "scripts" / "notary.py"
        return subprocess.run([sys.executable, str(script), *list(ns.args or ["check"])], cwd=str(ROOT)).returncode

    if ns.cmd == "nle-edl":
        edl_args = ["export-edl", "--episode", str(ns.episode), "--out", str(ns.out), "--reel", str(ns.reel)]
        if ns.fps is not None:
            edl_args.extend(["--fps", str(ns.fps)])
        if ns.fcpxml is not None:
            edl_args.extend(["--fcpxml", str(ns.fcpxml)])
        return _py("auto_nle_v9.py", edl_args)

    if ns.cmd == "ecc-lint":
        script = ROOT / "vendor" / "ecc_quality_gate" / "check_rationalize.py"
        el_args: list[str] = []
        if ns.file is not None:
            el_args.append(str(ns.file))
        if ns.min_gb:
            el_args.extend(["--min-gb", str(ns.min_gb)])
        if ns.json:
            el_args.append("--json")
        return subprocess.run([sys.executable, str(script), *el_args], cwd=str(ROOT)).returncode

    if ns.cmd == "design-style":
        script = ROOT / "vendor" / "openmotion_design_styles" / "scripts" / "style.mjs"
        ds_args = [ns.action]
        if ns.target:
            ds_args.append(ns.target)
        if ns.out_dir:
            ds_args.append(ns.out_dir)
        if ns.require_credit:
            ds_args.append("--require-credit")
        return subprocess.run(["node", str(script), *ds_args], cwd=str(ROOT)).returncode

    if ns.cmd == "rea":
        rea_args = [ns.action]
        if ns.input is not None:
            rea_args.append(str(ns.input))
        if ns.cuts:
            rea_args.extend(["--cuts", ns.cuts])
        if ns.lines is not None:
            rea_args.extend(["--lines", str(ns.lines)])
        return _py("rea_video_bridge.py", rea_args)

    if ns.cmd == "glsl":
        script = ROOT / "vendor" / "shader_art_coding" / "scripts" / "glsl_tools.py"
        return subprocess.run([sys.executable, str(script), *list(ns.args or ["--help"])], cwd=str(ROOT)).returncode

    if ns.cmd == "loop-qa":
        l_args = [str(ns.mp4)]
        if ns.require_loop:
            l_args.append("--require-loop")
        if ns.json:
            l_args.append("--json")
        return _py("loop_seam_qa_v9.py", l_args)

    if ns.cmd == "glass-plan":
        gp_args = [
            "--slug", ns.slug,
            "--topic", ns.topic,
            "--skin", ns.skin,
            "--mode", ns.mode,
            "--audio-mode", ns.audio_mode,
        ]
        if ns.out is not None:
            gp_args.extend(["--out", str(ns.out)])
        return _py("glass_reel_planner.py", gp_args)

    if ns.cmd == "research":
        rs_args: list[str] = []
        if ns.probe:
            rs_args.append("--probe")
        else:
            if not ns.topic:
                ap.error("research requires a topic or --probe")
            rs_args.extend([
                "--days", str(ns.days),
                "--depth", ns.depth,
                "--sources", ns.sources,
                "--emit", ns.emit,
                "--timeout", str(ns.timeout),
            ])
            if ns.out is not None:
                rs_args.extend(["--out", str(ns.out)])
            rs_args.extend(["--", ns.topic])
        return _py("trend_research_bridge.py", rs_args)

    if ns.cmd == "skillry":
        return _py("skillry_motion_bridge.py", list(ns.args or ["probe"]))

    if ns.cmd == "yt-agent":
        return _py("yt_agent_bridge.py", list(ns.args or ["--probe"]))

    if ns.cmd == "ffmpeg-skill":
        return _py("ffmpeg_skill_bridge.py", list(ns.args or ["--probe"]))

    if ns.cmd == "earshot":
        return _py("earshot_bridge.py", list(ns.args or ["--probe"]))

    if ns.cmd == "flow-ingest":
        return _py("flow_manifest.py", list(ns.args or ["--help"]))

    if ns.cmd == "depth-prep":
        return _py("cutout_depth_prep.py", list(ns.args or ["--help"]))

    if ns.cmd in {"ui-sfx", "mocap", "motion-recreate", "open-edits", "snapcn"}:
        return _py("vendor_tools_bridge.py", [ns.cmd, *list(ns.args or [])])

    if ns.cmd == "ticket":
        if ns.action == "mint":
            return _py("ticket_mint.py", ["mint", "--episode-dir", str(ns.episode_dir)])
        tk_path = ns.ticket or (ns.episode_dir / "plan" / "render_ticket.json")
        return _py("ticket_mint.py", ["verify", "--ticket", str(tk_path), "--episode-dir", str(ns.episode_dir)])

    if ns.cmd == "handoff":
        return _py("brain_handoff_v9.py", list(ns.args or ["--help"]))

    if ns.cmd == "cinema-qa":
        return _py("cinema_realism_qa.py", list(ns.args or ["--help"]))

    if ns.cmd == "script-audit":
        return _py("script_audit_v9.py", list(ns.args or ["--help"]))

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
