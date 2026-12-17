#!/usr/bin/env bash
set -euo pipefail

# Build a static Kaggle Tools Dataset (`<KAGGLE_USER>/doc-engine-v9-tools`) using a CPU-only kernel
# (0 GPU quota burned, 0 phone download) so future Kaggle GPU runs boot with vork + hf_cache pre-cached.
# Usage: bash scripts/kaggle_tools_push.sh

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v kaggle >/dev/null 2>&1; then
  echo "ERROR: 'kaggle' CLI not installed." >&2
  exit 1
fi

KAGGLE_USER="${KAGGLE_USERNAME:-}"
KAGGLE_CRED="${KAGGLE_CONFIG_DIR:-$HOME/.kaggle}/kaggle.json"
if [ -z "$KAGGLE_USER" ] && [ -f "$KAGGLE_CRED" ]; then
  KAGGLE_USER="$(python3 -c "import json; print(json.load(open('$KAGGLE_CRED')).get('username', ''))")"
fi
if [ -z "$KAGGLE_USER" ]; then
  KAGGLE_USER="$(kaggle config view 2>/dev/null | sed -n 's/^- username: *//p' | head -n1 || true)"
fi
if [ -z "$KAGGLE_USER" ]; then
  echo "ERROR: Set KAGGLE_USERNAME or ~/.kaggle/kaggle.json first." >&2
  exit 1
fi

STAGE_DIR="${TMPDIR:-/data/user/0/ai.antigem/files/usr/tmp}/kaggle_tools_stage"
rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR"
trap 'rm -rf "$STAGE_DIR"' EXIT

cat > "$STAGE_DIR/build_v9_tools.py" << 'PY'
import os, subprocess
from pathlib import Path

out = Path("/kaggle/working/v9_tools")
out.mkdir(parents=True, exist_ok=True)

def sh(cmd):
    print("$", cmd, flush=True)
    subprocess.run(cmd, shell=True, check=True)

# 1. vork v0.9.2 Linux x64
v_dir = out / "vork"
if not v_dir.exists():
    v_dir.mkdir(parents=True, exist_ok=True)
    sh("curl -fsSL https://github.com/voyager-so/vork/releases/download/v0.9.2/vork-0.9.2-linux-x64.tar.xz -o /tmp/vork.tar.xz")
    sh(f"tar -xJf /tmp/vork.tar.xz -C {v_dir} --strip-components=1 && rm -f /tmp/vork.tar.xz")

# 2. Faster-Whisper small weights into hf_cache
hf_dir = out / "hf_cache"
hf_dir.mkdir(parents=True, exist_ok=True)
os.environ["HF_HOME"] = str(hf_dir)
sh("pip install -q faster-whisper && python3 -c \"from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')\"")
print("TOOLS READY AT", out)
PY

python3 - << PY
import json, pathlib
meta = {
  "id": "$KAGGLE_USER/doc-engine-v9-tools-builder",
  "title": "Doc Engine V9 Tools Builder (CPU)",
  "code_file": "build_v9_tools.py",
  "language": "python",
  "kernel_type": "script",
  "is_private": "true",
  "enable_gpu": "false",
  "enable_tpu": "false",
  "enable_internet": "true",
  "dataset_sources": [],
  "competition_sources": [],
  "kernel_sources": [],
  "model_sources": []
}
pathlib.Path("$STAGE_DIR/kernel-metadata.json").write_text(json.dumps(meta, indent=2))
PY

kaggle kernels push -p "$STAGE_DIR"
echo "CPU Tools Builder pushed! After it finishes:"
echo "  1. Create Kaggle Dataset '$KAGGLE_USER/doc-engine-v9-tools' from kernel output (/kaggle/working/v9_tools)"
echo "  2. Attach it in cloud/kernel-metadata.json dataset_sources for 0-download GPU boots."
