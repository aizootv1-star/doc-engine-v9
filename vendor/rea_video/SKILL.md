---
name: rea-video-forensics
description: Hybrid shot/audio/lighting forensics (Apache-2.0 subset of JuneYaooo/rea-video). Tier 1 runs offline on Termux+Cloud (probe, prosody, audio HPSS/BPM/key, sound_source, classify). Tier 2 runs on Cloud x64 with cv2 (shots, 11-class transitions, 12Hz camera_track, features, layers, aspects/lighting & grade).
---

# Rea-Video Forensics (Hybrid Subset)

- **Mobile/Termux + Cloud (`python3 factory.py rea <cmd>`):** `probe`, `audio`, `prosody`, `sound-source`, `cv-check`.
- **Cloud x64 (`cv2` required):** `vendor/rea_video/rea_video/{shots,transitions,camera_track,features,layers}.py` and `aspects/{lighting,grade,editing,framing,camera,fmt,subject}.py`.
- **Reference docs (sponsor links stripped):** `refs/taxonomy.md`, `refs/audio.md`, `refs/review.md`, `refs/primitives.yaml`.
