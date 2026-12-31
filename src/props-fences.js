// Clôtures à fils et grillages : fils tendus, barbelé, grillage losange, panneaux rigides, clôture
// électrique, ganivelle et potelets à cordage. Poteaux au choix, tracé libre, pose sur le relief.
import * as THREE from 'three';
import { bump, disposeTree, instances } from './props-kit.js';
import { drift, freshSnow } from './outdoor-kit.js';
import { photoMaterial, snowSlab } from './pbr-assets.js';
import { createParticles, fxUpdater, twinkle } from './motion-fx.js';
import { bucket, followGround } from './props-span-kit.js';
import { festoon, ironMaterial, woodMaterial } from './props-span-fittings.js';
import { fenceLayout } from './props-fence-layout.js';
import { FENCE_STYLES } from './props-fence-styles.js';

export function buildWireFence(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), parts = bucket(), H = p.height;
  const { posts, spans } = fenceLayout(p);
  const snow = p.snow ? freshSnow(context) : null;
  const wood = woodMaterial(context, p.color);
  const steel = ironMaterial(p.wireColor);
  steel.roughness = .38;
  const post = p.post === 'metal' ? ironMaterial(p.color) : p.post === 'concrete' ? photoMaterial(context, 'ashlar', { roughness: .95, tint: '#e4e0d6' }) : wood;

  // Poteaux : rondins effilés, tubes à chapeau ou piquets de béton. Les extrémités sont plus fortes.
  for (const [i, at] of posts.entries()) {
    const big = at.end ? 1.3 : 1, lean = p.post === 'wood' ? (bump(i, 3) - .5) * .045 : 0;
    const top = [at.x + lean, H + .06, at.z + lean * (bump(i, 5) - .5)];
    if (p.post === 'concrete') parts.box(post, .09 * big, H + .06, .09 * big, at.x, (H + .06) / 2, at.z, 0, 0, 'ashlar');
    else if (p.post === 'metal') {
      parts.rod(post, [at.x, -.02, at.z], top, .024 * big, .024 * big, 10);
      parts.at(post, new THREE.SphereGeometry(.03 * big, 10, 8), top[0], top[1], top[2]);
    } else parts.rod(post, [at.x, -.02, at.z], top, .058 * big, .046 * big, 9);
  }

  const kit = { group, parts, context, p, H, posts, spans, snow, wood, steel, post };
  FENCE_STYLES[p.style]?.(kit);

  if (snow) {
    const radius = p.post === 'metal' ? .075 : .13;
    instances(group, snowSlab(radius, radius, .045, 3), snow, posts.length, (i, o) => {
      o.position.set(posts[i].x, H + (p.post === 'metal' ? .11 : .085), posts[i].z); o.rotation.y = bump(i, 2) * 3;
    });
    // Neige accumulée au pied : petites congères répétées, qui suivent chacune le relief.
    const holder = new THREE.Group();
    drift(holder, snow, .42, .15, .045, 0, 0, 4);
    const geometry = holder.children[0].geometry, heaps = [];
    for (const span of spans) {
      const count = Math.max(1, Math.round(span.length / .55));
      for (let k = 0; k < count; k++) {
        const t = (k + .5) / count;
        heaps.push([span.a.x + (span.b.x - span.a.x) * t, span.a.z + (span.b.z - span.a.z) * t, Math.atan2(span.a.z - span.b.z, span.b.x - span.a.x)]);
      }
    }
    instances(group, geometry, snow, heaps.length, (i, o) => {
      o.position.set(heaps[i][0], 0, heaps[i][1]); o.rotation.y = heaps[i][2]; o.scale.set(.85 + .4 * bump(i, 6), .7 + .7 * bump(i, 7), 1);
    });
    if (posts.length) group.add(createParticles('glint', posts.map(at => [at.x, H + .14, at.z]), { color: 0xdfeaff, boost: 1.8, size: .04 }));
  }
  if (p.lights) for (const span of spans) festoon(group, [[span.a.x, H + .03, span.a.z], [span.b.x, H + .03, span.b.z]], .1, .13);

  parts.flush(group);
  const place = followGround(group);
  const lamps = twinkle(group), particles = fxUpdater(group);
  return {
    object: group,
    place,
    animate(time, settings) { lamps(time, settings); particles(time); },
    dispose: () => disposeTree(group),
  };
}
