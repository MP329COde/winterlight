# Détourage par SAM 3 (MLX, Mac Apple Silicon ; modèle installé à part, licence SAM de Meta).
# Usage : python -I detourer_sam3.py photo mots.json dossier-des-poids
# mots.json : {"mots": [...], "zoom": [...]} ; les mots de "zoom" sont aussi cherchés dans des vues rapprochées.
# Sortie : une ligne JSON par mot et par vue, dès qu'elle est prête (même forme que detourer_portable.mjs).
import json
import sys

import numpy as np
from mlx_vlm.models.sam3.generate import DetectionResult, Sam3Predictor, _get_backbone_features, _get_det_features, _resize_masks, nms
from mlx_vlm.models.sam3.processing_sam3 import Sam3Processor
from mlx_vlm.utils import get_model_path, load_model
from PIL import Image
import mlx.core as mx

SEUIL = 0.35
photo, demande, poids = sys.argv[1], json.load(open(sys.argv[2])), sys.argv[3]
chemin = get_model_path(poids)
lecteur = Sam3Predictor(load_model(chemin), Sam3Processor.from_pretrained(str(chemin)), score_threshold=SEUIL)
image = Image.open(photo).convert("RGB")
L, H = image.size


def dire(objet):
    print(json.dumps(objet, separators=(",", ":")), flush=True)


def plages(masque):
    # Pixels allumés, ligne par ligne : début et longueur de chaque suite.
    plat = np.concatenate([[0], masque.reshape(-1).astype(np.int8), [0]])
    bords = np.flatnonzero(np.diff(plat))
    debuts, fins = bords[::2], bords[1::2]
    return np.stack([debuts, fins - debuts], axis=1).reshape(-1).tolist()


def detecter(traits, mot, largeur, hauteur):
    # Comme _detect_with_backbone de mlx_vlm, pour un seul mot, à deux économies près : les traits de la vue
    # (traits) sont préparés une fois pour tous les mots, et les masques, partie coûteuse, ne sont calculés
    # que si une détection passe le seuil (la plupart des mots ne trouvent rien, surtout en vue rapprochée).
    det = lecteur.model.detector_model
    src, pos, fpn, forme = traits
    texte, attention = lecteur._get_input_embeddings(mot)
    code = det.detr_encoder(src, pos, texte, attention)
    mx.eval(code)
    hs, boites_ref, presence = det.detr_decoder(vision_features=code, inputs_embeds=texte, vision_pos_encoding=pos, text_mask=attention, spatial_shape=forme)
    b = boites_ref[-1]
    cx, cy, w, h = b[..., 0], b[..., 1], b[..., 2], b[..., 3]
    boites = mx.stack([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], axis=-1)
    logits = det.dot_product_scoring(hs, texte, attention)[-1].squeeze(-1)
    scores = mx.sigmoid(logits[0].squeeze())
    if presence[-1] is not None:
        scores = scores * mx.sigmoid(presence[-1][0])
    boites = boites[0] * mx.array([largeur, hauteur, largeur, hauteur], dtype=boites.dtype)
    boites = mx.clip(boites, 0, max(hauteur, largeur))
    mx.eval(scores, boites)
    scores = np.array(scores)
    garde = scores > SEUIL
    if not garde.any():
        return DetectionResult(boxes=np.zeros((0, 4)), masks=np.zeros((0, hauteur, largeur), dtype=np.uint8), scores=np.zeros((0,)))
    sortie = det.mask_decoder(hs[-1], list(fpn), encoder_hidden_states=code, prompt_features=texte, prompt_mask=attention)
    mx.eval(sortie["pred_masks"])
    masques = np.array(sortie["pred_masks"][0])[garde]
    masques = (_resize_masks(masques, (hauteur, largeur)) > 0).astype(np.uint8)
    return nms(DetectionResult(boxes=np.array(boites)[garde], masks=masques, scores=scores[garde]))


def chercher(vue, mots, cadre):
    x0, y0, x1, y1 = cadre
    entree = mx.array(lecteur.processor.preprocess_image(vue)["pixel_values"])
    traits = _get_det_features(lecteur.model, _get_backbone_features(lecteur.model, entree))
    for mot in mots:
        r = detecter(traits, mot, *vue.size)
        elements = []
        for k in range(len(r.scores)):
            bx0, by0, bx1, by1 = [float(v) for v in r.boxes[k]]
            # Vue rapprochée : un objet coupé par le bord de la vue est laissé à la vue entière ou voisine.
            if (x0 > 0 and bx0 < 4) or (y0 > 0 and by0 < 4) or (x1 < L and bx1 > vue.width - 4) or (y1 < H and by1 > vue.height - 4):
                continue
            entier = np.zeros((H, L), dtype=np.uint8)
            entier[y0:y1, x0:x1] = np.asarray(r.masks[k])[: y1 - y0, : x1 - x0]
            if not entier.any():
                continue
            elements.append({"score": round(float(r.scores[k]), 3), "boite": [round(bx0 + x0, 1), round(by0 + y0, 1), round(bx1 + x0, 1), round(by1 + y0, 1)], "plages": plages(entier)})
        dire({"mot": mot, "vue": list(cadre), "elements": elements})


dire({"taille": [L, H], "outil": "SAM 3"})
chercher(image, demande["mots"], (0, 0, L, H))
if demande.get("zoom"):
    # Six vues à moitié recouvertes sur le grand côté, trois sur un format presque carré ou plus.
    nx, ny = (3, 2) if L >= H else (2, 3)
    l, h = round(L / (nx * 0.5 + 0.5)), round(H / (ny * 0.5 + 0.5))
    if min(l, h) >= 200:
        for j in range(ny):
            for i in range(nx):
                x, y = round(i * (L - l) / (nx - 1)), round(j * (H - h) / (ny - 1))
                chercher(image.crop((x, y, x + l, y + h)), demande["zoom"], (x, y, x + l, y + h))
