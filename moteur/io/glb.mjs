// Export glTF 2.0 binaire (.glb) à partir d'objets triangulés (positions globales).

const MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

// Couleur sRGB 0-255 vers linéaire 0-1.
const versLineaire = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

// Normale unitaire d'un triangle (+Z si dégénéré).
function normale([a, b, c]) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n);
  return l > 0 ? n.map((x) => x / l) : [0, 0, 1];
}

// Normales lissées : autour d'un même point, les faces presque alignées partagent leur lumière ; au-delà de l'angle, l'arête reste vive.
// Chaque face pèse son aire. Renvoie, par triangle, trois normales.
export function lisser(triangles, angle = 42) {
  const seuil = Math.cos((angle * Math.PI) / 180), faces = triangles.map((t) => normale(t)), autour = new Map();
  const cle = (p) => `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)}`;
  const aires = triangles.map(([a, b, c]) => { const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]); return Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]); });
  const cles = triangles.map((t, i) => t.map((p) => { const c = cle(p), l = autour.get(c); if (l) l.push(i); else autour.set(c, [i]); return c; }));
  return triangles.map((t, i) => cles[i].map((c) => {
    const n = [0, 0, 0], f = faces[i], l = autour.get(c); if (l.length > 48) return f; // éventail de feuillage : rien à lisser
    for (const j of l) { const g = faces[j]; if (f[0] * g[0] + f[1] * g[1] + f[2] * g[2] >= seuil) for (let k = 0; k < 3; k++) n[k] += g[k] * aires[j]; }
    const m = Math.hypot(...n); return m > 0 ? n.map((v) => v / m) : f;
  }));
}

// Chunk glTF : longueur, type, données alignées sur 4 octets.
function morceau(type, donnees) {
  const h = Buffer.alloc(8);
  h.writeUInt32LE(donnees.length, 0);
  h.writeUInt32LE(type, 4);
  return Buffer.concat([h, donnees]);
}

export function versGlb(objets) {
  const json = { asset: { version: '2.0' }, scenes: [{ nodes: [] }], scene: 0, nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [] };
  const binaires = [];
  const materiaux = new Map();
  const indexNode = new Map(objets.map((o, i) => [o.id, i]));
  let taille = 0;

  // Ajoute un bufferView (Float32Array, donc multiple de 4 octets).
  const ajouter = (flottants) => {
    const buf = Buffer.from(flottants.buffer);
    json.bufferViews.push({ buffer: 0, byteOffset: taille, byteLength: buf.length });
    binaires.push(buf);
    taille += buf.length;
    return json.bufferViews.length - 1;
  };
  const accesseur = (flottants, min, max, n = 3) => {
    json.accessors.push({ bufferView: ajouter(flottants), byteOffset: 0, componentType: 5126, count: flottants.length / n, type: `VEC${n}`, ...(min ? { min, max } : {}) });
    return json.accessors.length - 1;
  };
  // Image JPEG embarquée, rangée une seule fois.
  const images = new Map(), texture = (octets) => {
    if (!images.has(octets)) {
      const plein = Buffer.concat([octets, Buffer.alloc((4 - octets.length % 4) % 4)]);
      json.bufferViews.push({ buffer: 0, byteOffset: taille, byteLength: octets.length }); binaires.push(plein); taille += plein.length;
      json.images ??= []; json.textures ??= []; json.samplers ??= [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
      json.images.push({ bufferView: json.bufferViews.length - 1, mimeType: 'image/jpeg' }); json.textures.push({ source: json.images.length - 1, sampler: 0 }); images.set(octets, json.textures.length - 1);
    }
    return { index: images.get(octets) };
  };
  const extension = (nom) => { json.extensionsUsed ??= []; if (!json.extensionsUsed.includes(nom)) json.extensionsUsed.push(nom); };
  // Matière recréée d'après la photo : la couleur est dans l'image, déjà à la teinte de l'objet.
  const habits = new Map(), habit = (p) => {
    if (habits.has(p.images)) return habits.get(p.images);
    // Le ciel n'est éclairé par rien : il montre sa couleur telle quelle.
    if (p.images.lueur) { json.materials.push({ pbrMetallicRoughness: { baseColorTexture: texture(p.images.lueur), metallicFactor: 0, roughnessFactor: 1 }, extensions: { KHR_materials_unlit: {} }, doubleSided: true }); extension('KHR_materials_unlit'); habits.set(p.images, json.materials.length - 1); return json.materials.length - 1; }
    const { couleur, normale, orm, velours, sansReflet } = p.images;
    const m = { pbrMetallicRoughness: { baseColorTexture: texture(couleur), metallicRoughnessTexture: texture(orm), metallicFactor: p.metal ?? 0, roughnessFactor: 1 }, normalTexture: texture(normale), occlusionTexture: texture(orm), doubleSided: true };
    if (velours) { m.extensions = { KHR_materials_sheen: { sheenColorFactor: p.couleur.map((v) => (.5 * versLineaire(v) + .3) * velours), sheenRoughnessFactor: .5 } }; extension('KHR_materials_sheen'); }
    if (sansReflet) { m.extensions = { ...m.extensions, KHR_materials_specular: { specularFactor: 0 } }; extension('KHR_materials_specular'); }
    json.materials.push(m); habits.set(p.images, json.materials.length - 1); return json.materials.length - 1;
  };
  // Matériau PBR dédupliqué selon ses paramètres.
  const materiau = (p) => {
    const emission = p.emission ?? 0;
    const op = p.opacite ?? 1;
    const cle = JSON.stringify([p.couleur, emission, p.rugosite ?? 0.5, p.metal ?? 0, op, !!p.fondu]);
    if (!materiaux.has(cle)) {
      const lin = p.couleur.map(versLineaire);
      const m = { pbrMetallicRoughness: { baseColorFactor: [...lin, op], metallicFactor: p.metal ?? 0, roughnessFactor: p.rugosite ?? 0.5 }, emissiveFactor: lin.map((x) => x * emission), doubleSided: true };
      if (op < 1 || p.fondu) m.alphaMode = 'BLEND';
      json.materials.push(m);
      materiaux.set(cle, json.materials.length - 1);
    }
    return materiaux.get(cle);
  };

  for (const o of objets) {
    const node = { name: o.id, extras: { type: o.type } };
    const primitives = [];
    for (const piece of o.pieces ?? []) {
      const tris = piece.triangles ?? [];
      if (!tris.length) continue;
      const lisses = piece.normales ?? lisser(tris);
      const pos = new Float32Array(tris.length * 9);
      const nor = new Float32Array(tris.length * 9);
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      tris.forEach((t, k) => {
        for (let s = 0; s < 3; s++) for (let d = 0; d < 3; d++) {
          const v = t[s][d];
          pos[k * 9 + s * 3 + d] = v;
          nor[k * 9 + s * 3 + d] = lisses[k][s][d];
          min[d] = Math.min(min[d], v);
          max[d] = Math.max(max[d], v);
        }
      });
      // Une surface lisse partage ses sommets : le fichier est trois à quatre fois plus léger.
      if (piece.normales && !piece.images) { const n = piece.ombres && [piece.ombres[0][0]].flat().length === 4 ? 4 : 3, vus = new Map(), idx = new Uint32Array(tris.length * 3), P = [], Q = [], C = []; tris.forEach((t, k) => { for (let s = 0; s < 3; s++) { const cle = `${t[s]}|${lisses[k][s]}`; let i = vus.get(cle); if (i === undefined) { i = vus.size; vus.set(cle, i); P.push(...t[s]); Q.push(...lisses[k][s]); if (piece.ombres) C.push(...[piece.ombres[k][s]].flat().length === n ? [piece.ombres[k][s]].flat() : Array(n).fill(piece.ombres[k][s])); } idx[3 * k + s] = i; } });
        json.bufferViews.push({ buffer: 0, byteOffset: taille, byteLength: idx.byteLength }); binaires.push(Buffer.from(idx.buffer)); taille += idx.byteLength; json.accessors.push({ bufferView: json.bufferViews.length - 1, byteOffset: 0, componentType: 5125, count: idx.length, type: 'SCALAR' }); const indices = json.accessors.length - 1;
        primitives.push({ attributes: { POSITION: accesseur(Float32Array.from(P), min, max), NORMAL: accesseur(Float32Array.from(Q)), ...(piece.ombres ? { COLOR_0: accesseur(Float32Array.from(C), null, null, n) } : {}) }, indices, material: materiau(n === 4 ? { ...piece, fondu: true } : piece) }); continue; }
      // ombres : clarté de chaque sommet (1 = pleine), pour les creux d'une surface ; ou trois valeurs, une par couleur ; une quatrième
      // (surface lisse seulement) est son opacité : le bord se fond dans ce qu'il couvre.
      const cou = piece.ombres ? Float32Array.from({ length: tris.length * 9 }, (_, i) => { const o = piece.ombres[Math.floor(i / 9)][Math.floor(i % 9 / 3)]; return Array.isArray(o) ? o[i % 3] : o; }) : null;
      primitives.push({ attributes: { POSITION: accesseur(pos, min, max), NORMAL: accesseur(nor), ...(cou ? { COLOR_0: accesseur(cou) } : {}), ...(piece.images ? { TEXCOORD_0: accesseur(Float32Array.from(piece.uv.flat(2)), null, null, 2) } : {}) }, material: piece.images ? habit(piece) : materiau(piece) });
    }
    if (primitives.length) {
      json.meshes.push({ name: o.id, primitives });
      node.mesh = json.meshes.length - 1;
    }
    json.nodes.push(node);
  }

  // Parenté : sans parent valide, le nœud est racine de la scène.
  objets.forEach((o, i) => {
    const p = indexNode.get(o.parent);
    if (p === undefined || p === i) json.scenes[0].nodes.push(i);
    else (json.nodes[p].children ??= []).push(i);
  });

  json.buffers = taille ? [{ byteLength: taille }] : [];
  for (const k of ['meshes', 'materials', 'accessors', 'bufferViews', 'buffers']) if (!json[k].length) delete json[k];
  if (!json.nodes.length) { delete json.nodes; delete json.scene; delete json.scenes; }
  else if (!json.scenes[0].nodes.length) delete json.scenes[0].nodes;

  // JSON complété par des espaces, binaire par des zéros.
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const chunks = [morceau(CHUNK_JSON, Buffer.concat([jsonBuf, Buffer.alloc((4 - (jsonBuf.length % 4)) % 4, 0x20)]))];
  if (taille) {
    const bin = Buffer.concat(binaires, taille);
    chunks.push(morceau(CHUNK_BIN, Buffer.concat([bin, Buffer.alloc((4 - (taille % 4)) % 4)])));
  }

  const entete = Buffer.alloc(12);
  entete.writeUInt32LE(MAGIC, 0);
  entete.writeUInt32LE(2, 4);
  entete.writeUInt32LE(12 + chunks.reduce((s, c) => s + c.length, 0), 8);
  return Buffer.concat([entete, ...chunks]);
}
