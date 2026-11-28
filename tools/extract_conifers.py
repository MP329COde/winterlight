"""Rebuild src/assets/conifers.webp and src/tree-catalog.json from the original sheet.

Offline only: Python 3, Pillow with WebP support, and NumPy (generated with
Pillow 13.0.0, NumPy 2.5.5). Run `python tools/extract_conifers.py` from the repo.
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
SHEET = ROOT / "image_composant/Gemini_Generated_Image_jrrr20jrrr20jrrr (1).jpeg"
ROWS_Y = (0, 233, 449, 665, 875, 1093, 1306, 1530)
CELL = 256
PAD = 4
COLS, ROWS = 8, 4

# Atlas order, not sheet order. Source row and column are one-based; each
# source column is 170 px wide. Labels describe the image, not its taxonomy.
MODELS = [
    (1, 1, "nordmann", "Nordmann vert profond"),
    (2, 2, "bleu-glacier", "Épicéa bleu glacier"),
    (1, 15, "rameaux-retombants", "Sapin aux rameaux retombants"),
    (3, 2, "pin-candelabre", "Pin candélabre"),
    (5, 14, "fuseau-sombre", "Fuseau vert sombre"),
    (1, 4, "etages-emeraude", "Sapin à étages émeraude"),
    (1, 8, "aiguilles-de-brume", "Aiguilles vert de brume"),
    (5, 2, "palmes-sombres", "Sapin aux palmes sombres"),
    (2, 3, "plateaux-olive", "Sapin à plateaux olive"),
    (7, 4, "bleu-ardoise", "Épicéa bleu ardoise"),
    (1, 5, "fleche-sombre", "Flèche aux aiguilles sombres"),
    (7, 13, "pin-vaporeux", "Pin à ramure vaporeuse"),
    (3, 6, "jupe-frangee", "Sapin à jupe frangée"),
    (6, 15, "lance-forestiere", "Lance vert forêt"),
    (5, 9, "vert-eau", "Ramure étagée vert d’eau"),
    (7, 8, "ramure-libre", "Sapin à ramure libre"),
    (1, 3, "cone-moussu", "Cône vert mousse"),
    (3, 5, "parasols-verts", "Sapin aux parasols verts"),
    (2, 1, "vert-de-lichen", "Épicéa vert de lichen"),
    (3, 8, "pyramide-des-bois", "Pyramide des bois"),
    (7, 5, "houppier-touffu", "Sapin au houppier touffu"),
    (3, 3, "etages-fins", "Épicéa à étages fins"),
    (5, 7, "jupe-de-velours", "Sapin à jupe de velours"),
    (1, 7, "rameaux-en-eventail", "Rameaux en éventail"),
    (2, 5, "coussins-de-neige", "Sapin aux coussins de neige"),
    (2, 8, "ramure-givree", "Ramure évasée sous le givre"),
    (2, 9, "etages-saupoudres", "Sapin aux étages saupoudrés"),
    (2, 10, "manteau-bleute", "Sapin au manteau bleu neige"),
    (2, 13, "franges-de-givre", "Sapin aux franges de givre"),
    (3, 1, "neige-en-gradins", "Sapin aux gradins enneigés"),
    (4, 4, "fleche-enneigee", "Flèche étroite sous la neige"),
    (7, 15, "branchettes-blanches", "Épicéa aux branchettes enneigées"),
]

# Lower-edge holdouts, in native (x, y) pixels relative to the source cell.
# Interpolating these picks separates similarly coloured snow from the floor.
# Several natural trees also need a cut BETWEEN the trunk and pot/stand.
TRIMS = {
    (3, 2): [(0, 149), (52, 151), (77, 149), (81, 151), (82, 158), (86, 158), (88, 151), (96, 149), (130, 151), (169, 148)],
    (5, 14): [(0, 187), (81, 188), (82, 195), (87, 195), (88, 188), (169, 187)],
    (5, 2): [(0, 178), (59, 185), (62, 191), (66, 188), (78, 186), (82, 186), (83, 189), (86, 189), (87, 186), (94, 185), (109, 191), (133, 186), (169, 177)],
    (5, 9): [(0, 185), (74, 188), (81, 186), (82, 188), (87, 188), (88, 186), (108, 189), (169, 185)],
    (7, 8): [(0, 185), (72, 188), (79, 186), (81, 188), (86, 188), (88, 186), (108, 188), (169, 184)],
}
# Last foliage/wood pixel (a missing wood endpoint means boughs to ground).
# A dark contact shadow immediately below a trunk is not part of the tree.
FEET = {
    (1, 1): (212, 216), (2, 2): (196, 198), (1, 15): (220, None),
    (1, 4): (215, None), (1, 8): (212, 216), (2, 3): (195, 198),
    (7, 4): (189, 200), (1, 5): (214, 215), (7, 13): (188, 201),
    (3, 6): (197, 197), (6, 15): (189, 199), (1, 3): (215, 215),
    (3, 5): (196, 197), (2, 1): (191, 198), (3, 8): (193, 197),
    (7, 5): (200, None), (3, 3): (195, 197), (5, 7): (198, 199),
    (1, 7): (214, 215),
}
SNOW_LINES = {
    (2, 5): [(6, 169), (18, 184), (21, 190), (30, 192), (38, 192), (43, 188), (48, 196), (62, 197), (74, 197), (80, 199), (91, 200), (95, 194), (104, 198), (112, 195), (118, 190), (124, 195), (139, 194), (151, 192), (154, 189), (163, 172)],
    (2, 8): [(5, 158), (22, 177), (32, 180), (40, 185), (46, 187), (50, 192), (60, 192), (65, 196), (72, 195), (79, 190), (89, 190), (96, 184), (108, 184), (112, 191), (118, 194), (127, 192), (132, 194), (133, 189), (139, 190), (142, 175), (154, 169), (162, 155)],
    (2, 9): [(5, 161), (19, 174), (35, 185), (47, 187), (62, 182), (76, 182), (80, 179), (80.8, 194), (88, 194), (90, 177), (97, 185), (110, 180), (117, 190), (120, 191), (120.5, 183), (139, 185), (153, 175), (164, 163)],
    (2, 10): [(8, 165), (22, 185), (25, 187), (32, 184), (40, 190), (56, 184), (61, 193), (72, 195), (78, 197), (86, 192), (96, 194), (105, 193), (114, 191), (125, 193), (130, 192), (137, 194), (140, 191), (144, 191), (151, 184), (162, 166)],
    (2, 13): [(4, 159), (15, 173), (27, 179), (34, 178), (37, 183), (51, 185), (63, 180), (65, 184), (76, 174), (81, 179), (82, 189), (88, 189), (88.5, 174), (101, 182), (109, 179), (120, 186), (123, 181), (132, 185), (136, 183), (145, 185), (153, 182), (158, 182), (164, 175)],
    (3, 1): [(4, 168), (22, 186), (31, 187), (39, 189), (46, 190), (52, 191), (58, 190), (62, 192), (69, 190), (76, 188), (82, 189), (91, 190), (99, 193), (103, 194), (108, 192), (120, 190), (132, 189), (139, 188), (147, 187), (152, 185), (162, 174)],
    (4, 4): [(21, 159), (35, 179), (36, 185), (43, 187), (48, 193), (55, 193), (62, 190), (67, 188), (72, 188), (78, 191), (84, 193), (90, 190), (95, 193), (103, 191), (109, 188), (114, 193), (118, 190), (123, 190), (129, 186), (133, 188), (139, 186), (141, 180), (148, 166)],
    (7, 15): [(6, 160), (18, 178), (30, 185), (38, 182), (47, 184), (50, 190), (53, 185), (64, 190), (72, 186), (80, 191), (85, 193), (95, 192), (102, 188), (111, 190), (113, 185), (117, 187), (125, 182), (134, 184), (140, 181), (153, 173), (160, 159)],
}
# Here the light-blue snow on the lowest bough touches *identically coloured*
# snow on the ground. Retain the photographed cap, but not the snowbank.
SNOW_CAPS = {
    (2, 5): [
        [(79, 190), (86, 184), (95, 177), (100, 175), (112, 184), (116, 190), (110, 193), (104, 196), (99, 196), (94, 195), (91, 199), (80, 197)],
        [(114, 173), (121, 165), (134, 168), (147, 177), (149, 183), (139, 179), (132, 183), (126, 179), (121, 180)],
    ],
    (2, 10): [
        [(60, 185), (64, 177), (80, 168), (92, 175), (99, 180), (95, 185), (89, 183), (85, 188), (76, 188), (69, 192), (63, 192)],
        [(117, 184), (122, 176), (129, 175), (137, 183), (141, 190), (134, 189), (128, 185), (124, 188)],
    ],
}


def u8(a):
    return np.uint8(np.clip(np.rint(a), 0, 255))


def local_max(a, size):
    return np.asarray(Image.fromarray(u8(a)).filter(ImageFilter.MaxFilter(size)), dtype=float)


def extract(cell, key):
    rgb = np.asarray(cell, dtype=float)
    h, w = rgb.shape[:2]
    yy, xx = np.ogrid[:h, :w]
    bg = np.median(rgb[4:120, [1, -2]], axis=(0, 1))
    snow = key in SNOW_LINES
    boundary = SNOW_LINES.get(key) if snow else TRIMS.get(key)
    fence = np.ones((h, w))
    if boundary:
        xs, ys = zip(*boundary)
        ceiling = np.interp(xx, xs, ys)
        fence = np.clip(ceiling + 0.5 - yy, 0, 1)

    luma = rgb @ [0.34, 0.42, 0.24]
    dark = bg @ [0.34, 0.42, 0.24] - luma
    if snow:
        # Cool, bright snow may have almost the same luminance as the warm
        # paper. Use its opposite chroma as a second independent matte.
        cool = (rgb[:, :, 2] - rgb[:, :, 0]) - (bg[2] - bg[0])
        # Near the traced snow line the paper colour is no longer a useful
        # key. Rely instead on the texture and contrast against the snowbank.
        near_floor = np.clip((yy - ceiling + 15) / 13, 0, 1)
        floor_dark = np.clip(246 - local_max(luma, 9), 12, 72)
        signal = np.maximum(dark - 7 - near_floor * floor_dark, (cool - 5) * 3.5 - near_floor * 90)
        support = local_max(np.where(fence > 0, dark, 0), 7) > 42
        support |= (cool > 6) & (dark > 8) & (near_floor == 0)
        scale = np.clip(local_max(signal, 3) * 0.8, 22, 65)
    else:
        # Cast shadows are smooth and neutral. Approaching the floor, use a
        # local paper estimate so we don't extract a grey skirt with the tips.
        floor_zone = np.clip((yy - h * 0.70) / 22, 0, 1)
        shadow = np.minimum(bg @ [0.34, 0.42, 0.24] - local_max(luma, 9), 78)
        signal = dark - 8 - floor_zone * np.maximum(0, shadow) * np.clip((luma - 95) / 55, 0, 1)
        support = local_max(np.where(fence > 0, signal, 0), 5) > (42 + floor_zone * 34)
        scale = np.clip(local_max(signal, 5) * 0.83, 86, 140)

    alpha = np.clip(signal / scale, 0, 1) * support
    if snow:
        # Keep bright highlights in dense boughs, but never span open gaps
        # between sparse branches just because their endpoints are adjacent.
        density = np.asarray(Image.fromarray(u8(alpha * 255)).filter(ImageFilter.GaussianBlur(2))) / 255
        alpha = np.maximum(alpha, np.clip((density - 0.57) / 0.26, 0, 1))
        # A patch of illuminated snow surrounded by needles can be whiter
        # than the paper. Recover those highlights without closing the outer
        # contour (which would turn gaps between twigs into white bridges).
        barrier = Image.fromarray(u8((alpha * fence > 0.48) * 255)).copy()
        ImageDraw.floodfill(barrier, (0, 0), 127)
        inside = np.asarray(barrier) != 127
        evidence = np.maximum((dark - 2) / 12, (cool - 1) / 5)
        alpha = np.maximum(alpha, inside * np.clip(evidence, 0, 1) * (1 - near_floor))
        if key in SNOW_CAPS:
            kept = Image.new("L", (w, h))
            draw = ImageDraw.Draw(kept)
            for polygon in SNOW_CAPS[key]:
                draw.polygon(polygon, fill=255)
            alpha = np.maximum(alpha, np.asarray(kept.filter(ImageFilter.GaussianBlur(0.6))) / 255)
    else:
        # Eliminate neutral cast shadows that touch real needles and thus
        # pass the proximity gate. Even blue-green foliage has more chroma
        # than these shadows; low-luma trunk wood also gets a vote.
        r, g, b = rgb.transpose(2, 0, 1)
        chroma = np.maximum.reduce([g - r + 2, g - b - 5, r - b - 5])
        canopy = np.clip(np.maximum((chroma - 7) / 14, (131 - luma) / 33), 0, 1)
        alpha *= 1 - floor_zone * (1 - canopy)
        if key in FEET:
            foliage_end, wood_end = FEET[key]
            contact = np.clip((yy - foliage_end + 14) / 8, 0, 1)
            green = np.clip(np.maximum((g - r - 3) / 6, (g - b - 14) / 17), 0, 1)
            leaves = green * np.clip(foliage_end + 0.5 - yy, 0, 1)
            wood = 0 if wood_end is None else (
                np.clip(4.7 - abs(xx - 84.5), 0, 1) * np.clip(wood_end + 0.5 - yy, 0, 1)
                * np.clip((171 - luma) / 45, 0, 1)
            )
            alpha *= 1 - contact * (1 - np.maximum(leaves, wood))
    alpha *= fence
    alpha[alpha < 0.055] = 0
    # Discard detached flecks before deriving geometry. Allow one native
    # pixel of discontinuity on a fine twig rather than eroding its tip.
    connected = Image.fromarray(u8((alpha > 0) * 255)).filter(ImageFilter.MaxFilter(3))
    ImageDraw.floodfill(connected, (w // 2, h // 2), 127)
    alpha *= np.asarray(connected) == 127

    # Undo the pale paper mixed into partially covered pixels (straight alpha).
    fg = np.clip(bg + (rgb - bg) / np.maximum(alpha[:, :, None], 0.04), 0, 255)
    if not snow:
        # Borrow colour (not coverage) from the opaque needle immediately
        # inside an edge; the light JPEG chroma fringe is wider than its luma.
        weight = alpha**3 * np.clip((dark - 70) / 55, 0, 1)
        blur = ImageFilter.GaussianBlur(1.15)
        norm = np.asarray(Image.fromarray(u8(weight * 255)).filter(blur)) / 255
        inward = np.asarray(Image.fromarray(u8(fg * weight[:, :, None])).filter(blur))
        inward = inward / np.maximum(norm[:, :, None], 0.02)
        mix = (1 - alpha) * np.clip(norm / 0.20, 0, 1) * 0.8
        fg += (inward - fg) * mix[:, :, None]
        alpha **= 1.12
    # Modest native-pixel acutance, restricted to opaque detail; no ringing
    # from sharpening transparent RGB or painting synthetic outlines.
    detail = rgb - np.asarray(cell.filter(ImageFilter.GaussianBlur(0.85)))
    fg += np.clip(detail * 0.44, -10, 10) * alpha[:, :, None] ** 3
    rgba = Image.fromarray(u8(np.dstack((fg, alpha * 255))))
    solid_y, _ = np.where(alpha > 0.25)
    top, bottom = int(solid_y.min()), int(solid_y.max()) + 1
    # All selected trunks/leading shoots lie on the centre of their column.
    # Resample uniformly; never stretch a photographed crown to fill the width.
    k = (CELL - 2 * PAD) / (bottom - top)
    tree = rgba.crop((0, top, w, bottom)).resize((round(w * k), CELL - 2 * PAD), Image.Resampling.LANCZOS)
    tile = Image.new("RGBA", (CELL, CELL))
    tile.paste(tree, ((CELL - tree.width) // 2, PAD))
    return tile


def describe(tile):
    data = np.asarray(tile)
    solid = data[:, :, 3] >= 128
    radii = np.full(CELL, np.nan)
    for y, row in enumerate(solid):
        x = np.flatnonzero(row)
        if x.size:
            radii[y] = (x[-1] - x[0] + 1) / (2 * CELL)
    # At t=0/1 extend the actual trunk/tip radius across the transparent
    # gutter. Elsewhere t is measured on the square quad, *not* on its bbox.
    valid = np.flatnonzero(np.isfinite(radii))
    radii = np.interp(np.arange(CELL), valid, radii[valid])
    profile = []
    for y in np.linspace(CELL - 1, 0, 17):
        j = round(y)
        band = radii[max(0, j - 4):min(CELL, j + 5)]
        profile.append(round(float(np.median(band)), 4))

    r, g, b = data[:, :, :3].astype(float).transpose(2, 0, 1)
    y = np.arange(CELL)[:, None]
    needles = (data[:, :, 3] > 245) & (y > 0.16 * CELL) & (y < 0.86 * CELL)
    needles &= (g > r + 1) & (g > np.minimum(r, b) + 6) & (r < 158) & (b < 164)
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    low, high = np.percentile(lum[needles], [45, 93])
    exposed = needles & (lum >= low) & (lum <= high)
    # Arithmetic mean of exposed needles in the source sRGB encoding; these
    # are NOT linear shader RGB values or multipliers for the coloured photo.
    tint = (data[:, :, :3][exposed].mean(axis=0) / 255).round(4).tolist()
    # A gentle three-sample filter keeps a single long twig from pushing an
    # ornament ring outwards while preserving the photographed tier structure.
    smoothed = np.convolve(np.pad(profile, 1, mode="edge"), [0.14, 0.72, 0.14], mode="valid")
    smoothed[0] = np.median(radii[valid[-1] - 3:valid[-1]])
    smoothed[-1] = profile[-1]
    return smoothed.round(4).tolist(), tint


def main():
    atlas = Image.new("RGBA", (COLS * CELL, ROWS * CELL))
    catalog = []
    with Image.open(SHEET) as sheet:
        if sheet.size != (2720, 1530):
            raise ValueError(f"Unexpected sheet dimensions: {sheet.size}")
        for i, (row, col, ident, label) in enumerate(MODELS):
            cell = sheet.crop(((col - 1) * 170, ROWS_Y[row - 1], col * 170, ROWS_Y[row])).convert("RGB")
            tile = extract(cell, (row, col))
            profile, tint = describe(tile)
            atlas.paste(tile, (i % COLS * CELL, i // COLS * CELL))
            catalog.append(dict(id=ident, label=label, outdoor=True, interior=(row, col) not in SNOW_LINES, profile=profile, tint=tint))
    dest = ROOT / "src/assets/conifers.webp"
    dest.parent.mkdir(exist_ok=True)
    atlas.save(dest, quality=90, method=6, alpha_quality=100)
    # One line per model keeps schema diffs easy to review.
    models = ",\n".join("    " + json.dumps(m, ensure_ascii=False) for m in catalog)
    (ROOT / "src/tree-catalog.json").write_text(
        f'{{\n  "columns": {COLS},\n  "rows": {ROWS},\n  "models": [\n{models}\n  ]\n}}\n', encoding="utf-8"
    )


if __name__ == "__main__":
    main()
