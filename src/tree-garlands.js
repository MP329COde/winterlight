// Matière des guirlandes de sapin : perles, brins brillants, ruban, cordon, pop-corn… le long des
// courbes de tree-garland-paths.js. Toutes les couleurs viennent de la décoration.
import * as THREE from 'three';
import { bell, orangeSlice } from './tree-ornament-shapes.js';

const hash = (a, b = 0) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const UP = new THREE.Vector3(0, 1, 0);

// Ruban : bande plate dont le roulis accroche la lumière.
function ribbonGeometry(curve, width, segments) {
  const positions = [], uvs = [], indices = [], side = new THREE.Vector3(), across = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const u = i / segments, p = curve.getPointAt(u), tangent = curve.getTangentAt(u);
    across.set(p.x, 0, p.z).normalize().cross(tangent).normalize();
    across.applyAxisAngle(tangent, .55 * Math.sin(u * segments * .11));
    for (const k of [-1, 0, 1]) {
      side.copy(p).addScaledVector(across, width * k / 2);
      const cup = width * .14 * (k * k - .5), out = Math.hypot(p.x, p.z) || 1;
      positions.push(side.x + p.x / out * cup, side.y, side.z + p.z / out * cup);
      uvs.push((k + 1) / 2, u * curve.getLength() * 6);
    }
    if (i < segments) for (let k = 0; k < 2; k++) { const a = i * 3 + k; indices.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

export function buildGarlandMatter(group, spec, curves, height) {
  const o = new THREE.Object3D(), color = new THREE.Color(), tangent = new THREE.Vector3(), radial = new THREE.Vector3();
  const size = spec.size, colors = spec.colors, pick = i => color.set(colors[i % colors.length]);
  const lengths = curves.map(curve => curve.getLength()), total = lengths.reduce((a, b) => a + b, 0);
  if (!total) return;
  function mesh(geometry, material, name, count = null) {
    const item = count === null ? new THREE.Mesh(geometry, material) : new THREE.InstancedMesh(geometry, material, count);
    item.name = `tree-garland:${name}`; item.castShadow = item.receiveShadow = true;
    group.add(item);
    return item;
  }
  const standard = options => new THREE.MeshStandardMaterial(options);
  const shiny = options => new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: .08, ...options });
  const cord = (hex, radius) => {
    const material = standard({ color: hex, roughness: .6, metalness: .15 });
    curves.forEach((curve, k) => mesh(new THREE.TubeGeometry(curve, Math.ceil(lengths[k] / height * 90) + 8, height * radius, 5), material, 'cord'));
  };
  // Éléments enfilés tous les « spacing » (fraction de la hauteur) sur l'ensemble des courbes.
  function strung(name, geometry, material, spacing, scale, { each, tint = pick, max = 2400, hang = 0 } = {}) {
    const step = Math.max(height * spacing, total / max);
    const counts = lengths.map(length => Math.max(1, Math.floor(length / step)));
    const item = mesh(geometry, material, name, counts.reduce((a, b) => a + b, 0));
    let n = 0;
    curves.forEach((curve, k) => {
      for (let i = 0; i < counts[k]; i++, n++) {
        const u = (i + .5) / counts[k];
        curve.getPointAt(u, o.position); curve.getTangentAt(u, tangent);
        o.rotation.set(0, Math.atan2(o.position.x, o.position.z), 0); o.scale.setScalar(height * scale);
        o.position.y -= height * hang;
        each?.(n);
        o.updateMatrix(); item.setMatrixAt(n, o.matrix);
        if (tint) item.setColorAt(n, tint(n));
      }
    });
    item.computeBoundingSphere();
    return item;
  }

  const BUILD = {
    lights() {},
    beads() {
      cord(0x5c4c28, .0006);
      strung('beads', new THREE.SphereGeometry(1, 12, 9), shiny({ metalness: .85, roughness: .16 }), .0092 * size, .0047 * size,
        { each: i => { if (i % 6 === 5) o.scale.multiplyScalar(1.45); else if (i % 6 === 2) o.scale.multiplyScalar(.72); } });
    },
    // Lamé : un cœur plein et des milliers de brins fins en bouquet serré.
    tinsel() {
      cord(colors[0], .0038 * size);
      const strand = new THREE.PlaneGeometry(.075, 1).translate(0, .5, 0);
      strung('tinsel', strand, standard({ metalness: .92, roughness: .24, side: THREE.DoubleSide, envMapIntensity: 1.5 }), .00042, .014 * size, {
        max: 9000,
        each: i => {
          radial.set(hash(i, 1) - .5, hash(i, 2) - .5, hash(i, 3) - .5).normalize();
          o.quaternion.setFromUnitVectors(UP, radial);
          o.scale.multiplyScalar(.55 + .7 * hash(i, 4));
        },
        tint: i => pick(Math.floor(i / 37))
      }).castShadow = false;
    },
    ribbon() {
      const material = new THREE.MeshPhysicalMaterial({ color: colors[0], roughness: .42, metalness: .12, sheen: 1, sheenRoughness: .4,
        sheenColor: new THREE.Color(colors[0]).lerp(new THREE.Color(1, 1, 1), .35), side: THREE.DoubleSide });
      const edge = shiny({ color: colors[1] ?? '#d9b25a', metalness: .85, roughness: .25, side: THREE.DoubleSide });
      curves.forEach((curve, k) => {
        const segments = Math.ceil(lengths[k] / height * 110) + 8, width = height * .022 * size;
        mesh(ribbonGeometry(curve, width, segments), material, 'ribbon');
        // Liserés : deux fils métalliques sur les bords du ruban.
        for (const s of [-.5, .5]) {
          const flat = ribbonGeometry(curve, width, segments), p = flat.attributes.position;
          const rim = new THREE.CatmullRomCurve3(Array.from({ length: segments + 1 }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i * 3 + (s < 0 ? 0 : 2))));
          flat.dispose();
          mesh(new THREE.TubeGeometry(rim, segments, height * .0007, 4), edge, 'ribbon-edge');
        }
      });
    },
    // Cordon torsadé à deux brins (sucre d'orge, or et blanc…).
    rope() {
      for (const strand of [0, 1]) {
        const material = shiny({ color: colors[strand % colors.length], roughness: .35 });
        curves.forEach((curve, k) => {
          const samples = Math.ceil(lengths[k] / (height * .0045));
          const frames = Array.from({ length: samples + 1 }, (_, i) => {
            const u = i / samples, p = curve.getPointAt(u), t = curve.getTangentAt(u);
            const a = radial.set(p.x, 0, p.z).normalize().cross(t).normalize().clone(), b = t.clone().cross(a);
            const turn = u * lengths[k] / (height * .026) * Math.PI * 2 + strand * Math.PI;
            return p.addScaledVector(a, Math.cos(turn) * height * .0036 * size).addScaledVector(b, Math.sin(turn) * height * .0036 * size);
          });
          mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(frames), samples, height * .0036 * size, 6), material, 'rope');
        });
      }
    },
    popcorn() {
      cord(0xc9b98f, .0005);
      const grain = new THREE.IcosahedronGeometry(1, 2), p = grain.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .42 * Math.sin(x * 7) * Math.sin(y * 6 + 1) * Math.sin(z * 8 + 2);
        p.setXYZ(i, x * k, y * k, z * k);
      }
      grain.computeVertexNormals();
      strung('popcorn', grain, standard({ roughness: .9 }), .0115 * size, .0068 * size,
        { each: i => o.rotation.set(hash(i, 1) * 6.28, hash(i, 2) * 6.28, 0) });
    },
    paperchain() {
      strung('paperchain', new THREE.TorusGeometry(1, .17, 4, 24).scale(1, .72, 2).rotateY(Math.PI / 2), standard({ roughness: .85 }), .0138 * size, .0092 * size,
        { each: i => { o.quaternion.setFromUnitVectors(UP, tangent); o.rotateY(i % 2 ? Math.PI / 2 : 0); o.rotateX(Math.PI / 2); } });
    },
    pompoms() {
      cord(0xd8cbb0, .0007);
      const fuzz = new THREE.IcosahedronGeometry(1, 4), p = fuzz.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = .82 + .36 * hash(Math.round(p.getX(i) * 40) + Math.round(p.getY(i) * 40) * 97, Math.round(p.getZ(i) * 40));
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      fuzz.computeVertexNormals();
      strung('pompoms', fuzz, new THREE.MeshPhysicalMaterial({ roughness: 1, sheen: 1, sheenRoughness: .8 }), .027 * size, .0105 * size);
    },
    berries() {
      cord(0x3d2a16, .0011);
      strung('berries', new THREE.SphereGeometry(1, 10, 8), shiny({ roughness: .2 }), .0048 * size, .0048 * size, {
        each: i => {
          radial.set(hash(i, 1) - .5, hash(i, 2) - .5, hash(i, 3) - .5).multiplyScalar(height * .012 * size);
          o.position.add(radial); o.scale.multiplyScalar(.7 + .6 * hash(i, 4));
        }
      });
    },
    stars() {
      cord(0x8a7a4a, .0006);
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? .45 : 1, a = Math.PI / 2 + i * Math.PI / 5; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      shape.closePath();
      const star = new THREE.ExtrudeGeometry(shape, { depth: .2, bevelEnabled: true, bevelSize: .1, bevelThickness: .12 }).translate(0, 0, -.1);
      strung('stars', star, shiny({ metalness: .9, roughness: .2 }), .036 * size, .013 * size, { each: i => { o.rotation.z = (hash(i) - .5) * 1.2; } });
    },
    bells() {
      cord(colors[1] ?? 0x9a1016, .002);
      strung('bells', bell(), shiny({ vertexColors: true, metalness: .8, roughness: .22 }), .04 * size, .012 * size, { hang: .012 * size, tint: () => color.set('#ffffff') });
    },
    oranges() {
      cord(0x8a6a3c, .0012);
      strung('oranges', orangeSlice(), shiny({ vertexColors: true, roughness: .3 }), .052 * size, .016 * size, { hang: .012 * size, tint: () => color.set('#ffffff') });
      strung('cinnamon', new THREE.CylinderGeometry(.14, .14, 2.2, 10), standard({ color: 0x7a4320, roughness: .9 }), .052 * size, .01 * size,
        { tint: null, each: i => { o.rotation.z = 1.35 + hash(i, 3) * .5; } });
    },
    pennants() {
      cord(0xd8cbb0, .0009);
      const shape = new THREE.Shape();
      shape.moveTo(-.6, 0); shape.lineTo(.6, 0); shape.lineTo(0, -1.5); shape.closePath();
      strung('pennants', new THREE.ShapeGeometry(shape), standard({ roughness: .85, side: THREE.DoubleSide }), .029 * size, .022 * size,
        { each: i => { o.rotation.z = (hash(i) - .5) * .25; } });
    }
  };
  (BUILD[spec.type] ?? BUILD.beads)();
}
