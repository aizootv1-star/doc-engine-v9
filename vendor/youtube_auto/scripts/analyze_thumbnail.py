#!/usr/bin/env python3
"""Analyze a YouTube thumbnail image using OpenCV + optional CLIP SERP comparison.

Adapted from deeployCO/youtube-seo-skills (MIT License).
Reports dimensions, <2MB compliance, dominant hex colors, luminance contrast score,
Haar face count & % area, MSER text-region density, and mobile feed previews.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path


def _analyze_with_pil(path: Path) -> dict:
    """Termux-safe PIL + NumPy fallback when opencv-python (`cv2`) is not installed."""
    import numpy as np
    from PIL import Image

    with Image.open(path) as im:
        rgb_im = im.convert("RGB")
        w, h = rgb_im.size
        size_bytes = path.stat().st_size
        arr = np.asarray(rgb_im, dtype=np.float32)
        gray = 0.2126 * arr[..., 0] + 0.7152 * arr[..., 1] + 0.0722 * arr[..., 2]

        # Dominant colors via deterministic median-cut quantization (3 clusters)
        q_im = rgb_im.resize((min(240, w), min(240, h))).quantize(colors=3)
        pal = q_im.getpalette() or []
        hist = q_im.histogram()
        top = sorted([(cnt, i) for i, cnt in enumerate(hist[:3]) if cnt > 0], reverse=True)
        tot = max(1, sum(c for c, _ in top))
        dom_bgr = [
            {"bgr": [pal[i * 3 + 2], pal[i * 3 + 1], pal[i * 3]], "share": round(c / tot, 3)}
            for c, i in top
            if len(pal) >= (i + 1) * 3
        ]
        dom_hex = ["#{:02X}{:02X}{:02X}".format(c["bgr"][2], c["bgr"][1], c["bgr"][0]) for c in dom_bgr]

        previews_dir = Path.home() / "yt-analysis" / "thumb_previews"
        previews_dir.mkdir(parents=True, exist_ok=True)
        if h > w:
            preview_sizes = (("68x120", 68, 120), ("138x246", 138, 246), ("270x480", 270, 480))
            orient = "vertical"
        elif abs((w / max(1, h)) - 1.0) < 0.08:
            preview_sizes = (("120x120", 120, 120), ("246x246", 246, 246), ("480x480", 480, 480))
            orient = "square"
        else:
            preview_sizes = (("120x68", 120, 68), ("246x138", 246, 138), ("480x270", 480, 270))
            orient = "landscape"

        preview_paths = {}
        for size_name, sw, sh in preview_sizes:
            p = previews_dir / f"{path.stem}_{size_name}.jpg"
            rgb_im.resize((sw, sh), Image.Resampling.LANCZOS).save(p, quality=90)
            preview_paths[size_name] = str(p)

    contrast = round(float(gray.std()), 2)
    luma = round(float(gray.mean()), 2)
    verdicts = []
    under_50mb = size_bytes < 50 * 1024 * 1024
    if not under_50mb:
        verdicts.append("OVER 50MB — compress thumbnail below YouTube 2026 50MB limit.")
    if not (w >= 1280 and h >= 720) and w > h:
        verdicts.append("LOW RES — landscape thumbnails should be at least 1280x720.")
    if contrast < 40:
        verdicts.append("LOW CONTRAST — luminance stddev < 40; boost figure-ground separation for 120px mobile feeds.")
    else:
        verdicts.append("GOOD CONTRAST — strong tonal range for mobile feeds.")

    return {
        "backend": "pil_numpy_fallback",
        "path": str(path),
        "file_size_bytes": size_bytes,
        "width": w,
        "height": h,
        "aspect_ratio": round(w / h, 3) if h else None,
        "meets_1280x720": w >= 1280 and h >= 720,
        "under_2mb": size_bytes < 2 * 1024 * 1024,
        "under_50mb": under_50mb,
        "dominant_colors_bgr": dom_bgr,
        "dominant_colors_hex": dom_hex,
        "contrast_stddev": contrast,
        "mean_luminance": luma,
        "face_count": None,
        "face_detection_note": "cv2 unavailable; Haar face & MSER text detection skipped (PIL+NumPy fallback)",
        "orientation": orient,
        "preview_paths": preview_paths,
        "verdicts": verdicts,
    }


def analyze(path: Path) -> dict:
    try:
        import cv2  # type: ignore
        import numpy as np
    except ImportError:
        return _analyze_with_pil(path)

    img = cv2.imread(str(path))
    if img is None:
        return {"error": f"Could not read image: {path}"}
    h, w = img.shape[:2]
    size_bytes = path.stat().st_size
    result: dict = {
        "backend": "opencv",
        "path": str(path),
        "file_size_bytes": size_bytes,
        "width": w,
        "height": h,
        "aspect_ratio": round(w / h, 3) if h else None,
        "meets_1280x720": w >= 1280 and h >= 720,
        "under_2mb": size_bytes < 2 * 1024 * 1024,
        "under_50mb": size_bytes < 50 * 1024 * 1024,
    }

    pixels = img.reshape(-1, 3).astype("float32")
    try:
        k = 3
        criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 10, 1.0)
        _, labels, centers = cv2.kmeans(pixels, k, None, criteria, 5, cv2.KMEANS_PP_CENTERS)
        counts = np.bincount(labels.flatten())
        order = counts.argsort()[::-1]
        result["dominant_colors_bgr"] = [
            {"bgr": centers[i].astype(int).tolist(), "share": round(float(counts[i]) / len(labels), 3)}
            for i in order
        ]
        result["dominant_colors_hex"] = [
            "#{:02X}{:02X}{:02X}".format(int(c["bgr"][2]), int(c["bgr"][1]), int(c["bgr"][0]))
            for c in result["dominant_colors_bgr"]
        ]
    except Exception as e:
        result["dominant_colors_error"] = str(e)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    result["contrast_stddev"] = round(float(gray.std()), 2)
    result["mean_luminance"] = round(float(gray.mean()), 2)

    try:
        if hasattr(cv2, "CascadeClassifier") and hasattr(cv2, "data"):
            cascade_path = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
            face_cascade = cv2.CascadeClassifier(cascade_path)
            faces = face_cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(60, 60))
            result["face_count"] = int(len(faces))
            if len(faces):
                total_face_area = sum(int(fw) * int(fh) for (_, _, fw, fh) in faces)
                result["face_area_pct"] = round(total_face_area / (w * h) * 100, 2)
        else:
            result["face_count"] = None
            result["face_detection_note"] = "Haar CascadeClassifier unavailable in current cv2 build"
    except Exception as e:
        result["face_detection_error"] = str(e)

    previews_dir = Path.home() / "yt-analysis" / "thumb_previews"
    previews_dir.mkdir(parents=True, exist_ok=True)
    preview_paths = {}
    if h > w:
        preview_sizes = (("68x120", 68, 120), ("138x246", 138, 246), ("270x480", 270, 480))
    elif abs((w / max(1, h)) - 1.0) < 0.08:
        preview_sizes = (("120x120", 120, 120), ("246x246", 246, 246), ("480x480", 480, 480))
    else:
        preview_sizes = (("120x68", 120, 68), ("246x138", 246, 138), ("480x270", 480, 270))

    for size_name, sw, sh in preview_sizes:
        small = cv2.resize(img, (sw, sh), interpolation=cv2.INTER_AREA)
        p = previews_dir / f"{path.stem}_{size_name}.jpg"
        cv2.imwrite(str(p), small)
        preview_paths[size_name] = str(p)
    result["orientation"] = "vertical" if h > w else ("square" if abs((w / max(1, h)) - 1.0) < 0.08 else "landscape")
    result["preview_paths"] = preview_paths

    try:
        mser = cv2.MSER_create()
        regions, _ = mser.detectRegions(gray)
        result["text_region_estimate"] = len(regions)
    except Exception:
        pass

    verdicts = []
    if not result["under_50mb"]:
        verdicts.append("OVER 50MB — compress thumbnail below YouTube 2026 50MB limit before uploading to Studio.")
    if not result["meets_1280x720"] and w > h:
        verdicts.append("LOW RES — landscape thumbnails should be at least 1280x720.")
    if result["contrast_stddev"] < 40:
        verdicts.append("LOW CONTRAST — luminance stddev < 40; boost figure-ground separation for 120px mobile feeds.")
    else:
        verdicts.append("GOOD CONTRAST — strong tonal range for mobile feeds.")
    result["verdicts"] = verdicts
    return result


def clip_similarity(target: Path, serp_dir: Path) -> dict:
    try:
        import torch  # type: ignore
        from PIL import Image  # type: ignore
        try:
            import open_clip  # type: ignore
            model, _, preprocess = open_clip.create_model_and_transforms("ViT-B-32", pretrained="openai")
            model.eval()
            device = "cuda" if torch.cuda.is_available() else "cpu"
            model = model.to(device)
        except ImportError:
            import clip  # type: ignore
            device = "cuda" if torch.cuda.is_available() else "cpu"
            model, preprocess = clip.load("ViT-B/32", device=device)
    except ImportError:
        return {"error": "CLIP not installed. pip install open_clip_torch pillow torch"}

    def embed(p: Path):
        img = preprocess(Image.open(p).convert("RGB")).unsqueeze(0).to(device)
        with torch.no_grad():
            feat = model.encode_image(img)
        return feat / feat.norm(dim=-1, keepdim=True)

    target_feat = embed(target)
    sims = []
    for comp in sorted(serp_dir.glob("*.jp*g")) + sorted(serp_dir.glob("*.png")):
        if comp.resolve() == target.resolve():
            continue
        sim = float((target_feat @ embed(comp).T).item())
        sims.append({"file": comp.name, "cosine": round(sim, 4)})
    sims.sort(key=lambda x: x["cosine"], reverse=True)
    if not sims:
        return {"error": "No SERP thumbnails found"}
    avg = sum(s["cosine"] for s in sims) / len(sims)
    return {
        "serp_count": len(sims),
        "avg_cosine": round(avg, 4),
        "max_cosine": sims[0]["cosine"],
        "most_similar": sims[:3],
        "verdict": (
            "strong pattern-break" if avg < 0.55
            else "typical" if avg < 0.70
            else "too similar to competitors"
        ),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="CV thumbnail analyzer & optional CLIP SERP scorer")
    parser.add_argument("thumbnail")
    parser.add_argument("--serp-dir", help="Folder of competitor SERP thumbnails for CLIP comparison")
    args = parser.parse_args()

    path = Path(os.path.expanduser(args.thumbnail))
    if not path.exists():
        print(json.dumps({"error": f"File not found: {path}"}))
        return 1

    result = analyze(path)
    if args.serp_dir:
        result["serp_similarity"] = clip_similarity(path, Path(os.path.expanduser(args.serp_dir)))

    json.dump(result, sys.stdout, indent=2)
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
