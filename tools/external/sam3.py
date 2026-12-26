# Détecteur facultatif : SAM 3 (MLX, Apple Silicon). Lit une photo, écrit en JSON, pour chaque mot, les
# masques trouvés : cadre, contour, teinte moyenne et fil moyen (coordonnées image 0..1000).
# Usage : python -I sam3.py photo poids mot...
import json
import sys

import cv2
import numpy as np
from mlx_vlm.models.sam3.generate import Sam3Predictor
from mlx_vlm.models.sam3.processing_sam3 import Sam3Processor
from mlx_vlm.utils import get_model_path, load_model
from PIL import Image

photo, weights, prompts = sys.argv[1], sys.argv[2], sys.argv[3:]
path = get_model_path(weights)
predictor = Sam3Predictor(load_model(path), Sam3Processor.from_pretrained(str(path)), score_threshold=0.35)
image = Image.open(photo).convert("RGB")
pixels = np.array(image)
H, W = pixels.shape[:2]


def at(x, y):
    return [round(float(x) / W * 1000), round(float(y) / H * 1000)]


found = {}
for prompt in prompts:
    result = predictor.predict(image, text_prompt=prompt)
    items = []
    for i in range(len(result.scores)):
        mask = np.array(result.masks[i])
        if mask.shape != (H, W):
            mask = np.array(Image.fromarray(mask.astype(np.float32)).resize((W, H)))
        mask = (mask > 0).astype(np.uint8)
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            continue
        outer = max(contours, key=cv2.contourArea)
        polygon = cv2.approxPolyDP(outer, 0.006 * cv2.arcLength(outer, True), True)[:, 0, :]
        ys, xs = np.nonzero(mask)
        # Fil moyen de chaque morceau : un seul trait à travers des morceaux séparés zigzaguait.
        lines = []
        count, labels = cv2.connectedComponents(mask)
        for part in range(1, count):
            py, px = np.nonzero(labels == part)
            wide, tall = px.max() - px.min(), py.max() - py.min()
            if max(wide, tall) < 0.05 * W:
                continue
            # Un morceau dressé (guirlande enroulée sur un poteau) se lit de haut en bas, sinon il zigzague.
            if tall > wide * 1.3:
                lines.append([at(np.median(px[np.abs(py - y) <= 3]), y) for y in np.linspace(py.min(), py.max(), 8).astype(int) if np.any(np.abs(py - y) <= 3)])
            else:
                lines.append([at(x, np.median(py[np.abs(px - x) <= 3])) for x in np.linspace(px.min(), px.max(), 8).astype(int) if np.any(np.abs(px - x) <= 3)])
        color = np.median(pixels[ys, xs], axis=0).astype(int)
        x0, y0, x1, y1 = [float(v) for v in result.boxes[i]]
        items.append({
            "score": round(float(result.scores[i]), 2),
            "box": at(x0, y0) + at(x1, y1),
            "polygon": [at(x, y) for x, y in polygon],
            "lines": lines,
            "color": "#%02x%02x%02x" % tuple(color),
        })
    found[prompt] = items
    print(f"{prompt} : {len(items)}", file=sys.stderr, flush=True)
print("SAM3 " + json.dumps(found))
