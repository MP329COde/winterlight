// Génère un modèle glTF binaire minimal (cube d'un mètre, posé sur le sol, avec normales)
// pour tester l'import de modèles sans fichier binaire versionné.
export function makeCubeGlb(color = [0.8, 0.2, 0.15, 1]) {
  const faces = [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];
  const positions = [], normals = [], indices = [];
  for (const n of faces) {
    const [a, b] = Math.abs(n[1]) ? [[1, 0, 0], [0, 0, 1]] : Math.abs(n[0]) ? [[0, 1, 0], [0, 0, 1]] : [[1, 0, 0], [0, 1, 0]];
    const base = positions.length / 3;
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      positions.push(...[0, 1, 2].map(i => (n[i] + a[i] * s + b[i] * t) * .5 + (i === 1 ? .5 : 0)));
      normals.push(...n);
    }
    // Ordre des sommets cohérent avec la normale (faces visibles de l'extérieur).
    const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const flip = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] < 0;
    indices.push(...(flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map(i => base + i));
  }
  const pos = Buffer.from(new Float32Array(positions).buffer), nor = Buffer.from(new Float32Array(normals).buffer);
  const idx = Buffer.from(new Uint16Array(indices).buffer);
  const bin = Buffer.concat([pos, nor, idx, Buffer.alloc((4 - (idx.length % 4)) % 4)]);
  const gltf = {
    asset: { version: '2.0', generator: 'winterlight-test' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'cube' }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: color, roughnessFactor: .6, metallicFactor: 0 } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.length, target: 34962 },
      { buffer: 0, byteOffset: pos.length, byteLength: nor.length, target: 34962 },
      { buffer: 0, byteOffset: pos.length + nor.length, byteLength: idx.length, target: 34963 }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-.5, 0, -.5], max: [.5, 1, .5] },
      { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: indices.length, type: 'SCALAR' }
    ]
  };
  let json = Buffer.from(JSON.stringify(gltf));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'latin1'); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const chunk = (data, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, data]); };
  return Buffer.concat([header, chunk(json, 'JSON'), chunk(bin, 'BIN\0')]);
}
