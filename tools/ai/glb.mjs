// Lecture, assemblage et retouche de fichiers .glb : de quoi rendre autonome un glTF téléchargé
// (un seul fichier) et adapter un modèle existant (couleur, teinte, dimensions) sans Blender.
import { Box3, Color, Matrix4, Quaternion, Vector3 } from 'three';

const JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const align = size => (4 - (size % 4)) % 4;
const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };

export function parseGlb(bytes) {
  const data = Buffer.from(bytes);
  if (data.length < 20 || data.readUInt32LE(0) !== 0x46546c67 || data.readUInt32LE(16) !== JSON_CHUNK) fail('glTF binaire invalide.');
  const length = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + length).toString('utf8'));
  const rest = 20 + length;
  const bin = data.length >= rest + 8 && data.readUInt32LE(rest + 4) === BIN_CHUNK
    ? data.subarray(rest + 8, rest + 8 + data.readUInt32LE(rest)) : Buffer.alloc(0);
  return { json, bin };
}

export function writeGlb(json, bin) {
  const text = Buffer.from(JSON.stringify(json));
  const head = Buffer.concat([text, Buffer.alloc(align(text.length), 0x20)]);
  const body = Buffer.concat([bin, Buffer.alloc(align(bin.length))]);
  const out = Buffer.alloc(12 + 8 + head.length + (body.length ? 8 + body.length : 0));
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(head.length, 12); out.writeUInt32LE(JSON_CHUNK, 16);
  head.copy(out, 20);
  if (body.length) {
    out.writeUInt32LE(body.length, 20 + head.length); out.writeUInt32LE(BIN_CHUNK, 24 + head.length);
    body.copy(out, 28 + head.length);
  }
  return out;
}

// glTF et ses fichiers voisins (uri → octets) réunis en un seul .glb.
export function packGltf(source, files) {
  const json = structuredClone(source);
  const chunks = [], offsets = [];
  let length = 0;
  const append = bytes => {
    const offset = length, padding = align(bytes.length);
    chunks.push(Buffer.from(bytes), Buffer.alloc(padding));
    length += bytes.length + padding;
    return offset;
  };
  const get = uri => files.get(uri) ?? files.get(decodeURIComponent(uri)) ?? fail(`Fichier manquant dans le modèle : ${uri}.`);
  for (const buffer of json.buffers ?? []) offsets.push(append(get(buffer.uri)));
  for (const view of json.bufferViews ?? []) { view.byteOffset = (view.byteOffset ?? 0) + offsets[view.buffer]; view.buffer = 0; }
  json.bufferViews ??= [];
  for (const image of json.images ?? []) {
    if (!image.uri) continue;
    const bytes = get(image.uri);
    image.mimeType = /\.png$/i.test(image.uri) ? 'image/png' : 'image/jpeg';
    image.bufferView = json.bufferViews.push({ buffer: 0, byteOffset: append(bytes), byteLength: bytes.length }) - 1;
    delete image.uri;
  }
  json.buffers = [{ byteLength: length }];
  return writeGlb(json, Buffer.concat(chunks));
}

function nodeMatrix(node) {
  if (node.matrix) return new Matrix4().fromArray(node.matrix);
  return new Matrix4().compose(new Vector3(...(node.translation ?? [0, 0, 0])), new Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new Vector3(...(node.scale ?? [1, 1, 1])));
}

// Dimensions réelles (m) du modèle, à partir des bornes des accesseurs.
export function glbBounds(json) {
  const box = new Box3(), point = new Vector3();
  const visit = (index, parent) => {
    const node = json.nodes[index], matrix = parent.clone().multiply(nodeMatrix(node));
    for (const primitive of json.meshes?.[node.mesh]?.primitives ?? []) {
      const { min, max } = json.accessors[primitive.attributes.POSITION] ?? {};
      if (!min || !max) continue;
      for (let corner = 0; corner < 8; corner++) {
        box.expandByPoint(point.set(corner & 1 ? max[0] : min[0], corner & 2 ? max[1] : min[1], corner & 4 ? max[2] : min[2]).applyMatrix4(matrix));
      }
    }
    for (const child of node.children ?? []) visit(child, matrix);
  };
  for (const index of json.scenes?.[json.scene ?? 0]?.nodes ?? []) visit(index, new Matrix4());
  if (box.isEmpty()) return { size: [0, 0, 0], min: [0, 0, 0] };
  const round = v => Math.round(v * 1000) / 1000;
  return { size: box.getSize(new Vector3()).toArray().map(round), min: box.min.toArray().map(round) };
}

export function glbInfo(bytes) {
  const { json } = parseGlb(bytes);
  return { size: glbBounds(json).size, materials: (json.materials ?? []).map((item, i) => item.name || `materiau-${i}`) };
}

const linear = hex => {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) fail(`Couleur #rrggbb attendue, reçu « ${hex} ».`);
  const color = new Color(hex);
  return [color.r, color.g, color.b];
};

// changes : color (remplace la couleur et sa texture, le relief reste), tint (multiplie la texture),
// roughness, metalness, materials (mots des noms de matériaux visés), size [l,h,p] ou height (m).
export function adaptGlb(bytes, changes = {}) {
  const { json, bin } = parseGlb(bytes);
  const wanted = [changes.materials ?? []].flat().map(item => String(item).toLowerCase()).filter(Boolean);
  if (changes.color || changes.tint || changes.roughness !== undefined || changes.metalness !== undefined) {
    let touched = 0;
    for (const material of json.materials ?? []) {
      if (wanted.length && !wanted.some(word => (material.name ?? '').toLowerCase().includes(word))) continue;
      const pbr = material.pbrMetallicRoughness ??= {};
      const alpha = pbr.baseColorFactor?.[3] ?? 1;
      if (changes.color) { pbr.baseColorFactor = [...linear(changes.color), alpha]; delete pbr.baseColorTexture; }
      else if (changes.tint) pbr.baseColorFactor = [...linear(changes.tint).map((v, i) => v * (pbr.baseColorFactor?.[i] ?? 1)), alpha];
      // La texture de rugosité serait multipliée : elle est retirée quand une valeur est imposée.
      if (changes.roughness !== undefined) { pbr.roughnessFactor = Number(changes.roughness); delete pbr.metallicRoughnessTexture; }
      if (changes.metalness !== undefined) pbr.metallicFactor = Number(changes.metalness);
      touched++;
    }
    if (!touched) fail(`Aucun matériau ne correspond (matériaux : ${(json.materials ?? []).map(m => m.name).join(', ') || 'aucun'}).`);
  }
  if (changes.size || changes.height) {
    const current = glbBounds(json).size;
    let factors;
    if (changes.size) {
      if (!Array.isArray(changes.size) || changes.size.length !== 3 || changes.size.some(v => !(Number(v) > 0))) fail('size : [largeur, hauteur, profondeur] en mètres.');
      factors = changes.size.map((v, i) => (current[i] ? Number(v) / current[i] : 1));
    } else {
      if (!(Number(changes.height) > 0) || !current[1]) fail('height : hauteur en mètres, positive.');
      factors = Array(3).fill(Number(changes.height) / current[1]);
    }
    const scene = json.scenes[json.scene ?? 0];
    scene.nodes = [json.nodes.push({ name: 'adaptation', scale: factors, children: scene.nodes }) - 1];
  }
  return writeGlb(json, bin);
}
