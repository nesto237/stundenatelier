"""Erzeugt die App-Icons (Home-Bildschirm, Manifest) als PNG. Aufruf: python3 tools/icons.py"""
from pathlib import Path
import fitz

OUT = Path(__file__).resolve().parents[1] / "public" / "icons"
INK = (0.106, 0.129, 0.188)
TINTS = [(0.55, 0.69, 1.0), (0.72, 0.62, 1.0), (0.55, 0.85, 0.70), (1.0, 0.80, 0.45)]
RED = (0.90, 0.27, 0.18)

def icon(size=512):
    doc = fitz.open(); p = doc.new_page(width=512, height=512)
    p.draw_rect(p.rect, color=None, fill=INK)
    x0, y0, cell, gap = 116, 150, 82, 14
    pattern = [[0, 1, None], [2, 0, 1], [None, 3, 0]]
    for r, row in enumerate(pattern):
        for c, t in enumerate(row):
            rect = fitz.Rect(x0 + c * (cell + gap), y0 + r * (cell + gap), x0 + c * (cell + gap) + cell, y0 + r * (cell + gap) + cell * 0.82)
            if t is None:
                p.draw_rect(rect, color=(0.30, 0.34, 0.42), width=3, radius=0.18, dashes="[8 6] 0")
            else:
                p.draw_rect(rect, color=None, fill=TINTS[t], radius=0.18)
    # rote Korrektur-Markierung (Änderung)
    hl = fitz.Rect(x0 + 2 * (cell + gap) - 8, y0 - 8, x0 + 2 * (cell + gap) + cell + 8, y0 + cell * 0.82 + 8)
    p.draw_rect(hl, color=RED, width=7, radius=0.22)
    p.draw_rect(fitz.Rect(116, 110, 396, 124), color=None, fill=(1, 1, 1), radius=0.5)
    return doc[0].get_pixmap(matrix=fitz.Matrix(size / 512, size / 512), alpha=False)

for name, size in [("apple-touch-icon.png", 180), ("icon-192.png", 192), ("icon-512.png", 512), ("maskable-512.png", 512)]:
    icon(size).save(OUT / name)
    print(name)
