// Étendue d'eau posée dans la scène : glace vive ou eau calme (la maison, les sapins et les lumières
// s'y reflètent). Voir reflective-surface.js.
import * as THREE from 'three';
import { createReflectiveSurface } from './reflective-surface.js';

export function buildIceLake(spec) {
  const p = { surface: 'ice', shape: 'rectangle', dust: .25, frost: 0, scratches: 0, ripple: .5, ...spec.params };
  const traced = p.shore?.length > 1 ? p.shore : null;
  const round = p.shape === 'oval' && !traced;
  const geometry = traced ? new THREE.ShapeGeometry(new THREE.Shape(waterOutline(traced, p.side).map(([x, z]) => new THREE.Vector2(x, -z))))
    : round ? new THREE.CircleGeometry(.5, 96) : new THREE.PlaneGeometry(1, 1);
  if (!traced) geometry.scale(p.width, p.depth, 1);
  const lake = createReflectiveSurface(geometry, {
    kind: p.surface, color: p.color, reflection: p.reflection, dust: p.dust, frost: p.frost * .5, scratches: p.scratches, ripple: p.ripple,
    shore: traced ? 'none' : round ? 'circle' : 'box', half: [p.width / 2, p.depth / 2]
  });
  lake.mesh.rotation.x = -Math.PI / 2; lake.mesh.position.y = .012; lake.mesh.receiveShadow = true;
  const group = new THREE.Group();
  group.add(lake.mesh);
  const bank = traced ? buildBank(p.side === 'outline' ? [...traced, traced[0]] : traced) : null;
  if (bank) group.add(bank.object);
  return { object: group, animate: lake.animate, dispose() { lake.dispose(); geometry.dispose(); bank?.dispose(); } };
}

// L'eau s'étend de la berge tracée jusqu'au loin, du côté demandé. Points [x, z].
export function waterOutline(shore, side = 'front') {
  const points = shore.map(([x, z]) => [x, z]);
  if (side === 'outline') return points;
  if (side === 'front') {
    points.sort((a, b) => a[0] - b[0]);
    const near = Math.max(40, ...points.map(p => p[1] + 20));
    return [...points, [points.at(-1)[0] + 30, points.at(-1)[1]], [points.at(-1)[0] + 30, near], [points[0][0] - 8, near]];
  }
  const sign = side === 'right' ? 1 : -1, far = sign * 70;
  points.sort((a, b) => b[1] - a[1]);
  return [...points, [points.at(-1)[0] + sign * 8, -55], [far, -55], [far, 6], [points[0][0] + sign * 5, 1]];
}

const chance = (i, k) => Math.abs((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);

// Berge : pierres irrégulières (trois formes bosselées) coiffées de neige, semées le long de la rive.
function buildBank(shore) {
  const rock = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .93, flatShading: true });
  const snow = new THREE.MeshStandardMaterial({ color: 0xdfe8f6, roughness: .82 });
  const shapes = [0, 1, 2].map(seed => {
    const geometry = new THREE.IcosahedronGeometry(.5, 1), at = geometry.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      // Même bosse pour les sommets confondus : la pierre reste fermée.
      const bump = .72 + chance(Math.round(x * 100) + Math.round(y * 100) * 31 + Math.round(z * 100) * 57, seed) * .55;
      at.setXYZ(i, x * bump, y * bump, z * bump);
    }
    geometry.computeVertexNormals();
    return geometry;
  });
  const cap = new THREE.SphereGeometry(.5, 10, 6);
  const places = [];
  for (let s = 0, n = 0; s + 1 < shore.length; s++) {
    const [ax, az, aOpen] = shore[s], [bx, bz, bOpen] = shore[s + 1];
    if (aOpen && bOpen) continue;
    const length = Math.hypot(bx - ax, bz - az), count = Math.max(1, Math.round(length / .65));
    for (let k = 0; k < count && n < 420; k++, n++) {
      const t = (k + chance(n, 1) * .6) / count, size = .09 + chance(n, 2) ** 2 * .22;
      places.push({ n, size, x: ax + (bx - ax) * t + (chance(n, 3) - .5) * .35, z: az + (bz - az) * t + (chance(n, 4) - .5) * .35 });
    }
  }
  const group = new THREE.Group(), dummy = new THREE.Object3D(), tone = new THREE.Color(), meshes = [];
  const fill = (geometry, material, items, set) => {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach((item, i) => { dummy.rotation.set(0, 0, 0); set(item, mesh, i); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh); meshes.push(mesh);
  };
  shapes.forEach((geometry, shape) => fill(geometry, rock, places.filter(p => p.n % 3 === shape), (p, mesh, i) => {
    dummy.position.set(p.x, p.size * .2, p.z);
    dummy.rotation.set(chance(p.n, 5) * .5, chance(p.n, 6) * 6.28, chance(p.n, 7) * .5);
    dummy.scale.set(p.size * (1 + chance(p.n, 8) * .5), p.size * .65, p.size);
    mesh.setColorAt(i, tone.setHSL(.6 + chance(p.n, 9) * .08, .07, .16 + chance(p.n, 10) * .22));
  }));
  fill(cap, snow, places.filter(p => chance(p.n, 11) > .4), p => {
    dummy.position.set(p.x, p.size * .46, p.z);
    dummy.scale.set(p.size * 1.05, p.size * .28, p.size * .85);
  });
  return { object: group, dispose() { meshes.forEach(mesh => mesh.dispose()); [...shapes, cap].forEach(g => g.dispose()); rock.dispose(); snow.dispose(); } };
}
