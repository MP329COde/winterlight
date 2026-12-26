// Décors du sapin au choix : suspensions (treeTrimModel), guirlande (treeGarlandModel) et cimier
// (treeTopperModel). Placement déterministe sur le squelette du sapin ; géométries dans
// tree-ornament-shapes.js. Le ruban et l'étoile d'origine restent construits par christmas-tree.js.
import * as THREE from 'three';
import { branchPoint } from './conifer.js';
import { crownRadius } from './tree-models.js';
import * as shapes from './tree-ornament-shapes.js';

const bump = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

// Suspensions : [forme, nombre, taille (fraction de la hauteur), matière].
export const TRIM_SETS = {
  mix: [['bell', 9, .017, 'gilt'], ['snowflake', 10, .022, 'frost'], ['candyCane', 9, .017, 'gloss'], ['icicle', 12, .012, 'frost'], ['woodStar', 7, .02, 'matte']],
  candy: [['candyCane', 28, .019, 'gloss'], ['gingerbread', 12, .023, 'matte'], ['orangeSlice', 8, .019, 'gloss']],
  nordic: [['strawStar', 16, .021, 'matte'], ['woodStar', 16, .022, 'matte'], ['orangeSlice', 10, .019, 'gloss'], ['bell', 6, .015, 'gilt']],
  crystal: [['icicle', 34, .015, 'frost'], ['snowflake', 24, .024, 'frost']],
  bells: [['bell', 34, .019, 'gilt'], ['velvetBow', 14, .019, 'matte']],
  gingerbread: [['gingerbread', 24, .025, 'matte'], ['candyCane', 12, .016, 'gloss'], ['woodStar', 10, .018, 'matte']]
};

export const TOPPERS = {
  starburst: ['starburstTopper', 'gilt'], snowflake: ['snowflakeTopper', 'frost'], angel: ['angelTopper', 'matte'],
  spire: ['spireTopper', 'gloss'], bow: ['bowTopper', 'matte']
};

function materials() {
  const make = options => new THREE.MeshPhysicalMaterial({ vertexColors: true, ...options });
  return {
    gilt: make({ metalness: .85, roughness: .22, clearcoat: .7, clearcoatRoughness: .08 }),
    gloss: make({ metalness: .05, roughness: .2, clearcoat: 1, clearcoatRoughness: .06 }),
    frost: make({ metalness: .25, roughness: .08, clearcoat: 1, emissive: 0x8fb4d8, emissiveIntensity: .12 }),
    matte: make({ metalness: 0, roughness: .78, sheen: .35, sheenRoughness: .6, side: THREE.DoubleSide })
  };
}

// Spirale de guirlande : appuis sur les rameaux, fléchissement entre deux appuis.
export function garlandPath(model, height) {
  const points = [];
  for (let i = 0; i <= 260; i++) {
    const s = i / 260, a = s * Math.PI * 11 + model.seed + 2.4;
    const rest = .5 + .5 * Math.cos(a * 5 + model.seed);
    const y = .17 + s * .66 - .016 * (1 - rest) ** 2;
    const r = height * crownRadius(model, y) * (.9 + .12 * rest);
    points.push(new THREE.Vector3(Math.cos(a) * r, y * height, Math.sin(a) * r));
  }
  return new THREE.CatmullRomCurve3(points);
}

export function createTreeDecorations({ height, parent }) {
  const root = new THREE.Group(); root.name = 'tree-extras'; parent.add(root);
  const groups = Object.fromEntries(['trim', 'garland', 'topper'].map(name => {
    const group = new THREE.Group(); group.name = `tree-${name}`; root.add(group);
    return [name, group];
  }));
  const mats = materials(), o = new THREE.Object3D(), color = new THREE.Color(), keys = {};
  const up = new THREE.Vector3(0, 1, 0), tangent = new THREE.Vector3();

  function clear(group) {
    for (const child of [...group.children]) {
      child.removeFromParent(); child.geometry.dispose();
      if (child.userData.ownMaterial) child.material.dispose();
      if (child.isInstancedMesh) child.dispose();
    }
  }
  function add(group, name, geometry, material, count, own = false) {
    const mesh = count === null ? new THREE.Mesh(geometry, material) : new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name; mesh.userData.ownMaterial = own; mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  const place = (mesh, i) => { o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); };

  function buildTrim(id, params, skeleton) {
    const set = TRIM_SETS[id];
    if (!set) return;
    const supports = skeleton.filter(branch => branch.t > .16 && branch.t < .86);
    let serial = 0;
    for (const [shape, base, size, matter] of set) {
      const count = Math.round(base * (params.density ?? 1));
      if (!count) continue;
      const mesh = add(groups.trim, `tree-trim:${shape}`, shapes[shape](), mats[matter], count);
      for (let i = 0; i < count; i++, serial++) {
        // Suite de Weyl décalée de celle des boules : les suspensions occupent d'autres rameaux.
        const branch = supports[Math.floor(((serial * .7548776662 + .41) % 1) * supports.length)];
        const s = height * size * (params.scale ?? 1) * (.85 + .3 * bump(serial, 5)) * (1.2 - branch.t * .45);
        branchPoint(branch, .84 + .14 * bump(serial, 9), o.position);
        o.position.y -= s * 1.25;
        // Poussées vers l'extérieur : visibles devant les aiguilles.
        o.position.x *= 1.04; o.position.z *= 1.04;
        o.rotation.set((bump(serial, 2) - .5) * .2, Math.atan2(o.position.x, o.position.z) + (bump(serial, 4) - .5) * .7, (bump(serial, 6) - .5) * .35);
        o.scale.setScalar(s); place(mesh, i);
      }
      mesh.computeBoundingSphere();
    }
  }

  // Chapelet d'éléments le long de la spirale : spacing et taille en fraction de la hauteur.
  function strung(curve, name, geometry, material, spacing, size, hexes, each, own) {
    const count = Math.max(2, Math.floor(curve.getLength() / (height * spacing)));
    const mesh = add(groups.garland, name, geometry, material, count, own);
    for (let i = 0; i < count; i++) {
      const u = (i + .5) / count;
      curve.getPointAt(u, o.position); curve.getTangentAt(u, tangent);
      o.rotation.set(0, 0, 0); o.scale.setScalar(height * size);
      each?.(i, tangent);
      place(mesh, i);
      if (hexes) mesh.setColorAt(i, color.setHex(hexes[i % hexes.length]));
    }
    mesh.computeBoundingSphere();
    return mesh;
  }
  const cord = (curve, hex, radius) => add(groups.garland, 'tree-garland:cord',
    new THREE.TubeGeometry(curve, 900, height * radius, 5, false), new THREE.MeshStandardMaterial({ color: hex, roughness: .6, metalness: .2 }), null, true);
  const shiny = options => new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: .08, ...options });
  const align = (i, direction) => o.quaternion.setFromUnitVectors(up, direction);

  const GARLANDS = {
    beads(curve, size) {
      cord(curve, 0x6b5a32, .0006);
      strung(curve, 'tree-garland:beads', new THREE.SphereGeometry(1, 16, 12), shiny({ metalness: .9, roughness: .14 }), .0085 * size, .0042 * size,
        [0xe4bd5c, 0xe4bd5c, 0xf3f1ec, 0xe4bd5c, 0x9a1016], (i) => o.scale.multiplyScalar(i % 5 === 4 ? 1.35 : 1), true);
    },
    tinsel(curve, size) {
      // Lamé : milliers de brins brillants rayonnant autour du fil.
      cord(curve, 0x9a8a5a, .0012);
      const strand = new THREE.PlaneGeometry(.09, 1).translate(0, .5, 0);
      const count = Math.floor(curve.getLength() / (height * .0007));
      const mesh = add(groups.garland, 'tree-garland:tinsel', strand,
        new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: .2, side: THREE.DoubleSide, envMapIntensity: 1.4 }), count, true);
      const radial = new THREE.Vector3();
      for (let i = 0; i < count; i++) {
        curve.getPointAt(i / count, o.position);
        radial.set(bump(i, 1) - .5, bump(i, 2) - .5, bump(i, 3) - .5).normalize();
        o.quaternion.setFromUnitVectors(up, radial);
        o.scale.setScalar(height * .014 * size * (.7 + .6 * bump(i, 4))); place(mesh, i);
        mesh.setColorAt(i, color.setHex(i % 7 ? 0xd9b25a : 0xf4efe0));
      }
      mesh.castShadow = false; mesh.computeBoundingSphere();
    },
    popcorn(curve, size) {
      cord(curve, 0xc9b98f, .0005);
      const grain = new THREE.IcosahedronGeometry(1, 2), p = grain.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .42 * Math.sin(x * 7) * Math.sin(y * 6 + 1) * Math.sin(z * 8 + 2);
        p.setXYZ(i, x * k, y * k, z * k);
      }
      grain.computeVertexNormals();
      strung(curve, 'tree-garland:popcorn', grain, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 }), .011 * size, .0065 * size,
        [0xf6ecd2, 0xfff6e2, 0xf1dfb4, 0x8c0f1c], (i) => {
          o.rotation.set(bump(i, 1) * 6.28, bump(i, 2) * 6.28, 0);
          if (i % 4 === 3) o.scale.multiplyScalar(.78);
        }, true);
    },
    paperchain(curve, size) {
      strung(curve, 'tree-garland:paperchain', new THREE.TorusGeometry(1, .16, 4, 24).scale(1, .72, 2.1).rotateY(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .85 }), .0135 * size, .009 * size,
        [0xb3202a, 0x1f6b3a, 0xf2ead8, 0xc9932e], (i, direction) => {
          align(i, direction); o.rotateY(i % 2 ? Math.PI / 2 : 0);
        }, true);
    },
    pompoms(curve, size) {
      cord(curve, 0xd8cbb0, .0007);
      // Pompons : sphère hérissée de brins de laine.
      const fuzz = new THREE.IcosahedronGeometry(1, 4), p = fuzz.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = .82 + .36 * bump(Math.round(p.getX(i) * 40) + Math.round(p.getY(i) * 40) * 97, Math.round(p.getZ(i) * 40));
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      fuzz.computeVertexNormals();
      strung(curve, 'tree-garland:pompoms', fuzz, new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 1, sheen: 1, sheenRoughness: .8 }),
        .028 * size, .011 * size, [0xb3202a, 0xf2ead8, 0x2d5a45, 0xd99aa5], null, true);
    },
    oranges(curve, size) {
      cord(curve, 0x8a6a3c, .0012);
      strung(curve, 'tree-garland:oranges', shapes.orangeSlice(), mats.gloss, .05 * size, .016 * size, null,
        () => { o.rotation.y = Math.atan2(o.position.x, o.position.z); o.position.y -= height * .012 * size; });
      strung(curve, 'tree-garland:cinnamon', new THREE.CylinderGeometry(.14, .14, 2.2, 10),
        new THREE.MeshStandardMaterial({ color: 0x7a4320, roughness: .9 }), .05 * size, .01 * size, null,
        (i) => { o.rotation.set(0, Math.atan2(o.position.x, o.position.z), 1.35 + bump(i, 3) * .5); o.position.y += height * .004; }, true);
    },
    bells(curve, size) {
      cord(curve, 0x9a1016, .0022);
      strung(curve, 'tree-garland:bells', shapes.bell(), mats.gilt, .038 * size, .0115 * size, null,
        () => { o.rotation.y = Math.atan2(o.position.x, o.position.z); o.position.y -= height * .012 * size; });
    }
  };

  function buildTopper(id, params) {
    const entry = TOPPERS[id];
    if (!entry) return;
    const [shape, matter] = entry;
    const mesh = add(groups.topper, `tree-topper:${id}`, shapes[shape](), mats[matter], null);
    mesh.scale.setScalar(height * .045 * (params.scale ?? 1));
    mesh.position.y = height * .975;
  }

  // Reconstruit seulement la partie dont le choix, les réglages ou le modèle de sapin ont changé.
  function rebuild(part, key, build) {
    if (keys[part] === key) return;
    keys[part] = key; clear(groups[part]); build();
  }

  return {
    root,
    setTrim(id, params, model, skeleton) {
      rebuild('trim', JSON.stringify([id, params, model.id]), () => buildTrim(id, params, skeleton));
    },
    setGarland(id, params, model) {
      rebuild('garland', JSON.stringify([id, params, model.id]), () => {
        if (!Object.hasOwn(GARLANDS, id)) return;
        GARLANDS[id](garlandPath(model, height), params.scale ?? 1);
        const tint = color.set(params.tint ?? '#ffffff').clone();
        for (const mesh of groups.garland.children) {
          if (mesh.userData.ownMaterial) mesh.material.color.multiply(tint);
          else if (mesh.isInstancedMesh) {
            for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, tint);
          }
        }
      });
    },
    setTopper(id, params) {
      rebuild('topper', JSON.stringify([id, params]), () => buildTopper(id, params));
    }
  };
}
