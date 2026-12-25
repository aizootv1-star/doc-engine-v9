#!/usr/bin/env bash
set -euo pipefail

# Deterministic Cloud Engine Sync (`doc-engine-v9`)
# Heavy style packs stay outside .git, but are fetched/cached deterministically on GitHub Actions
# so ZERO engines or QA gates ever silently fall back to SKIP_HOST_DEP on Cloud.
# Pure-code runtime core (~3 MB) is already vendored inside ./vendor/.

MODE="${1:-core}" # core | auto | full
mkdir -p "$HOME/.cache/doorlessai" "$HOME/.cache/petergpt" "$HOME/.cache/skills_hub/Vincentwei1021" "$HOME/.cache/skills_hub/img2threejs" "$HOME/.cache/skills_hub/MengTo"

clone_shallow() {
  local url="$1"
  local dest="$2"
  if [ ! -d "$dest" ]; then
    echo "==> Syncing $url -> $dest"
    git clone --depth 1 "$url" "$dest"
  else
    echo "==> Cached: $dest"
  fi
}

if [ "$MODE" = "core" ] || [ "$MODE" = "auto" ] || [ "$MODE" = "full" ]; then
  clone_shallow "https://github.com/doorlessai/explainer-video.git" "$HOME/.cache/doorlessai/explainer-video"
  clone_shallow "https://github.com/petergpt/cpp-3d-styles.git" "$HOME/.cache/petergpt/cpp-3d-styles"
fi

if [ "$MODE" = "full" ] || [ "${SYNC_SHOTCRAFT:-0}" = "1" ]; then
  if [ ! -d "$HOME/.cache/skills_hub/Vincentwei1021/video-shotcraft" ]; then
    git clone --depth 1 --filter=blob:none --sparse https://github.com/Vincentwei1021/video-shotcraft.git "$HOME/.cache/skills_hub/Vincentwei1021/video-shotcraft"
    git -C "$HOME/.cache/skills_hub/Vincentwei1021/video-shotcraft" sparse-checkout set SKILL.md demos template assets/scripts assets/audio
  else
    echo "==> Cached: video-shotcraft"
  fi
fi

if [ "$MODE" = "full" ] || [ "${SYNC_IMG2THREEJS:-0}" = "1" ]; then
  clone_shallow "https://github.com/img2threejs/img2threejs.git" "$HOME/.cache/skills_hub/img2threejs/img2threejs" || true
fi

if [ "$MODE" = "full" ] || [ "${SYNC_MENGTO:-0}" = "1" ]; then
  clone_shallow "https://github.com/MengTo/Skills.git" "$HOME/.cache/skills_hub/MengTo/Skills" || true
fi

echo "==> Installing explainer-video runtime deps (if needed)..."
if [ -f "$HOME/.cache/doorlessai/explainer-video/package.json" ] && [ ! -d "$HOME/.cache/doorlessai/explainer-video/node_modules" ]; then
  npm --prefix "$HOME/.cache/doorlessai/explainer-video" install --no-audit --no-fund
  npx --prefix "$HOME/.cache/doorlessai/explainer-video" playwright-core install chromium || true
fi

echo "==> Cloud engine sync complete ($MODE)."
