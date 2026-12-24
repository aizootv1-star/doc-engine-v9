#!/usr/bin/env bash
# CodeFilm Studio — Universal CRF-15 Dual-Master MP4 Muxer & Verifier
# Usage:
#   bash scripts/mux_dual_masters.sh <frames_dir> <master.wav> <bgm_only.wav> <out_prefix> [qa_frames_dir]
set -euo pipefail

FRAMES_DIR="${1:?frames_dir required}"
MASTER_WAV="${2:?master.wav required}"
BGM_WAV="${3:?bgm_only.wav required}"
OUT_PREFIX="${4:?out_prefix required}"
QA_DIR="${5:-}"

MAIN_MP4="${OUT_PREFIX}_1080p60.mp4"
BGM_MP4="${OUT_PREFIX}_bgm_only_1080p60.mp4"

# Auto-detect zero-padding pattern (frame_%04d.jpg or frame_%05d.jpg)
if ls "${FRAMES_DIR}"/frame_0000.jpg >/dev/null 2>&1; then
  PATTERN="${FRAMES_DIR}/frame_%04d.jpg"
elif ls "${FRAMES_DIR}"/frame_00000.jpg >/dev/null 2>&1; then
  PATTERN="${FRAMES_DIR}/frame_%05d.jpg"
else
  echo "Error: cannot find frame_0000.jpg or frame_00000.jpg in ${FRAMES_DIR}" >&2
  exit 1
fi

ffmpeg -y -framerate 60 -i "${PATTERN}" \
  -i "${MASTER_WAV}" \
  -c:v libx264 -preset slow -crf 15 -pix_fmt yuv420p \
  -c:a aac -b:a 256k -ar 48000 -ac 2 -movflags +faststart -shortest \
  "${MAIN_MP4}"

ffmpeg -y -i "${MAIN_MP4}" \
  -i "${BGM_WAV}" \
  -map 0:v:0 -map 1:a:0 -c:v copy \
  -c:a aac -b:a 256k -ar 48000 -ac 2 -movflags +faststart -shortest \
  "${BGM_MP4}"

rm -rf "${FRAMES_DIR}"
if [[ -n "${QA_DIR}" ]]; then
  rm -rf "${QA_DIR}"
fi

echo "=== AUTOMATED DELIVERY QA ==="
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -f "${SCRIPT_DIR}/verify_film.py" ]]; then
  python3 "${SCRIPT_DIR}/verify_film.py" "${MAIN_MP4}"
else
  ffprobe -v error -select_streams v:0 \
    -show_entries stream=width,height,r_frame_rate,nb_frames,duration \
    -of default=nw=1 "${MAIN_MP4}"
  ffmpeg -i "${MAIN_MP4}" -af volumedetect -f null - 2>&1 | grep -E "mean_volume|max_volume"
fi
ls -lh "${MAIN_MP4}" "${BGM_MP4}"
