#!/usr/bin/env bash
set -euo pipefail

# Stage lightweight Private Kaggle Dataset + Push T4 GPU Kernel (Zero main pollution, Zero heavy phone work)
# Usage: bash scripts/kaggle_push_v9.sh <slug> [MasterV9-16x9|ShortsV9-9x16] [render_mode:off|0|auto|1|mix|hybrid|full-blender] [vork_hero:0|1]

SLUG="${1:?Usage: kaggle_push_v9.sh <slug> [MasterV9-16x9|ShortsV9-9x16] [render_mode:off|0|auto|1|mix|hybrid|full-blender] [vork_hero:0|1]}"
COMP_ID="${2:-MasterV9-16x9}"
RENDER_ARG="${3:-${V9_RENDER_MODE:-hybrid}}"
case "$RENDER_ARG" in
  0|off) RENDER_MODE="off"; BLENDER_HERO="0" ;;
  1|mix) RENDER_MODE="mix"; BLENDER_HERO="1" ;;
  auto) RENDER_MODE="auto"; BLENDER_HERO="1" ;;
  hybrid) RENDER_MODE="hybrid"; BLENDER_HERO="1" ;;
  full-blender) RENDER_MODE="full-blender"; BLENDER_HERO="1" ;;
  *) echo "ERROR: Invalid render_mode '$RENDER_ARG' (use off|0|auto|1|mix|hybrid|full-blender)" >&2; exit 1 ;;
esac
VORK_HERO="${4:-${V9_VORK_HERO:-0}}"
SHARD_WORKERS="${V9_SHARD_WORKERS:-}"
SHARD_FRAMES="${V9_SHARD_FRAMES:-180}"
BLENDER_ONLY="${5:-${V9_BLENDER_ONLY:-0}}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

EP_DIR="episodes/$SLUG"
if [ ! -f "$EP_DIR/episode.v9.json" ]; then
  echo "ERROR: Missing $EP_DIR/episode.v9.json" >&2
  exit 1
fi

echo "==> Running Mandatory Pre-Kaggle Serial QA for $SLUG..."
python3 pipeline/validate_schema.py "$EP_DIR/episode.v9.json"
CLAIM_FLAGS=()
[ "${QA_STRICT_CLAIMS:-0}" = "1" ] && CLAIM_FLAGS+=(--strict)
python3 pipeline/claim_gate.py --ledger "$EP_DIR/claim_ledger.json" --episode "$EP_DIR/episode.v9.json" "${CLAIM_FLAGS[@]}"
python3 pipeline/ad_safety_gate.py --episode "$EP_DIR/episode.v9.json"
python3 pipeline/package_youtube_v9.py --episode "$EP_DIR/episode.v9.json" --ledger "$EP_DIR/claim_ledger.json"
if [ "$BLENDER_HERO" = "1" ]; then
  if [ "$COMP_ID" = "ShortsV9-9x16" ]; then B_W=1080; B_H=1920; else B_W=1920; B_H=1080; fi
  python3 pipeline/hybrid_director_v9.py --episode "$EP_DIR/episode.v9.json" --mode "$RENDER_MODE" --width "$B_W" --height "$B_H" --out "$EP_DIR/render_plan.json" --blender-out "$EP_DIR/blender_shots.json"
fi
python3 pipeline/qa_suite_v9.py --episode "$EP_DIR/episode.v9.json"

if ! command -v kaggle >/dev/null 2>&1; then
  echo "ERROR: 'kaggle' CLI not installed yet. Install with user permission: pip install kaggle" >&2
  exit 1
fi
KAGGLE_DIR="${KAGGLE_CONFIG_DIR:-$HOME/.kaggle}"
KAGGLE_CRED="$KAGGLE_DIR/kaggle.json"
KAGGLE_OAUTH="$KAGGLE_DIR/credentials.json"
KAGGLE_TOKEN_FILE="$KAGGLE_DIR/access_token"
if [ ! -f "$KAGGLE_CRED" ] && [ ! -f "$KAGGLE_OAUTH" ] && [ ! -f "$KAGGLE_TOKEN_FILE" ] && [ -z "${KAGGLE_API_TOKEN:-}" ] && [ -z "${KAGGLE_KEY:-}" ]; then
  echo "ERROR: Not authenticated to Kaggle yet. Run 'kaggle auth login' OR save token to $KAGGLE_CRED." >&2
  exit 1
fi

KAGGLE_USER="${KAGGLE_USERNAME:-}"
if [ -z "$KAGGLE_USER" ] && [ -f "$KAGGLE_CRED" ]; then
  KAGGLE_USER="$(python3 -c "import json; print(json.load(open('$KAGGLE_CRED')).get('username', ''))")"
fi
if [ -z "$KAGGLE_USER" ]; then
  KAGGLE_USER="$(kaggle config view 2>/dev/null | sed -n 's/^- username: *//p' | head -n1 || true)"
fi
if [ -z "$KAGGLE_USER" ]; then
  echo "ERROR: Set KAGGLE_USERNAME=<your_kaggle_handle> or run 'kaggle config set -n username -v <handle>'." >&2
  exit 1
fi
STAGE_DIR="${TMPDIR:-/data/user/0/ai.antigem/files/usr/tmp}/kaggle_stage_${SLUG}"
DATA_DIR="$STAGE_DIR/dataset"
KERN_DIR="$STAGE_DIR/kernel"
cleanup() { rm -rf "$STAGE_DIR"; }
trap cleanup EXIT

mkdir -p "$DATA_DIR/doc-engine-v9/episodes/$SLUG/audio" "$KERN_DIR"

for item in src pipeline config assets cloud package.json pnpm-lock.yaml tsconfig.json remotion.config.ts; do
  [ -e "$item" ] && cp -rf "$item" "$DATA_DIR/doc-engine-v9/"
done
for ep_meta in episode.v9.json claim_ledger.json packaging.json blender_spec.json blender_shots.json render_plan.json hi-Latn.srt en-US.srt; do
  [ -f "$EP_DIR/$ep_meta" ] && cp -f "$EP_DIR/$ep_meta" "$DATA_DIR/doc-engine-v9/episodes/$SLUG/"
done
for af in vo_raw.wav master_v9.wav vo_rig_track.json word_timestamps.json tts_chunks.json; do
  [ -f "$EP_DIR/audio/$af" ] && cp -f "$EP_DIR/audio/$af" "$DATA_DIR/doc-engine-v9/episodes/$SLUG/audio/"
done
for subdir in assets_cutout assets_depth assets_raw thumbnails blender_shots engine_shots; do
  if [ -d "$EP_DIR/$subdir" ] && [ -n "$(ls -A "$EP_DIR/$subdir" 2>/dev/null || true)" ]; then
    mkdir -p "$DATA_DIR/doc-engine-v9/episodes/$SLUG/$subdir"
    cp -rf "$EP_DIR/$subdir/"* "$DATA_DIR/doc-engine-v9/episodes/$SLUG/$subdir/"
  fi
done

python3 - << PY
import json, pathlib
root = pathlib.Path("$DATA_DIR/doc-engine-v9")
(root / "v9_job.json").write_text(json.dumps({
    "slug": "$SLUG",
    "comp_id": "$COMP_ID",
    "blender_hero": "$BLENDER_HERO",
    "render_mode": "$RENDER_MODE",
    "vork_hero": "$VORK_HERO",
    "hunyuan_3d": "${V9_HUNYUAN_3D:-0}",
    "mapanything": "${V9_MAPANYTHING:-0}",
    "polyhaven": "${V9_POLYHAVEN:-1}",
    "shard_workers": "$SHARD_WORKERS",
    "shard_frames": "$SHARD_FRAMES",
    "blender_only": "$BLENDER_ONLY",
}, indent=2))
dmeta = json.loads(pathlib.Path("cloud/dataset-metadata.json").read_text())
dmeta["id"] = "$KAGGLE_USER/doc-engine-v9-bundle"
pathlib.Path("$DATA_DIR/dataset-metadata.json").write_text(json.dumps(dmeta, indent=2))

kmeta = json.loads(pathlib.Path("cloud/kernel-metadata.json").read_text())
kmeta["id"] = "$KAGGLE_USER/doc-engine-v9-gpu-studio"
kmeta["dataset_sources"] = ["$KAGGLE_USER/doc-engine-v9-bundle"]
import subprocess
try:
    st_out = subprocess.check_output(
        ["kaggle", "kernels", "status", "$KAGGLE_USER/doc-engine-v9-tools-builder-cpu"],
        text=True,
        stderr=subprocess.STDOUT,
    )
    if "COMPLETE" in st_out.upper():
        kmeta["kernel_sources"] = ["$KAGGLE_USER/doc-engine-v9-tools-builder-cpu"]
except Exception:
    pass
pathlib.Path("$KERN_DIR/kernel-metadata.json").write_text(json.dumps(kmeta, indent=2))
PY
cp -f cloud/kaggle_v9_gpu.py "$KERN_DIR/kaggle_v9_gpu.py"

echo "==> Uploading Private Kaggle Dataset ($KAGGLE_USER/doc-engine-v9-bundle)..."
if kaggle datasets status "$KAGGLE_USER/doc-engine-v9-bundle" >/dev/null 2>&1; then
  kaggle datasets version -p "$DATA_DIR" -m "Stage $SLUG [$COMP_ID]" --dir-mode zip
else
  kaggle datasets create -p "$DATA_DIR" --dir-mode zip
fi

echo "==> Waiting for Kaggle dataset indexing before launching kernel..."
for _ in $(seq 1 24); do
  DSTAT="$(kaggle datasets status "$KAGGLE_USER/doc-engine-v9-bundle" 2>/dev/null || true)"
  if echo "$DSTAT" | grep -qi "ready"; then
    break
  fi
  sleep 5
done

echo "==> Pushing Kaggle T4 GPU Kernel ($KAGGLE_USER/doc-engine-v9-gpu-studio)..."
kaggle kernels push -p "$KERN_DIR"

echo "DONE! Monitor status and download finished MP4:"
echo "  kaggle kernels status $KAGGLE_USER/doc-engine-v9-gpu-studio"
echo "  kaggle kernels output $KAGGLE_USER/doc-engine-v9-gpu-studio -p episodes/$SLUG/output"
