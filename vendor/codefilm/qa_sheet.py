#!/usr/bin/env python3
"""
CodeFilm Studio — Universal 4x4 Visual QA Contact Sheet Stitcher
Stitches 16 captured QA frames into a 1920x1080 4x4 contact sheet for rapid visual audit.

Usage:
  python3 scripts/qa_sheet.py <qa_frames_dir> <out_qa_sheet.png>
"""
import glob
import os
import sys
from PIL import Image


def main():
    if len(sys.argv) < 3:
        print("Usage: python3 scripts/qa_sheet.py <qa_frames_dir> <out_qa_sheet.png>")
        sys.exit(1)
    src_dir, out_path = sys.argv[1], sys.argv[2]
    files = sorted(
        glob.glob(os.path.join(src_dir, '*.png')) +
        glob.glob(os.path.join(src_dir, '*.jpg'))
    )
    if not files:
        print(f"Error: no PNG/JPG frames found in {src_dir}")
        sys.exit(1)
    tw, th = 480, 270
    sheet = Image.new('RGB', (tw * 4, th * 4), (16, 16, 18))
    for i, p in enumerate(files[:16]):
        im = Image.open(p).convert('RGB').resize((tw, th), Image.Resampling.LANCZOS)
        sheet.paste(im, ((i % 4) * tw, (i // 4) * th))
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    sheet.save(out_path)
    print(f"Saved 4x4 QA contact sheet ({min(16, len(files))} tiles) -> {out_path}")


if __name__ == '__main__':
    main()
