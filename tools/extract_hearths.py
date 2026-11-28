"""Rebuild src/assets/hearths.webp from the repository contact sheet (Pillow)."""
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
SHEET = ROOT / "image_composant/Gemini_Generated_Image_jrrr20jrrr20jrrr.jpeg"
# Row, column, then clean crops for a jamb, lintel and shelf. Exclude the
# photographed flames, fuel, accessories and backdrop: they are separate in 3D.
MODELS = [
    (0, 0, (156, 112, 188, 183), (39, 109, 188, 147), (27, 95, 198, 104)),
    (0, 1, (37, 122, 64, 220), (39, 120, 189, 147), (43, 109, 181, 115)),
    (0, 2, (36, 124, 54, 227), (37, 100, 189, 122), (34, 96, 193, 102)),
    (0, 3, (40, 144, 58, 223), (42, 116, 182, 139), (49, 112, 180, 117)),
    (1, 5, (35, 95, 53, 222), (57, 97, 171, 116), (35, 87, 190, 94)),
    (1, 6, (33, 86, 54, 144), (61, 81, 163, 106), (29, 80, 190, 86)),
    (2, 2, (39, 96, 54, 190), (53, 93, 165, 115), (32, 87, 186, 92)),
    (4, 6, (172, 124, 188, 226), (62, 94, 163, 119), (36, 92, 189, 97)),
]


def main():
    sheet = Image.open(SHEET).convert("RGB")
    atlas = Image.new("RGB", (1024, 512))
    references = Image.new("RGB", (4*112, 2*128))
    for i, (row, col, *crops) in enumerate(MODELS):
        x, y = round(col * sheet.width / 12), round(row * sheet.height / 6)
        reference = sheet.crop((x,y,x+226,y+254)).resize((112,128), Image.Resampling.LANCZOS)
        references.paste(reference, (i%4*112,i//4*128))
        for box, (u, v, w, h) in zip(crops, [(0, 0, 64, 256), (64, 0, 192, 192), (64, 192, 192, 64)]):
            part = sheet.crop((x+box[0], y+box[1], x+box[2], y+box[3]))
            part = part.resize((w-4, h-4), Image.Resampling.LANCZOS)
            # A gutter keeps the neighbouring architectural parts out of the filter.
            part = ImageOps.pad(part, (w, h), method=Image.Resampling.BICUBIC,
                                color=part.resize((1, 1)).getpixel((0, 0)))
            atlas.paste(part, (i % 4 * 256 + u, i // 4 * 256 + v))
    atlas.save(ROOT / "src/assets/hearths.webp", quality=94, method=6)
    references.save(ROOT / "src/assets/hearth-references.webp", quality=86, method=6)


if __name__ == "__main__":
    main()
