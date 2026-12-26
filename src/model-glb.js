// Export .glb d'une recette (model-parts.js), sans Blender ni navigateur : un maillage par pièce,
// un nœud par copie, matériaux PBR. Utilisé par l'atelier 3D, les IA et le serveur MCP.
import { Color, Quaternion, Vector3 } from 'three';
import { FINISHES, boxUv, encodePng, finishPixels } from './finishes.js';
import { PART_DEFAULTS, buildPartGeometry, isDoubleSided, partMatrices, validateRecipe } from './model-parts.js';

const FLOAT = 5126, UINT32 = 5125, ARRAY_BUFFER = 34962, ELEMENT_BUFFER = 34963;
const linear = hex => { const c = new Color(hex); return [c.r, c.g, c.b]; }; // Color.set convertit sRGB → linéaire

function material(part, name) {
  const p = { ...PART_DEFAULTS, ...part };
  const data = { name, pbrMetallicRoughness: { baseColorFactor: [...linear(p.color), 1], metallicFactor: p.metalness, roughnessFactor: p.roughness } };
  if (p.emissive !== '#000000' && p.emissiveIntensity > 0) {
    const strength = p.emissiveIntensity;
    data.emissiveFactor = linear(p.emissive).map(v => v * Math.min(strength, 1));
    if (strength > 1) data.extensions = { KHR_materials_emissive_strength: { emissiveStrength: strength } };
  }
  if (isDoubleSided(part)) data.doubleSided = true;
  if (p.opacity < 1) { data.pbrMetallicRoughness.baseColorFactor[3] = p.opacity; data.alphaMode = 'BLEND'; }
  return data;
}

export function recipeToGlb(raw, { textures: library = {} } = {}) {
  const recipe = validateRecipe(raw);
  const json = { asset: { version: '2.0', generator: 'Winterlight' }, scene: 0, scenes: [{ name: recipe.name.fr, nodes: [] }],
    nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [] };
  const chunks = [];
  let length = 0;

  function accessor(array, type, componentType, target, bounds) {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target });
    chunks.push(bytes); length += bytes.length;
    const count = array.length / (type === 'VEC3' ? 3 : type === 'VEC2' ? 2 : 1);
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType, count, type, ...bounds });
    return json.accessors.length - 1;
  }

  // Images d'une matière, écrites une fois et partagées entre les pièces.
  const textures = new Map();
  function texture(bytes, mimeType = 'image/png') {
    const padding = (4 - bytes.length % 4) % 4;
    json.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length });
    chunks.push(bytes, new Uint8Array(padding)); length += bytes.length + padding;
    json.images ??= []; json.textures ??= [];
    json.samplers ??= [{ wrapS: 10497, wrapT: 10497 }];
    json.images.push({ bufferView: json.bufferViews.length - 1, mimeType });
    const source = json.images.length - 1;
    if (mimeType !== 'image/webp') return json.textures.push({ source, sampler: 0 }) - 1;
    return json.textures.push({ sampler: 0, extensions: { EXT_texture_webp: { source } } }) - 1;
  }
  function finished(data, name) {
    let maps = textures.get(name);
    if (!maps) {
      const pixels = finishPixels(name);
      textures.set(name, maps = { color: texture(encodePng(pixels.color)), normal: texture(encodePng(pixels.normal)) });
    }
    data.pbrMetallicRoughness.baseColorTexture = { index: maps.color };
    data.normalTexture = { index: maps.normal };
    return data;
  }

  function photographed(data, name) {
    let maps = textures.get(`photo:${name}`);
    if (!maps) {
      const { color, normal, rough } = library[name];
      textures.set(`photo:${name}`, maps = Object.fromEntries(Object.entries({ color, normal, rough })
        .filter(([, map]) => map).map(([kind, map]) => [kind, texture(map.bytes, map.mime)])));
    }
    const pbr = data.pbrMetallicRoughness;
    pbr.baseColorTexture = { index: maps.color };
    if (maps.normal !== undefined) data.normalTexture = { index: maps.normal };
    // Rugosité : la carte grise sert au canal vert ; le métal reste nul.
    if (maps.rough !== undefined) { pbr.metallicRoughnessTexture = { index: maps.rough }; pbr.metallicFactor = 0; pbr.roughnessFactor = 1; }
    return data;
  }

  recipe.parts.forEach((part, index) => {
    const geometry = buildPartGeometry(part);
    const position = Float32Array.from(geometry.getAttribute('position').array);
    const normal = Float32Array.from(geometry.getAttribute('normal').array);
    const vertices = position.length / 3;
    const indices = Uint32Array.from(geometry.index ? geometry.index.array : { length: vertices }, (v, i) => (geometry.index ? v : i));
    geometry.dispose();
    const photo = part.texture ? library[part.texture] : null;
    const uv = photo ? boxUv(position, normal, photo.size) : part.finish ? boxUv(position, normal, FINISHES[part.finish].size) : null;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < position.length; i++) { min[i % 3] = Math.min(min[i % 3], position[i]); max[i % 3] = Math.max(max[i % 3], position[i]); }
    const name = part.name || `${part.shape}-${index + 1}`;
    const primitive = {
      attributes: { POSITION: accessor(position, 'VEC3', FLOAT, ARRAY_BUFFER, { min, max }), NORMAL: accessor(normal, 'VEC3', FLOAT, ARRAY_BUFFER) },
      indices: accessor(indices, 'SCALAR', UINT32, ELEMENT_BUFFER),
      material: json.materials.push(photo ? photographed(material(part, name), part.texture)
        : part.finish ? finished(material(part, name), part.finish) : material(part, name)) - 1
    };
    if (uv) primitive.attributes.TEXCOORD_0 = accessor(uv, 'VEC2', FLOAT, ARRAY_BUFFER);
    const mesh = json.meshes.push({ name, primitives: [primitive] }) - 1;
    partMatrices(part).forEach((matrix, copy) => {
      const translation = new Vector3(), rotation = new Quaternion(), scale = new Vector3();
      matrix.decompose(translation, rotation, scale);
      json.scenes[0].nodes.push(json.nodes.push({
        name: part.repeat ? `${name}-${copy + 1}` : name, mesh, translation: translation.toArray(), rotation: rotation.toArray()
      }) - 1);
    });
  });
  const used = [...(json.materials.some(m => m.extensions) ? ['KHR_materials_emissive_strength'] : []),
    ...(json.textures?.some(t => t.extensions) ? ['EXT_texture_webp'] : [])];
  if (used.length) json.extensionsUsed = used;
  json.buffers.push({ byteLength: length });

  const pad = (size, rest = size % 4) => (rest ? 4 - rest : 0);
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = text.length + pad(text.length), binLength = length + pad(length);
  const out = new Uint8Array(12 + 8 + jsonLength + 8 + binLength);
  const view = new DataView(out.buffer);
  const header = (offset, ...values) => values.forEach((v, i) => view.setUint32(offset + i * 4, v, true));
  header(0, 0x46546c67, 2, out.length);
  header(12, jsonLength, 0x4e4f534a);
  out.fill(0x20, 20, 20 + jsonLength);
  out.set(text, 20);
  header(20 + jsonLength, binLength, 0x004e4942);
  let offset = 28 + jsonLength;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}
