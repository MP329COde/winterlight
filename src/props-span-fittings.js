// Accessoires partagés des ponts, clôtures et portails : ampoules en festons, lanternes, matières.
import * as THREE from 'three';
import { glowMaterial, instances, material } from './props-kit.js';
import { createParticles } from './motion-fx.js';
import { photoMaterial } from './pbr-assets.js';
import { brighter } from './props-span-kit.js';

export const BULB = '#ffc27b';
export const woodMaterial = (context, hex) => photoMaterial(context, 'timber', { tint: brighter(hex, 3.4), roughness: .92 });
export const ironMaterial = (hex = '#24272b') => material(hex, { metalness: .65, roughness: .45 });

/** Ampoules en festons entre des points successifs ; renvoie rien, ajoute au groupe. */
export function festoon(group, anchors, sag = .08, per = .11) {
  const bulbs = [];
  for (let i = 0; i + 1 < anchors.length; i++) {
    const a = new THREE.Vector3(...anchors[i]), b = new THREE.Vector3(...anchors[i + 1]);
    const count = Math.max(2, Math.round(a.distanceTo(b) / per));
    for (let k = 0; k < count; k++) {
      const t = (k + .5) / count, at = a.clone().lerp(b, t);
      at.y -= 4 * sag * t * (1 - t) + .015;
      bulbs.push(at.toArray());
    }
  }
  if (!bulbs.length) return;
  instances(group, new THREE.SphereGeometry(.016, 8, 6), glowMaterial(BULB, 3), bulbs.length, (i, o) => o.position.set(...bulbs[i]));
  group.add(createParticles('halo', bulbs, { color: 0xffb060, size: .15, opacity: .2 }));
}

/** Lanternes en fer posées à chaque point (pied de la lanterne). */
export function lanterns(group, parts, points) {
  if (!points.length) return;
  const iron = ironMaterial(), glass = glowMaterial(BULB, 3);
  for (const [x, y, z] of points) {
    parts.at(iron, new THREE.CylinderGeometry(.055, .04, .03, 6), x, y + .015, z);
    parts.at(glass, new THREE.CylinderGeometry(.033, .033, .11, 6), x, y + .085, z);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2;
      parts.box(iron, .006, .11, .006, x + Math.cos(a) * .036, y + .085, z + Math.sin(a) * .036);
    }
    parts.at(iron, new THREE.ConeGeometry(.068, .055, 6), x, y + .167, z);
    parts.at(iron, new THREE.SphereGeometry(.012, 8, 6), x, y + .2, z);
  }
  group.add(createParticles('halo', points.map(([x, y, z]) => [x, y + .085, z]), { color: 0xffb060, size: .42, opacity: .26 }));
}
