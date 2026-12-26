// Horizon de la base vide : le même ciel et les mêmes massifs que la forêt de l'application.
import * as THREE from 'three';
import { createSky } from './sky.js';
import { createAlpineMaterial } from './alpine.js';
import { mountainGeometry } from './forest-scene.js';

// Heure bleue des photos d'hiver : zénith bleu soutenu, horizon bleu-violet à peine rosé.
const TINTS = { twilight: { base: 'blueHour', zenith: [.02, .065, .2], horizon: [.13, .16, .34], glow: [.24, .13, .15] } };

export function buildHorizon(spec, context = {}) {
  const p = spec.params, group = new THREE.Group();
  const sky = createSky(group, context.textures.moon(), { radius: 90 });
  const mood = sky.setMood(TINTS[p.mood]?.base ?? p.mood, p.moon);
  // Couleurs libres (par exemple relevées sur une photo), sinon la teinte propre à l'heure choisie.
  const linear = hex => new THREE.Color().setStyle(hex, THREE.SRGBColorSpace).toArray();
  const tint = p.custom ? { base: TINTS[p.mood]?.base ?? p.mood, zenith: linear(p.zenithColor), horizon: linear(p.horizonColor), glow: linear(p.glowColor) } : TINTS[p.mood];
  if (tint) for (const key of ['zenith', 'horizon', 'glow']) { sky.material.uniforms[key].value.setRGB(...tint[key]); }
  const light = tint?.horizon ?? mood.horizon;
  sky.material.uniforms.starsOn.value = { night: 1, blueHour: .12 }[p.mood] ?? 0;
  // Lumière du ciel : sans elle, la neige et les arbres restent noirs au crépuscule.
  const ambient = new THREE.HemisphereLight(new THREE.Color().setRGB(...light).lerp(new THREE.Color(1, 1, 1), .35), 0x3a4152, mood.ambient * p.light);
  group.add(ambient);
  // Le lointain se fond dans la couleur de l'horizon : sinon le sol vire au bleu nuit sous un ciel clair.
  let hazed = null; const original = new THREE.Color(), glow = tint?.glow ?? mood.glow ?? [0, 0, 0];
  const haze = new THREE.Color().setRGB(...light.map((value, i) => value + .6 * glow[i]));
  sky.mesh.onBeforeRender = (renderer, scene) => {
    if (!scene.fog || hazed) return;
    hazed = scene.fog; original.copy(hazed.color); hazed.color.copy(haze);
  };
  const owned = [sky.mesh.geometry, sky.material];
  if (p.mountains) {
    const rock = createAlpineMaterial();
    rock.userData.setMood(tint?.base ?? p.mood, p.moon);
    for (const [depth, peak, seed, z, y] of [[36, 9, 7, -62, -1.5], [30, 5, 19, -48, -1.2]]) {
      const range = new THREE.Mesh(mountainGeometry(170, depth, peak, seed, 1.05, .6), rock);
      range.position.set(0, y, z);
      group.add(range);
      owned.push(range.geometry);
    }
    owned.push(rock);
  }
  return {
    object: group,
    animate(time) { sky.material.uniforms.time.value = time; },
    dispose() { hazed?.color.copy(original); owned.forEach(item => item.dispose()); }
  };
}
