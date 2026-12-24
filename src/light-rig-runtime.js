// Studio de lumière, côté rendu : les réglages sont posés juste avant l'image et retirés juste après. Le reste
// du moteur (respiration du feu, bougies, éléments) continue donc d'écrire ses propres valeurs sans les cumuler.
import * as THREE from 'three';
import { flameGeometry } from './props-kit.js';
import { createParticles } from './motion-fx.js';
import { globalOf, groupOf, isNeutralRig, lampsOf, motionLevel, rainbowHex, tinted, warmthTint } from './light-rig.js';

const FIRE = /campfire|brazier/, CANDLE = /^(candle|lantern)$/, STRINGS = /^(tree|stringlights|lightdecor|lightarch|lightstar|wreath|garden|marketstall|carousel|bandstand|yarddecor|timber|door|snowman|nutcracker|gift|present)$/;

/** Famille d'une lumière ou d'un matériau lumineux, d'après ses ancêtres ; null si elle ne se règle pas. */
export function lightGroupOf(object) {
  if (object.isHemisphereLight || object.isAmbientLight) return 'sky';
  if (object.isDirectionalLight) return 'moon';
  let element = '', path = '';
  for (let node = object; node; node = node.parent) {
    if (node.userData.lightGroup) return node.userData.lightGroup;
    element ||= node.userData.elementType ?? '';
    path += ` ${node.name}`;
  }
  if (/tree-lights|tree-star|garland-bulbs|string-light/.test(path)) return 'strings';
  if (/candle/.test(object.name) || (!element && /candle|lantern-\d/.test(path))) return 'candles';
  if (/fire-light|cabin-bounce|burning-logs|ember|ash-bed/.test(path) || object.name === 'fire' || FIRE.test(element)) return 'fire';
  if (CANDLE.test(element)) return 'candles';
  if (/^(house|window|glazing|frontdoor|door)$/.test(element) && !object.isLight) return /halo/.test(object.name) ? 'strings' : 'windows';
  if (/life-distant-cabin/.test(path)) return 'windows';
  if (element === 'tabletop') return 'candles';
  if (STRINGS.test(element)) return 'strings';
  if (object.isLight || element || /pendant|sconce|floor-lamp|reflection-lamp/.test(path)) return 'lamps';
  return null;
}
// Matériau qui émet assez pour être une source (le givre et les aiguilles ont une lueur de .03).
function glows(object, material) {
  if (material.emissive) return Math.max(material.emissive.r, material.emissive.g, material.emissive.b) * material.emissiveIntensity > .1 || !!material.userData.rigGlow;
  if (material.isMeshBasicMaterial) return material.colorWrite && /candle|filament|bulb|glow|reflection-lamp|flame/.test(`${object.name} ${object.parent?.name}`) || (material.blending === THREE.AdditiveBlending && !material.map);
  return !!material.uniforms && (/fx-halo|tree-star-glow|^fire$|^aurora$/.test(object.name));
}

const color = new THREE.Color(), rgb = [0, 0, 0], offset = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export function createLightRig() {
  let rig = {}, scene = null, lights = [], glowing = [], skies = [], dirty = true, neutral = true;
  let lamps = null, lampKey = '';
  const numbers = [], vectors = [];
  let halos = [];

  function collect() {
    dirty = false; lights = []; glowing = []; skies = []; dropHalos();
    const seen = new Set();
    let index = 0;
    scene.traverse(object => {
      if (object.isLight) { const group = lightGroupOf(object); if (group) lights.push({ light: object, group, seed: index++ }); return; }
      for (const material of Array.isArray(object.material) ? object.material : object.material ? [object.material] : []) {
        if (seen.has(material)) continue;
        if (material.uniforms?.moonDirection) { seen.add(material); skies.push(material); continue; }
        if (!glows(object, material)) continue;
        const group = object.name === 'aurora' ? 'sky' : lightGroupOf(object);
        if (group) { seen.add(material); glowing.push({ material, group, seed: index++ }); }
      }
    });
    // Voile de lumière dans l'air autour des sources proches : un nuage par famille, à sa couleur.
    scene.updateMatrixWorld();
    for (const group of ['fire', 'candles', 'lamps', 'strings']) {
      const own = lights.filter(item => item.group === group && !item.light.userData.userLamp && item.light.visible).slice(0, 24);
      if (!own.length || globalOf(rig, 'halo') <= 0) continue;
      const reach = { fire: 2.4, candles: .7, lamps: 1.5, strings: 1.8 }[group];
      const points = createParticles('halo', own.map(({ light }) => light.getWorldPosition(new THREE.Vector3())), { color: own[0].light.color.getHex(), size: reach, opacity: 0, name: 'rig-halo' });
      scene.add(points); halos.push({ points, group, reach });
    }
  }
  function dropHalos() {
    for (const { points } of halos) { points.removeFromParent(); points.geometry.dispose(); points.material.dispose(); }
    halos = [];
  }
  // Couleur et puissance d'une source à cet instant ; la couleur d'entrée est modifiée sur place.
  function shade(target, settings, time, seed) {
    const hex = settings.motion === 'rainbow' ? rainbowHex(time, seed) : settings.color;
    if (hex) { rgb[0] = target.r; rgb[1] = target.g; rgb[2] = target.b; target.setRGB(...tinted(rgb, hex), THREE.LinearSRGBColorSpace); }
    if (settings.warmth) { const [r, g, b] = warmthTint(settings.warmth); target.r *= r; target.g *= g; target.b *= b; }
    return settings.power * motionLevel(settings.motion, time, seed);
  }
  // Valeurs d'origine, remises après l'image.
  const keep = (holder, key, value) => { numbers.push(holder, key, holder[key]); holder[key] = value; };
  const keepAll = target => vectors.push(target, target.clone());

  function buildLamps(list) {
    lamps?.removeFromParent();
    lamps?.traverse(node => { node.geometry?.dispose(); node.material?.dispose?.(); if (node.isLight) node.dispose(); });
    lamps = null;
    if (!list.length) return;
    lamps = new THREE.Group(); lamps.name = 'user-lamps';
    list.forEach((lamp, i) => lamps.add(buildLamp(lamp, i)));
    scene.add(lamps);
  }

  return {
    get neutral() { return neutral; },
    /** Nouvelle scène : tout est à relever. */
    attach(next) { scene = next; lamps = null; lampKey = ''; halos = []; dirty = true; },
    /** Un élément a été ajouté ou reconstruit. */
    invalidate() { dirty = true; },
    /** Réglages : { shaders, shadows } dit si le nombre de lumières change et si les ombres sont à refaire. */
    set(next, settings) {
      const before = JSON.stringify([rig.moonTurn, rig.moonHeight]);
      rig = next ?? {};
      dirty = true;
      const list = lampsOf(rig, settings), key = JSON.stringify(list), count = lamps?.children.length ?? 0;
      const shadowing = l => l.filter(lamp => lamp.shadow).length;
      const previous = lampKey ? JSON.parse(lampKey) : [];
      const shaders = list.length !== count || shadowing(list) !== shadowing(previous);
      if (key !== lampKey) { buildLamps(list); lampKey = key; dirty = true; }
      neutral = isNeutralRig({ ...rig, lamps: undefined });
      return { shaders, shadows: shaders || key !== JSON.stringify(previous) || before !== JSON.stringify([rig.moonTurn, rig.moonHeight]) };
    },
    /** Familles présentes dans la scène, avec leur nombre de sources. */
    census() {
      if (!scene) return {};
      if (dirty) collect();
      const count = {};
      for (const { light, group } of lights) if (!light.userData.userLamp) count[group] = (count[group] ?? 0) + 1;
      for (const { group } of glowing) if (!count[group] || group === 'windows' || group === 'strings') count[group] = (count[group] ?? 0) + 1;
      return count;
    },
    before(time) {
      if (!scene || (neutral && !lamps)) return;
      if (dirty) collect();
      const turn = THREE.MathUtils.degToRad(globalOf(rig, 'moonTurn')), rise = globalOf(rig, 'moonHeight');
      const soft = globalOf(rig, 'shadowSoft'), depth = globalOf(rig, 'shadowDepth');
      // Direction de la lune : autour de la verticale, puis plus haut ou plus bas sur le même cercle.
      const swing = vector => {
        const length = vector.length(), flat = Math.hypot(vector.x, vector.z), height = Math.atan2(vector.y, flat || 1e-6);
        const target = THREE.MathUtils.clamp(rise >= 0 ? height + (1.45 - height) * rise : height + (height - .08) * rise, .06, 1.5);
        vector.setY(0).normalize().multiplyScalar(Math.cos(target) * length).setY(Math.sin(target) * length).applyAxisAngle(UP, turn);
      };
      for (const { light, group, seed } of lights) {
        const own = light.userData.userLamp, settings = own ?? groupOf(rig, group);
        keepAll(light.color);
        keep(light, 'intensity', light.intensity * (own ? motionLevel(own.motion, time, seed) : shade(light.color, settings, time, seed)));
        if (own?.motion === 'rainbow') light.color.setStyle(rainbowHex(time, seed), THREE.SRGBColorSpace);
        if (light.isDirectionalLight && (turn || rise)) {
          keepAll(light.position);
          offset.copy(light.position).sub(light.target.position); swing(offset);
          light.position.copy(light.target.position).add(offset);
        }
        if (light.castShadow && light.shadow) {
          if (soft !== 1) keep(light.shadow, 'radius', light.shadow.radius * soft);
          if (depth !== 1) keep(light.shadow, 'intensity', light.shadow.intensity * depth);
        }
      }
      for (const { material, group, seed } of glowing) {
        const settings = groupOf(rig, group), u = material.uniforms;
        const tint = material.emissive ?? (u ? u.color?.value : material.color);
        if (tint?.isColor) keepAll(tint);
        const level = shade(tint?.isColor ? tint : color, settings, time, seed);
        if (material.emissive) keep(material, 'emissiveIntensity', material.emissiveIntensity * level);
        else if (u) { const dose = u.brightness ?? u.intensity ?? u.opacity; if (dose) keep(dose, 'value', dose.value * level); }
        else material.color.multiplyScalar(level);
      }
      const sky = groupOf(rig, 'sky'), moon = groupOf(rig, 'moon');
      keep(scene, 'environmentIntensity', scene.environmentIntensity * sky.power);
      for (const material of skies) {
        const u = material.uniforms, at = u.moonDirection.value;
        if (turn || rise) { keepAll(at); swing(at); }
        if (u.moonBrightness) keep(u.moonBrightness, 'value', u.moonBrightness.value * Math.min(2, moon.power));
      }
      const veil = globalOf(rig, 'halo');
      for (const { points, group, reach } of halos) {
        const settings = groupOf(rig, group), u = points.material.uniforms;
        points.visible = veil > 0 && settings.power > 0;
        u.opacity.value = veil * .3 * Math.min(1.6, settings.power) * motionLevel(settings.motion, time);
        u.size.value = reach * (1 + veil);
      }
    },
    after() {
      // Dans l'ordre inverse : une valeur touchée deux fois retrouve bien l'originale.
      for (let i = numbers.length - 3; i >= 0; i -= 3) numbers[i][numbers[i + 1]] = numbers[i + 2];
      for (let i = vectors.length - 2; i >= 0; i -= 2) vectors[i].copy(vectors[i + 1]);
      numbers.length = vectors.length = 0;
    },
    dispose() { if (scene) { buildLamps([]); dropHalos(); } scene = null; }
  };
}

// Lampe de l'utilisateur : la source et, au choix, un luminaire visible dont le matériau suit la couleur.
function buildLamp(lamp, index) {
  const group = new THREE.Group(); group.name = `user-lamp-${index + 1}`;
  group.position.set(lamp.at[0], lamp.at[1] + lamp.height, lamp.at[2]);
  const hue = new THREE.Color().setStyle(lamp.color, THREE.SRGBColorSpace);
  const light = new THREE.PointLight(hue, 5 * lamp.power, lamp.reach, 2);
  light.name = 'user-lamp-light'; light.userData.userLamp = { motion: lamp.motion }; light.castShadow = lamp.shadow;
  Object.assign(light.shadow.camera, { near: .12, far: lamp.reach }); light.shadow.mapSize.set(512, 512);
  light.shadow.bias = -.002; light.shadow.normalBias = .03; light.shadow.radius = 4;
  group.add(light);
  const lit = power => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: hue, emissiveIntensity: power * Math.min(1.6, .4 + lamp.power * .6), roughness: .6 });
  const part = (geometry, material, y = 0) => { const m = new THREE.Mesh(geometry, material); m.position.y = y; m.castShadow = false; m.name = 'user-lamp-glow'; m.userData.lightGroup = 'user'; group.add(m); return m; };
  if (lamp.look === 'globe') part(new THREE.SphereGeometry(.1, 32, 20), lit(2.4));
  else if (lamp.look === 'paper') {
    const body = new THREE.SphereGeometry(.2, 40, 30), at = body.attributes.position;
    for (let i = 0; i < at.count; i++) { const rib = 1 + .035 * Math.cos(at.getY(i) * 5 * Math.PI * 9); at.setX(i, at.getX(i) * rib); at.setZ(i, at.getZ(i) * rib); }
    body.computeVertexNormals(); part(body, lit(1.1));
  } else if (lamp.look === 'candle') {
    part(new THREE.CylinderGeometry(.045, .047, .16, 28), new THREE.MeshPhysicalMaterial({ color: 0xf3e8d2, roughness: .5, emissive: hue, emissiveIntensity: .12 }), -.1);
    part(flameGeometry(.016, .07), new THREE.MeshBasicMaterial({ color: hue.clone().multiplyScalar(4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), -.01);
  } else if (lamp.look === 'star') {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? .075 : .18, a = i * Math.PI / 5 + Math.PI / 2; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    shape.closePath();
    part(new THREE.ExtrudeGeometry(shape, { depth: .03, bevelEnabled: true, bevelSize: .02, bevelThickness: .03, bevelSegments: 2 }).translate(0, 0, -.015), lit(1.8));
  }
  if (lamp.look !== 'none') group.add(createParticles('halo', [[0, 0, 0]], { color: hue.getHex(), size: .75, opacity: .32 * Math.min(1.5, lamp.power) }));
  return group;
}
