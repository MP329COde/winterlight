// Le sol enneigé a du relief et monte avec l'accumulation : sous une maison dont on voit l'intérieur, il
// percerait le plancher. Plutôt que de surélever la maison, on le découpe sous son emprise (invisible dehors).
import * as THREE from 'three';

export const MAX_CUTS = 16;
const zero = () => new THREE.Vector4();
export const houseCutUniforms = {
  // centre x, centre z, cosinus, sinus ; demi-largeur, demi-profondeur, sol de la maison, libre
  houseCutAt: { value: Array.from({ length: MAX_CUTS }, zero) },
  houseCutSize: { value: Array.from({ length: MAX_CUTS }, zero) },
  houseCutCount: { value: 0 }
};

// Emprises d'après les éléments posés : [{ spec, holder }] (le porteur suit la poignée en direct).
export function updateHouseCuts(items) {
  let count = 0;
  const put = (holder, x, z, width, depth) => {
    if (count >= MAX_CUTS) return;
    const turn = holder.rotation.y, c = Math.cos(turn), s = Math.sin(turn);
    const lx = x * holder.scale.x, lz = z * holder.scale.z;
    Object.assign(houseCutUniforms.houseCutAt.value[count], { x: holder.position.x + lx * c + lz * s, y: holder.position.z - lx * s + lz * c, z: c, w: s });
    // Le bord reste sous les murs : aucun trou visible à leur pied.
    Object.assign(houseCutUniforms.houseCutSize.value[count], { x: width / 2 * holder.scale.x - .06, y: depth / 2 * holder.scale.z - .06, z: holder.position.y, w: 0 });
    count++;
  };
  for (const { spec, holder } of items) {
    if (spec.hidden) continue;
    if (spec.type === 'customhouse' && spec.params.plan?.interior?.open !== false) for (const b of spec.params.plan?.blocks ?? []) put(holder, b.x, b.z, b.width, b.depth);
    else if (spec.type === 'house') put(holder, 0, 0, spec.params.width, spec.params.depth);
  }
  houseCutUniforms.houseCutCount.value = count;
}

export const HOUSE_CUT_PARS = `uniform vec4 houseCutAt[${MAX_CUTS}], houseCutSize[${MAX_CUTS}];
uniform int houseCutCount;`;
export const HOUSE_CUT_FRAGMENT = `for (int i = 0; i < ${MAX_CUTS}; i++) {
  if (i >= houseCutCount) break;
  vec2 d = vWorldPos.xz - houseCutAt[i].xy;
  vec2 local = vec2(d.x * houseCutAt[i].z - d.y * houseCutAt[i].w, d.x * houseCutAt[i].w + d.y * houseCutAt[i].z);
  if (abs(local.x) < houseCutSize[i].x && abs(local.y) < houseCutSize[i].y && abs(vWorldPos.y - houseCutSize[i].z) < 1.6) discard;
}`;
