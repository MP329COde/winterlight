// Maillages texturés vers GLB, sans Blender : identique sur tous les systèmes. Chaque pièce est un prisme
// dont la face avant est le contour vu sur la photo (triangulé sur ce contour). Module pur.
import { ShapeUtils, Vector2 } from 'three';
import { forgePng } from './texture-forge.js';

// Motif → [matière photographique, sens] ; le toit à joints et les enduits fins restent calculés.
const PHOTO = { boards: ['siding', ''], planks: ['planks', ''], floor: ['parquet', ''], stone: ['stone', ''], snow: ['snow', ''] };

export function meshesToGlb({ meshes, textures }) {
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [], images: [], textures: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }] };
  const chunks = [];
  let length = 0;
  const view = (bytes, target) => {
    const pad = (4 - bytes.length % 4) % 4;
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(bytes); if (pad) chunks.push(new Uint8Array(pad));
    length += bytes.length + pad;
    return json.bufferViews.length - 1;
  };
  const accessor = (array, type, size, bounds) => {
    json.accessors.push({ bufferView: view(new Uint8Array(array.buffer), 34962), componentType: 5126, count: array.length / size, type, ...bounds });
    return json.accessors.length - 1;
  };
  const image = bytes => { json.images.push({ bufferView: view(bytes), mimeType: 'image/png' }); json.textures.push({ source: json.images.length - 1, sampler: 0 }); return json.textures.length - 1; };
  const materials = new Map(Object.entries(textures).map(([key, { kind, color, count }]) => {
    const png = forgePng(kind, color, { count, seed: key.length });
    // Le moteur remplace ces matériaux par ses photos Poly Haven ; le motif calculé reste pour les autres lecteurs.
    const photo = PHOTO[kind] ? `pbr:${PHOTO[kind][0]}:${color}${PHOTO[kind][1]}` : key;
    json.materials.push({ name: photo, doubleSided: true, normalTexture: { index: image(png.normal) },
      pbrMetallicRoughness: { baseColorTexture: { index: image(png.color) }, metallicFactor: kind === 'metal' ? .5 : 0, roughnessFactor: kind === 'metal' ? .5 : .85 } });
    return [key, json.materials.length - 1];
  }));
  for (const mesh of meshes) {
    const count = mesh.front.length, triangles = ShapeUtils.triangulateShape(mesh.front.map(p => new Vector2(p[0], p[1])), []);
    const faces = [...triangles, ...triangles.map(([a, b, c]) => [a + count, c + count, b + count]),
      ...mesh.front.flatMap((p, i) => { const j = (i + 1) % count; return [[i, j, j + count], [i, j + count, i + count]]; })];
    const position = new Float32Array(faces.length * 9), normal = new Float32Array(faces.length * 9), uv = new Float32Array(faces.length * 6);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    faces.forEach((face, f) => {
      const [a, b, c] = face.map(i => mesh.verts[i]), u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], size = Math.hypot(...n) || 1;
      face.forEach((index, k) => {
        mesh.verts[index].forEach((v, i) => { position[f * 9 + k * 3 + i] = v; normal[f * 9 + k * 3 + i] = n[i] / size; min[i] = Math.min(min[i], Math.fround(v)); max[i] = Math.max(max[i], Math.fround(v)); });
        uv.set([mesh.uvs[index][0], -mesh.uvs[index][1]], f * 6 + k * 2);
      });
    });
    json.meshes.push({ name: mesh.name, primitives: [{ attributes: { POSITION: accessor(position, 'VEC3', 3, { min, max }), NORMAL: accessor(normal, 'VEC3', 3), TEXCOORD_0: accessor(uv, 'VEC2', 2) }, material: materials.get(mesh.material) }] });
    json.scenes[0].nodes.push(json.nodes.push({ name: mesh.name, mesh: json.meshes.length - 1 }) - 1);
  }
  json.buffers.push({ byteLength: length });
  const text = new TextEncoder().encode(JSON.stringify(json)), jsonLength = text.length + (4 - text.length % 4) % 4;
  const out = new Uint8Array(28 + jsonLength + length), header = new DataView(out.buffer);
  const set = (offset, ...values) => values.forEach((v, i) => header.setUint32(offset + i * 4, v, true));
  set(0, 0x46546c67, 2, out.length); set(12, jsonLength, 0x4e4f534a);
  out.fill(0x20, 20, 20 + jsonLength); out.set(text, 20);
  set(20 + jsonLength, length, 0x004e4942);
  let offset = 28 + jsonLength;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}
