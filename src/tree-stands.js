import * as THREE from 'three';

// Pieds (socles) du sapin d'intérieur : familles treeStandModel (component-models.js).
// Géométrie procédurale dessinée en unités du sapin (hauteur 1) : le groupe racine est mis à l'échelle
// par le sapin. Chaque pied comporte un noyau plein qui va du sol jusqu'au plateau de terre : le bout
// du tronc, qui descend à y = 0, reste ainsi caché quel que soit le pied (pas de trou visible).
export const TREE_STAND_CHOICES = ['auto', 'bowl', 'log', 'bucket', 'crossstand', 'crate', 'basket', 'pedestal', 'none'];

// « auto » rend le pied d'origine du modèle de sapin (champ base des données), jupe comprise.
// Ces pieds d'origine (rondin, seau, panier, pied métallique) sont dessinés comme les autres choix.
const AUTO_STAND = { wood: 'log', pot: 'bucket', stand: 'legs', basket: 'basket' };
export function resolveTreeStand(id, modelBase) {
  return id === 'auto' ? { id: AUTO_STAND[modelBase] ?? 'log', skirt: true } : { id, skirt: null };
}

const bump = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

// Jupe de sapin : disque de tissu écossais posé au sol, drapé en plis souples, ourlet ondulé.
export function skirtGeometry(inner = .07, outer = .25, sectors = 72, rings = 7) {
  const positions = [], uvs = [], indices = [];
  for (let r = 0; r <= rings; r++) for (let s = 0; s <= sectors; s++) {
    const angle = s / sectors * Math.PI * 2, t = r / rings;
    const edge = 1 + .05 * Math.sin(angle * 9 + 1.3) + .025 * Math.sin(angle * 17);
    const radius = inner + (outer * edge - inner) * t;
    const fold = Math.sin(angle * 9 + 1.3) * .5 + .5;
    // Plis : bourrelets qui partent du pied et s'affaissent vers l'ourlet, posé à plat au sol.
    const y = .0015 + .008 * fold * Math.sin(Math.PI * Math.min(1, t * 1.15)) + .004 * (1 - t);
    positions.push(Math.cos(angle) * radius, y, -Math.sin(angle) * radius);
    uvs.push(Math.cos(angle) * radius * 4 + .5, Math.sin(angle) * radius * 4 + .5);
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < sectors; s++) {
    const a = r * (sectors + 1) + s, b = a + 1, c = a + sectors + 1, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

// Lathe déformé : profil de révolution dont le rayon est modulé par (angle, hauteur).
function shapedLathe(profile, segments, relief = () => 1) {
  const geometry = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), segments);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = relief(Math.atan2(z, x), y);
    p.setXYZ(i, x * k, y, z * k);
  }
  geometry.computeVertexNormals();
  // Couture : le lathe duplique la colonne du méridien d'origine (i = 0 et i = segments) ; on moyenne
  // leurs normales pour que la révolution ne montre pas de trait sombre.
  const n = geometry.attributes.normal, P = profile.length;
  for (let j = 0; j < P; j++) {
    const a = j, b = segments * P + j;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
  }
  n.needsUpdate = true;
  return geometry;
}
// Profil échantillonné : paroi conique de r0 (pied) à r1 (bord) sur la hauteur h, avec n rangs.
const wall = (r0, r1, h, n) => Array.from({ length: n + 1 }, (_, i) => [r0 + (r1 - r0) * i / n, h * i / n]);

// Matériaux d'un pied : textures existantes (textures.pbr) et teinte multipliée.
function makeMaterials(textures, tint, metal) {
  const tinted = material => { material.color.multiply(new THREE.Color(tint)); return material; };
  return {
    // Métal du décor (clone : la teinte ne doit pas déteindre sur le matériau partagé).
    metal: tinted(metal ? metal.clone() : new THREE.MeshStandardMaterial({ color: 0x2a2724, metalness: .75, roughness: .55 })),
    wood: tinted(new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.4, .26, .14], planks: 12, seed: 9 }), roughness: .85 })),
    wicker: tinted(new THREE.MeshStandardMaterial({ ...textures.pbr('wicker', { size: 256 }, [3, 1]), roughness: .9 })),
    // Lattes de la caisse : une planche par latte (fil long, veinage), montants plus sombres.
    slat: tinted(new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.5, .34, .2], planks: 1, seed: 12 }, [.5, 1]), roughness: .8 })),
    corner: tinted(new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.36, .24, .14], planks: 1, seed: 13 }, [.5, 1]), roughness: .75 })),
    zinc: tinted(new THREE.MeshPhysicalMaterial({ ...textures.pbr('ornament', { size: 256 }), color: 0xa7adb0, metalness: .9, roughness: .34,
      normalScale: new THREE.Vector2(.25, .25), clearcoat: .2, clearcoatRoughness: .4 })),
    iron: tinted(new THREE.MeshStandardMaterial({ color: 0x2a2724, metalness: .75, roughness: .55 })),
    soil: tinted(new THREE.MeshStandardMaterial({ ...textures.pbr('bark', { size: 256 }), color: 0x3b3024, roughness: 1 })),
    glaze: tinted(new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: .32 })),
    plaster: tinted(new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: .9 })),
    fabric: new THREE.MeshStandardMaterial({ ...textures.pbr('fabric', { plaid: true, size: 256 }), roughness: .95 })
  };
}

// Géométries par pied. Chacune renvoie une liste [géométrie, matériau-clé, position y, rotation].
const BUILDERS = {
  // Vasque en céramique émaillée : paroi évasée, bord arrondi, plateau de terre à l'intérieur.
  bowl: m => [
    [shapedLathe([[0, 0], [.09, 0], ...wall(.09, .124, .07, 14).slice(1), [.126, .086], [.118, .1], [.108, .096], [0, .096]], 96), 'glaze', 0],
    [new THREE.CircleGeometry(.104, 48), 'soil', .0965, -Math.PI / 2]
  ],
  // Rondin : demi-tonneau à douelles bombées séparées par des joints creux, deux cercles de fer.
  log: m => {
    const profile = wall(.1, .118, .112, 10).map(([x, y]) => [x * (1 + .045 * Math.sin(Math.PI * y / .112)), y]);
    const parts = [[shapedLathe([[0, 0], ...profile, [.112, .116]], 96, (a, y) =>
      1 - .02 * Math.pow(Math.abs(Math.cos(a * 7)), 40) + .004 * (bump(Math.floor(a * 14 / Math.PI), 1) - .5)), 'wood', 0]];
    for (const y of [.022, .09]) {
      const hoop = new THREE.TorusGeometry(y < .05 ? .108 : .121, .0028, 8, 64); hoop.rotateX(Math.PI / 2); parts.push([hoop, 'iron', y]);
    }
    parts.push([new THREE.CircleGeometry(.104, 32), 'soil', .097, -Math.PI / 2]);
    return parts;
  },
  // Pied métallique d'origine (modèles « stand ») : quatre pattes repliées et fût central.
  legs: m => {
    const parts = [];
    for (let i = 0; i < 4; i++) {
      const foot = new THREE.CylinderGeometry(.009, .013, .21, 10).rotateZ(Math.PI / 2 - .18).rotateY(i * Math.PI / 2)
        .translate(Math.cos(i * Math.PI / 2) * .1, .035, -Math.sin(i * Math.PI / 2) * .1);
      parts.push([foot, 'metal', 0]);
    }
    parts.push([new THREE.CylinderGeometry(.035, .052, .1, 24).translate(0, .05, 0), 'metal', 0]);
    return parts;
  },
  // Seau en zinc martelé, bord roulé, nervure et anses.
  bucket: m => {
    const body = shapedLathe([[0, 0], ...wall(.09, .12, .112, 22), [.1215, .114]], 96, (a, y) => {
      let dent = 0;
      for (let k = 0; k < 3; k++) {
        const u = a * (9 + k * 7) + k * 1.7, v = y * (130 + k * 90) + k * 2.3;
        dent += Math.pow(Math.max(0, Math.sin(u) * Math.sin(v)), 3) / (1 + k);
      }
      return 1 - .012 * dent + .012 * Math.exp(-Math.pow((y - .03) / .003, 2));
    });
    const parts = [[body, 'zinc', 0], [new THREE.CircleGeometry(.104, 32), 'soil', .097, -Math.PI / 2]];
    const rim = new THREE.TorusGeometry(.1225, .0032, 8, 96); rim.rotateX(Math.PI / 2); parts.push([rim, 'zinc', .1145]);
    for (const side of [-1, 1]) {
      const lug = new THREE.CylinderGeometry(.007, .007, .004, 12).rotateZ(Math.PI / 2).translate(side * .1215, 0, 0);
      parts.push([lug, 'zinc', .092]);
    }
    const handle = new THREE.TorusGeometry(.124, .0022, 6, 48, Math.PI); parts.push([handle, 'iron', .092, -1.35]);
    return parts;
  },
  // Croisillon en bois : deux planches croisées au ras du sol, moyeu central, plateau de terre.
  crossstand: m => {
    const parts = [];
    // Planches posées sur le sol (dessous à y = 0) ; la seconde, plus fine, passe sous la première au croisement
    // (pas de faces du dessus coplanaires, donc pas de scintillement).
    parts.push([new THREE.BoxGeometry(.34, .028, .05), 'wood', .0145]);
    parts.push([new THREE.BoxGeometry(.34, .024, .05).rotateY(Math.PI / 2), 'wood', .012]);
    parts.push([new THREE.CylinderGeometry(.055, .06, .1, 24).translate(0, .05, 0), 'wood', 0]);
    parts.push([new THREE.CylinderGeometry(.084, .084, .018, 40), 'wood', .091]);
    parts.push([new THREE.CircleGeometry(.08, 40), 'soil', .1005, -Math.PI / 2]);
    return parts;
  },
  // Caisse de bois à lattes : cube de planches, moyeu plein, terre au ras du bord.
  // Caisse à claire-voie : lattes horizontales séparées par des jours (on voit l'intérieur), montants
  // d'angle plus sombres, socle et couvercle de planches.
  crate: m => {
    const parts = [];
    const piece = (w, h, d, x, y, z, key = 'slat') => parts.push([new THREE.BoxGeometry(w, h, d).translate(x, y, z), key, 0]);
    const half = .1, t = .016, rows = 5, pitch = .0245, lath = .02, y0 = .016;
    piece(.2, .012, .2, 0, .006, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) piece(.026, .134, .026, sx * (half - .013), .067, sz * (half - .013), 'corner');
    for (let i = 0; i < rows; i++) {
      const y = y0 + lath / 2 + i * pitch;
      for (const s of [-1, 1]) {
        piece(.148, lath, t, 0, y, s * (half - t / 2));
        piece(t, lath, .148, s * (half - t / 2), y, 0);
      }
    }
    for (const z of [-.06, 0, .06]) piece(.2, .012, .05, 0, .14, z);
    parts.push([new THREE.CircleGeometry(.09, 40), 'soil', .126, -Math.PI / 2]);
    return parts;
  },
  // Grand panier tressé : paroi tressée à brins alternés, bord en torsade.
  basket: m => {
    const parts = [[shapedLathe([[0, 0], ...wall(.095, .122, .108, 24)], 96, (a, y) => {
      const row = Math.floor(y / .0045);
      return 1 + .028 * Math.sin(a * 24 + (row % 2) * Math.PI) * Math.sin(Math.PI * ((y / .0045) % 1));
    }), 'wicker', 0], [new THREE.CircleGeometry(.104, 32), 'soil', .097, -Math.PI / 2]];
    for (const phase of [0, Math.PI]) {
      const curve = new THREE.CatmullRomCurve3(Array.from({ length: 97 }, (_, i) => {
        const a = i / 96 * Math.PI * 2, w = a * 36 + phase;
        return new THREE.Vector3(Math.cos(a) * (.123 + .004 * Math.cos(w)), .109 + .004 * Math.sin(w), Math.sin(a) * (.123 + .004 * Math.cos(w)));
      }), true);
      parts.push([new THREE.TubeGeometry(curve, 384, .0042, 6, true), 'wicker', 0]);
    }
    return parts;
  },
  // Socle blanc de plâtre : gradin, fût légèrement renflé, tailloir et plateau de terre.
  // Colonne fine : pied rond mince, fût étranglé en gorge, petit tailloir en cuvette (plus de plateau large).
  pedestal: m => [
    [shapedLathe([[0, 0], [.068, 0], [.07, .004], [.064, .008], [.045, .016], [.036, .03], [.033, .065], [.038, .098],
      [.046, .112], [.05, .12], [.044, .124], [0, .124]], 64), 'plaster', 0],
    [new THREE.CircleGeometry(.046, 40), 'soil', .1235, -Math.PI / 2]
  ]
};

// Crée le pied `id` (une des TREE_STAND_CHOICES) : groupe nommé `tree-stand:<id>`.
// scale : taille relative ; tint : couleur multipliée ; skirt / skirtTint : jupe de tissu au sol.
// « auto » se résout d'abord par resolveTreeStand ; « legs » est le pied d'origine des modèles « stand ».
export function createTreeStand(id, { textures, metal, scale = 1, tint = '#ffffff', skirt = false, skirtTint = '#ffffff' } = {}) {
  if (id !== 'legs' && (id === 'auto' || !Object.hasOwn(BUILDERS, id) && id !== 'none')) throw new RangeError(`Pied de sapin inconnu : ${id}`);
  const group = new THREE.Group(); group.name = `tree-stand:${id}`;
  if (id === 'none') return group;
  const materials = makeMaterials(textures, tint, metal);
  for (const [geometry, key, y, rotation] of BUILDERS[id](materials)) {
    const mesh = new THREE.Mesh(geometry, materials[key]);
    mesh.position.y = y;
    // Rotation autour de x : disques posés à plat (plateaux de terre), anse du seau.
    if (rotation !== undefined) mesh.rotation.x = rotation;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (skirt) {
    const cloth = new THREE.Mesh(skirtGeometry(), materials.fabric);
    cloth.material.color.multiply(new THREE.Color(skirtTint));
    cloth.name = 'tree-skirt'; cloth.receiveShadow = true;
    group.add(cloth);
  }
  group.scale.setScalar(scale);
  return group;
}
