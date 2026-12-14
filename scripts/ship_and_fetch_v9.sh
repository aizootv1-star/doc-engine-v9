#!/usr/bin/env bash
set -euo pipefail

# V9 Cloud Ship & Fetch (Immutable stage branch + unique dispatch_uuid; ZERO main git pollution)
# Usage: bash scripts/ship_and_fetch_v9.sh <slug> [MasterV9-16x9|ShortsV9-9x16] [shards]

SLUG="${1:?Usage: ship_and_fetch_v9.sh <slug> [MasterV9-16x9|ShortsV9-9x16] [shards]}"
COMP_ID="${2:-MasterV9-16x9}"
SHARDS="${3:-6}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

EP_DIR="episodes/$SLUG"
if [ ! -f "$EP_DIR/episode.v9.json" ]; then
  echo "ERROR: Missing $EP_DIR/episode.v9.json" >&2
  exit 1
fi

echo "==> Running Mandatory Pre-Cloud 9-Gate QA for $SLUG..."
python3 pipeline/validate_schema.py "$EP_DIR/episode.v9.json"
python3 pipeline/claim_gate.py --ledger "$EP_DIR/claim_ledger.json" --episode "$EP_DIR/episode.v9.json"
python3 pipeline/package_youtube_v9.py --episode "$EP_DIR/episode.v9.json" --ledger "$EP_DIR/claim_ledger.json"
python3 pipeline/qa_suite_v9.py --episode "$EP_DIR/episode.v9.json"

if ! command -v gh >/dev/null 2>&1; then
  echo "ERROR: GitHub CLI 'gh' not installed." >&2
  exit 1
fi

SHA12="$(git rev-parse --short=12 HEAD 2>/dev/null || python3 -c 'import uuid; print(uuid.uuid4().hex[:12])')"
DISPATCH_UUID="$(python3 -c 'import uuid; print(uuid.uuid4().hex[:12])')"
STAGE_BRANCH="stage-${SLUG}-${SHA12}-${DISPATCH_UUID}"

ORIG_BRANCH="$(git rev-parse --abbrev-ref HEAD)"

cleanup() {
  git checkout -q "$ORIG_BRANCH" 2>/dev/null || true
  git branch -D "$STAGE_BRANCH" 2>/dev/null || true
}
trap cleanup EXIT

echo "==> Creating ephemeral staging branch $STAGE_BRANCH (main untouched)..."
git checkout -b "$STAGE_BRANCH"
git add -f "$EP_DIR/episode.v9.json" "$EP_DIR/claim_ledger.json" "$EP_DIR/packaging.json"
[ -d "$EP_DIR/audio" ] && git add -f "$EP_DIR/audio"/*.wav "$EP_DIR/audio"/*.json 2>/dev/null || true
[ -d "$EP_DIR/assets_cutout" ] && git add -f "$EP_DIR/assets_cutout"/* 2>/dev/null || true
[ -d "$EP_DIR/assets_depth" ] && git add -f "$EP_DIR/assets_depth"/* 2>/dev/null || true
[ -d "$EP_DIR/assets_raw" ] && git add -f "$EP_DIR/assets_raw"/* 2>/dev/null || true

git commit -m "chore(stage): ephemeral render payload $SLUG [$DISPATCH_UUID]" --allow-empty
git push -u origin "$STAGE_BRANCH"

echo "==> Dispatching v9-factory.yml on GitHub Actions..."
gh workflow run v9-factory.yml \
  --ref "$STAGE_BRANCH" \
  -f episode_slug="$SLUG" \
  -f composition_id="$COMP_ID" \
  -f stage_ref="$STAGE_BRANCH" \
  -f dispatch_uuid="$DISPATCH_UUID" \
  -f shard_count="$SHARDS"

echo "Dispatched! UUID=$DISPATCH_UUID | Stage=$STAGE_BRANCH"
echo "Wait for run completion via 'gh run list --workflow=v9-factory.yml', download master-$SLUG-$DISPATCH_UUID, then delete remote stage branch:"
echo "  git push origin --delete $STAGE_BRANCH"
