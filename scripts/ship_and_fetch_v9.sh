#!/usr/bin/env bash
set -euo pipefail

# V9 Cloud Ship & Fetch (Isolated git worktree in $TMPDIR; ZERO main pollution, ZERO local file deletion)
# Usage: bash scripts/ship_and_fetch_v9.sh <slug> [MasterV9-16x9|ShortsV9-9x16] [shards] [render_mode:hybrid|auto|mix|full-blender]

SLUG="${1:?Usage: ship_and_fetch_v9.sh <slug> [MasterV9-16x9|ShortsV9-9x16] [shards] [render_mode]}"
COMP_ID="${2:-MasterV9-16x9}"
SHARDS="${3:-20}"
RENDER_MODE="${4:-${V9_RENDER_MODE:-hybrid}}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

EP_DIR="episodes/$SLUG"
if [ ! -f "$EP_DIR/episode.v9.json" ]; then
  echo "ERROR: Missing $EP_DIR/episode.v9.json" >&2
  exit 1
fi

echo "==> Running Mandatory Pre-Cloud Serial QA & Hybrid Plan for $SLUG ($RENDER_MODE)..."
python3 pipeline/validate_schema.py "$EP_DIR/episode.v9.json"
CLAIM_FLAGS=()
[ "${QA_STRICT_CLAIMS:-0}" = "1" ] && CLAIM_FLAGS+=(--strict)
python3 pipeline/claim_gate.py --ledger "$EP_DIR/claim_ledger.json" --episode "$EP_DIR/episode.v9.json" "${CLAIM_FLAGS[@]}"
python3 pipeline/ad_safety_gate.py --episode "$EP_DIR/episode.v9.json"
python3 pipeline/package_youtube_v9.py --episode "$EP_DIR/episode.v9.json" --ledger "$EP_DIR/claim_ledger.json"
if [ "$COMP_ID" = "ShortsV9-9x16" ]; then B_W=1080; B_H=1920; else B_W=1920; B_H=1080; fi
python3 pipeline/hybrid_director_v9.py --episode "$EP_DIR/episode.v9.json" --mode "$RENDER_MODE" --width "$B_W" --height "$B_H" --out "$EP_DIR/render_plan.json" --blender-out "$EP_DIR/blender_shots.json"
python3 pipeline/qa_suite_v9.py --episode "$EP_DIR/episode.v9.json"

if ! command -v gh >/dev/null 2>&1; then
  echo "ERROR: GitHub CLI 'gh' not installed." >&2
  exit 1
fi

SHA12="$(git rev-parse --short=12 HEAD 2>/dev/null || python3 -c 'import uuid; print(uuid.uuid4().hex[:12])')"
DISPATCH_UUID="$(python3 -c 'import uuid; print(uuid.uuid4().hex[:12])')"
STAGE_BRANCH="stage-${SLUG}-${SHA12}-${DISPATCH_UUID}"
WORKTREE_DIR="${TMPDIR:-/data/user/0/ai.antigem/files/usr/tmp}/v9_wt_${DISPATCH_UUID}"

cleanup() {
  git -C "$ROOT_DIR" worktree remove --force "$WORKTREE_DIR" 2>/dev/null || rm -rf "$WORKTREE_DIR"
  git -C "$ROOT_DIR" branch -D "$STAGE_BRANCH" 2>/dev/null || true
}
trap cleanup EXIT

echo "==> Staging episode bundle in isolated worktree ($STAGE_BRANCH)..."
git worktree add -B "$STAGE_BRANCH" "$WORKTREE_DIR" HEAD

mkdir -p "$WORKTREE_DIR/$EP_DIR/audio" "$WORKTREE_DIR/$EP_DIR/assets_cutout" "$WORKTREE_DIR/$EP_DIR/assets_depth" "$WORKTREE_DIR/$EP_DIR/assets_raw" "$WORKTREE_DIR/$EP_DIR/blender_shots" "$WORKTREE_DIR/$EP_DIR/engine_shots" "$WORKTREE_DIR/$EP_DIR/thumbnails"
cp -f "$EP_DIR/episode.v9.json" "$EP_DIR/claim_ledger.json" "$EP_DIR/packaging.json" "$WORKTREE_DIR/$EP_DIR/"
for meta_opt in hi-Latn.srt en-US.srt blender_shots.json blender_spec.json render_plan.json; do
  [ -f "$EP_DIR/$meta_opt" ] && cp -f "$EP_DIR/$meta_opt" "$WORKTREE_DIR/$EP_DIR/"
done
for f in vo_raw.wav master_v9.wav vo_rig_track.json word_timestamps.json; do
  [ -f "$EP_DIR/audio/$f" ] && cp -f "$EP_DIR/audio/$f" "$WORKTREE_DIR/$EP_DIR/audio/"
done
[ -d "$EP_DIR/assets_cutout" ] && cp -rf "$EP_DIR/assets_cutout/"* "$WORKTREE_DIR/$EP_DIR/assets_cutout/" 2>/dev/null || true
[ -d "$EP_DIR/assets_depth" ] && cp -rf "$EP_DIR/assets_depth/"* "$WORKTREE_DIR/$EP_DIR/assets_depth/" 2>/dev/null || true
[ -d "$EP_DIR/assets_raw" ] && cp -rf "$EP_DIR/assets_raw/"* "$WORKTREE_DIR/$EP_DIR/assets_raw/" 2>/dev/null || true
[ -d "$EP_DIR/blender_shots" ] && cp -rf "$EP_DIR/blender_shots/"* "$WORKTREE_DIR/$EP_DIR/blender_shots/" 2>/dev/null || true
[ -d "$EP_DIR/engine_shots" ] && cp -rf "$EP_DIR/engine_shots/"* "$WORKTREE_DIR/$EP_DIR/engine_shots/" 2>/dev/null || true
[ -d "$EP_DIR/thumbnails" ] && cp -rf "$EP_DIR/thumbnails/"* "$WORKTREE_DIR/$EP_DIR/thumbnails/" 2>/dev/null || true

(
  cd "$WORKTREE_DIR"
  git add -f "$EP_DIR"
  git commit -m "chore(stage): ephemeral render payload $SLUG [$DISPATCH_UUID]" --allow-empty
  git push -u origin "$STAGE_BRANCH"
)

echo "==> Dispatching v9-factory.yml on GitHub Actions..."
gh workflow run v9-factory.yml \
  --ref "$STAGE_BRANCH" \
  -f episode_slug="$SLUG" \
  -f composition_id="$COMP_ID" \
  -f stage_ref="$STAGE_BRANCH" \
  -f dispatch_uuid="$DISPATCH_UUID" \
  -f shard_count="$SHARDS"

echo "Dispatched! UUID=$DISPATCH_UUID | Stage=$STAGE_BRANCH"
echo "To delete remote stage branch after completion:"
echo "  git push origin --delete $STAGE_BRANCH"
