"""Génère les visuels des installateurs (NSIS, DMG) aux couleurs Winterlight.

Usage : python tools/installer_art.py  (nécessite Pillow)
"""
import math, random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'src-tauri' / 'installer'
ICON = ROOT / 'src-tauri' / 'icons' / '128x128@2x.png'
CANVAS, WINDOW, GOLD, TEXT, COOL = (7, 23, 19), (16, 43, 36), (217, 182, 110), (244, 243, 234), (141, 188, 197)
FONT = ROOT / 'Winterlight_design-systeme' / 'fonts'


def gradient(size, top, bottom):
    w, h = size
    image = Image.new('RGB', size)
    draw = ImageDraw.Draw(image)
    for y in range(h):
        t = y / max(1, h - 1)
        draw.line([(0, y), (w, y)], tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    return image


def winter(size, seed=7, flakes=90, hills=True):
    random.seed(seed)
    image = gradient(size, (12, 36, 42), CANVAS)
    w, h = size
    glow = Image.new('L', size, 0)
    ImageDraw.Draw(glow).ellipse([w * .62, -h * .25, w * 1.2, h * .45], fill=70)
    image.paste(Image.new('RGB', size, COOL), mask=glow.filter(ImageFilter.GaussianBlur(min(size) / 6)))
    draw = ImageDraw.Draw(image)
    if hills:
        for layer, colour in enumerate([(14, 40, 34), (10, 30, 25)]):
            base = h * (.72 + layer * .1)
            points = [(x, base - math.sin(x / w * math.pi * (2 + layer) + layer) * h * .05) for x in range(0, w + 8, 8)]
            draw.polygon(points + [(w, h), (0, h)], fill=colour)
            for i in range(9 + layer * 4):
                x = random.uniform(0, w); top = base - random.uniform(.12, .22) * h * (1 - layer * .3)
                width = (base - top) * .38
                draw.polygon([(x, top), (x - width, base + 4), (x + width, base + 4)], fill=(8, 26, 21))
    for _ in range(flakes):
        x, y, r = random.uniform(0, w), random.uniform(0, h), random.uniform(.6, 2.1)
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(232, 238, 232))
    return image


def font(name, size):
    try:
        return ImageFont.truetype(str(FONT / name), size)
    except OSError:
        return ImageFont.load_default()


def paste_icon(image, size, centre):
    icon = Image.open(ICON).convert('RGBA').resize((size, size), Image.LANCZOS)
    image.paste(icon, (int(centre[0] - size / 2), int(centre[1] - size / 2)), icon)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    # NSIS : bandeau d'en-tête 150×57 et panneau latéral 164×314 (BMP 24 bits).
    header = gradient((150, 57), WINDOW, CANVAS)
    paste_icon(header, 40, (125, 28))
    header.save(OUT / 'nsis-header.bmp')
    sidebar = winter((164, 314), flakes=50)
    paste_icon(sidebar, 72, (82, 92))
    draw = ImageDraw.Draw(sidebar)
    title = font('cormorant-garamond-latin-600-normal.woff2', 26)
    draw.text((82, 150), 'Winterlight', font=title, fill=TEXT, anchor='mm')
    draw.line([(52, 170), (112, 170)], fill=GOLD, width=1)
    sidebar.save(OUT / 'nsis-sidebar.bmp')
    # DMG : 660×400, flèche dorée entre l'app et Applications.
    for scale, name in [(1, 'dmg-background.png'), (2, 'dmg-background@2x.png')]:
        dmg = winter((660 * scale, 400 * scale), flakes=140 * scale)
        draw = ImageDraw.Draw(dmg)
        draw.text((330 * scale, 62 * scale), 'Winterlight', font=font('cormorant-garamond-latin-600-normal.woff2', 44 * scale), fill=TEXT, anchor='mm')
        draw.text((330 * scale, 98 * scale), 'Glissez Winterlight dans Applications', font=font('inter-latin-500-normal.woff2', 14 * scale), fill=(194, 206, 197), anchor='mm')
        y = 200 * scale
        draw.line([(268 * scale, y), (390 * scale, y)], fill=GOLD, width=3 * scale)
        draw.polygon([(392 * scale, y), (378 * scale, y - 9 * scale), (378 * scale, y + 9 * scale)], fill=GOLD)
        dmg.save(OUT / name)


if __name__ == '__main__':
    main()
