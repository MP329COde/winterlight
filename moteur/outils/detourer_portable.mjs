// Détourage portable : Grounding DINO (détection) + SAM 2.1 (masques), via @huggingface/transformers.
// Usage : node detourer_portable.mjs <photo> <mots.json> <dossier labo>
// Le dossier labo doit contenir js/node_modules (transformers) et models/hf (cache des modèles).
// Sortie standard : une ligne JSON par mot. Les informations vont sur stderr.

import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import fs from 'node:fs';

const [, , photo, motsFile, labo] = process.argv;
if (!photo || !motsFile || !labo) {
  console.error('usage : node detourer_portable.mjs <photo> <mots.json> <dossier labo>');
  process.exit(1);
}

const T = await import(pathToFileURL(join(labo, 'js/node_modules/@huggingface/transformers/dist/transformers.node.mjs')).href);
const { env, pipeline, AutoProcessor, Sam2Model, RawImage } = T;
env.cacheDir = join(labo, 'models/hf');
env.allowRemoteModels = false;

// { mots, zoom } ou un simple tableau de mots. Les mots de « zoom » sont aussi cherchés dans deux vues rapprochées.
const demande = JSON.parse(fs.readFileSync(motsFile, 'utf8'));
const mots = Array.isArray(demande) ? demande : demande.mots, zoom = new Set(Array.isArray(demande) ? [] : demande.zoom);
const sortie = o => process.stdout.write(JSON.stringify(o) + '\n');
const info = (...a) => console.error(...a);

const image = await RawImage.read(photo);
const W = image.width, H = image.height;
sortie({ taille: [W, H], outil: 'Grounding DINO + SAM 2.1' });

info('chargement des modèles');
const detect = await pipeline('zero-shot-object-detection', 'onnx-community/grounding-dino-tiny-ONNX', { dtype: 'fp32', device: 'cpu' });
const id = 'onnx-community/sam2.1-hiera-small-ONNX';
const sam = await Sam2Model.from_pretrained(id, { dtype: 'fp32', device: 'cpu' });
const proc = await AutoProcessor.from_pretrained(id);

// Géométrie des cadres
const aire = b => Math.max(0, b.xmax - b.xmin) * Math.max(0, b.ymax - b.ymin);
const iou = (a, b) => {
  const i = aire({ xmin: Math.max(a.xmin, b.xmin), ymin: Math.max(a.ymin, b.ymin), xmax: Math.min(a.xmax, b.xmax), ymax: Math.min(a.ymax, b.ymax) });
  return i / (aire(a) + aire(b) - i || 1);
};

// Deux moitiés qui se recouvrent, dans le sens du grand côté.
const large = W >= H, pas = Math.round((large ? W : H) * .42), cote = (large ? W : H) - pas;
const vues = Math.min(large ? cote : W, large ? H : cote) < 200 ? [] : [0, pas].map(p => large ? [p, 0, p + cote, H] : [0, p, W, p + cote]);
const decoupes = await Promise.all(vues.map(([x0, y0, x1, y1]) => image.clone().crop([x0, y0, x1 - 1, y1 - 1])));

// Un mot par question : groupés, un libellé fort (« sofa ») efface les autres.
async function detecter(mot) {
  const requete = [`${mot}.`], options = { threshold: .27 };
  const trouves = (await detect(image, requete, options)).flat();
  if (zoom.has(mot)) for (const [i, [x0, y0, x1, y1]] of vues.entries()) for (const d of (await detect(decoupes[i], requete, options)).flat()) {
    const b = { xmin: d.box.xmin + x0, ymin: d.box.ymin + y0, xmax: d.box.xmax + x0, ymax: d.box.ymax + y0 };
    // Coupé par le bord de la vue : laissé à la vue entière.
    if ((x0 > 0 && b.xmin < x0 + 4) || (y0 > 0 && b.ymin < y0 + 4) || (x1 < W && b.xmax > x1 - 4) || (y1 < H && b.ymax > y1 - 4)) continue;
    trouves.push({ ...d, box: b });
  }
  return trouves;
}

let emb = null; // encodage SAM de l'image, calculé une seule fois

for (const mot of mots) {
  const groupe = [mot], parMot = new Map([[mot, await detecter(mot)]]);

  // Filtrage par mot : IoU > .7 avec un cadre gardé, et cadre couvrant plus de 97 % de l'image
  const retenus = [];
  for (const m of groupe) {
    const garde = [];
    for (const d of parMot.get(m).sort((a, b) => b.score - a.score)) {
      if (aire(d.box) > .97 * W * H) continue;
      if (garde.some(o => iou(o.box, d.box) > .7)) continue;
      garde.push(d);
    }
    for (const d of garde) retenus.push({ mot: m, det: d });
  }

  const elements = new Map(groupe.map(m => [m, []]));
  if (retenus.length) {
    const boites = retenus.map(({ det: d }) => [d.box.xmin, d.box.ymin, d.box.xmax, d.box.ymax]);
    const inputs = await proc(image, { input_boxes: [boites] });
    if (!emb) emb = await sam.get_image_embeddings(inputs);
    const coords = inputs.input_boxes.data, Ctor = inputs.input_boxes.constructor;

    // Un décodage par cadre (le décodeur exporté n'accepte qu'un objet à la fois)
    for (let k = 0; k < retenus.length; k++) {
      const out = await sam({ ...emb, original_sizes: inputs.original_sizes, input_boxes: new Ctor('float32', coords.slice(4 * k, 4 * k + 4), [1, 1, 4]) });
      const masques = await proc.post_process_masks(out.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes);
      const [, C, MH, MW] = masques[0].dims;
      if (MH !== H || MW !== W) info(`attention : masque ${MW}x${MH} au lieu de ${W}x${H}`);
      const sc = out.iou_scores.data;
      let best = 0;
      for (let c = 1; c < C; c++) if (sc[c] > sc[best]) best = c;
      const m = masques[0].data.subarray(best * MH * MW, (best + 1) * MH * MW);

      // Plages de pixels allumés : [début, longueur, ...]
      const plages = [];
      const n = MH * MW;
      for (let i = 0; i < n;) {
        if (m[i]) {
          let j = i;
          while (j < n && m[j]) j++;
          plages.push(i, j - i);
          i = j;
        } else i++;
      }

      const d = retenus[k].det;
      const boite = [d.box.xmin, d.box.ymin, d.box.xmax, d.box.ymax]
        .map(Math.round)
        .map((v, i) => Math.min(Math.max(v, 0), i % 2 ? H : W));
      elements.get(retenus[k].mot).push({ score: +d.score.toFixed(2), boite, plages });
    }
  }

  sortie({ mot, vue: [0, 0, W, H], elements: elements.get(mot) });
}
