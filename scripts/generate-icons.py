#!/usr/bin/env python3
"""Generate Havvarsel PWA icons."""

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / "public" / "icons"
ROOT.mkdir(parents=True, exist_ok=True)


def draw_icon(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (5, 13, 22, 255))
    d = ImageDraw.Draw(img)
    m = size * 0.06
    d.rounded_rectangle(
        [m, m, size - m, size - m],
        radius=size * 0.18,
        fill=(10, 28, 44, 255),
        outline=(79, 210, 224, 255),
        width=max(2, size // 64),
    )
    cx = cy = size / 2
    r = size * 0.32
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(212, 177, 90, 255), width=max(2, size // 48))
    d.ellipse(
        [cx - r * 0.72, cy - r * 0.72, cx + r * 0.72, cy + r * 0.72],
        outline=(79, 210, 224, 180),
        width=max(1, size // 90),
    )
    # compass needle
    needle = [
        (cx, cy - r * 0.78),
        (cx + r * 0.16, cy),
        (cx, cy + r * 0.78),
        (cx - r * 0.16, cy),
    ]
    d.polygon(needle, fill=(232, 241, 246, 255))
    d.polygon(
        [(cx, cy - r * 0.78), (cx + r * 0.16, cy), (cx, cy), (cx - r * 0.16, cy)],
        fill=(239, 91, 76, 255),
    )
    d.ellipse([cx - size * 0.035, cy - size * 0.035, cx + size * 0.035, cy + size * 0.035], fill=(212, 177, 90, 255))
    # wave
    y = size * 0.78
    pts = []
    for i in range(0, size + 1, max(1, size // 32)):
        yy = y + (size * 0.035) * (1 if (i // max(1, size // 16)) % 2 == 0 else -1)
        pts.append((i, yy))
    if len(pts) > 1:
        d.line(pts, fill=(79, 210, 224, 255), width=max(2, size // 42))
    return img


for s in (32, 180, 192, 512):
    draw_icon(s).save(ROOT / f"icon-{s}.png", "PNG")

print("wrote icons to", ROOT)
