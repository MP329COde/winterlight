import * as THREE from 'three';
import { accumulate, jitterOffsets, resolve } from './photo-bake.js';

// Éclairage « photo » du moteur, cumulé sur les sous-images d'une même image (caméra fixe) :
// ombres douces (chaque source a une taille), lumière qui rebondit sur les surfaces (sources
// virtuelles posées là où la lumière frappe), guirlandes qui éclairent réellement, et flou
// d'objectif par déplacement de la lentille. Aucune passe seule n'est jolie : c'est leur moyenne.
// Tout est tiré d'une suite fixe : d'une image à l'autre d'une boucle, rien ne scintille.
const BOUNCE_LIGHTS = 2;
export const halton = (i, base) => { let f = 1, r = 0; for (i += 1; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); } return r; };
export const sphere = (u, v, out) => { const z = 1 - 2 * u, r = Math.sqrt(Math.max(0, 1 - z * z)), a = 2 * Math.PI * v; return out.set(r * Math.cos(a), r * Math.sin(a), z); };

// Taille apparente des sources (mètres) : un feu ou un abat-jour ne projette pas une ombre nette.
const SOURCE_RADIUS = [[/fire-light/, .18], [/candle/, .025], [/pendant|floor-lamp/, .16], [/key-light/, .7], [/tree-lights/, .25], [/(?:)/, .12]];
const radiusOf = name => SOURCE_RADIUS.find(([pattern]) => pattern.test(name))[1];
// Teinte moyenne renvoyée par les grandes surfaces : les textures calculées ne gardent pas leurs pixels.
const ALBEDO = [[/floor|plank|parquet/, [.30, .17, .09]], [/wainscot|log|wood|door|frame|mantel/, [.24, .13, .07]],
  [/wall|ceiling|plaster/, [.42, .33, .23]], [/rug|carpet/, [.30, .14, .09]], [/snow/, [.82, .86, .94]], [/stone|hearth|brick|firebox/, [.22, .17, .13]]];

// Remplissage de pièce : la lumière renvoyée par le côté situé derrière la caméra. Très large source, donc
// ombres très douces (contact sous les objets) et plus de recoins bouchés au noir.
export const ROOM_FILL = { fireplace: .5, tree: .55, cabin: 1.1 };

// Étalonnage de la photo : la lumière cumulée est plus douce, le halo et l'exposition se retiennent.
const EXPOSURE = { fireplace: .92, tree: .94, cabin: 1.25, forest: 1.05, night: 1.05 };
export const photoSettings = (settings, kind) => ({ ...settings, dof: false, exposure: settings.exposure * (EXPOSURE[kind] ?? 1),
  contrast: settings.contrast + .03, bloomStrength: settings.bloomStrength * .3, saturation: settings.saturation * 1.03, vignette: .3, interior: kind in ROOM_FILL });

// Surfaces opaques qui renvoient la lumière (ni voiles, ni flammes, ni vitres).
export function isPhotoSurface(object) {
  if (!object.isMesh || /shadow-proxy|haze|halo|glass|flame|fire$|sky/.test(object.name)) return false;
  const material = [].concat(object.material)[0];
  return !!material?.isMeshStandardMaterial && !material.transparent;
}
export function albedoOf(mesh) {
  const material = [].concat(mesh.material)[0];
  const known = ALBEDO.find(([pattern]) => pattern.test(mesh.name) || pattern.test(mesh.parent?.name ?? ''));
  if (known && material.map) return new THREE.Color().setRGB(...known[1]);
  return material.color.clone().multiplyScalar(material.map ? .4 : 1);
}

// Le même étalonnage pour le temps réel : l'exposition, le contraste et le halo suivent la photo ; le vignettage
// garde le réglage de l'utilisateur (la valeur par défaut, .24, donne le .3 de la photo). Le flou d'objectif de la
// photo est très léger : la passe de flou du temps réel, bien plus forte, est ramenée à cette mesure.
export const liveSettings = (settings, kind) => ({ ...photoSettings(settings, kind), dof: settings.dof, lens: LIVE_LENS,
  vignette: Math.min(1, settings.vignette * 1.25) });
const LIVE_LENS = .3;

export class PhotoLight {
  constructor(engine, { bounce = .4, garland = .55, lens = null } = {}) {
    this.engine = engine; this.scene = engine.scene; this.camera = engine.camera;
    this.gain = { bounce: engine.sceneKind === 'cabin' ? bounce * 1.8 : bounce, garland };
    this.restore = [];
    this.scene.updateMatrixWorld(true);
    this.ray = new THREE.Raycaster();
    this.surfaces = [];
    const sources = [], muted = [], bulbs = [];
    // Les lumières d'un groupe n'ont pas toutes un nom : celui du groupe les désigne.
    const label = object => object.name || object.parent?.name || '';
    this.scene.traverseVisible(object => {
      if (isPhotoSurface(object)) this.surfaces.push(object);
      if (object.isInstancedMesh && /led-glass|garland-bulbs/.test(object.name)) bulbs.push(object);
      if (!object.isLight || object.userData.photo) return;
      // Les faux rebonds posés à la main laissent la place aux rebonds calculés.
      if (/photo-bounce|cabin-bounce/.test(label(object))) muted.push([object, 0]);
      else if (object.isHemisphereLight) muted.push([object, .85]);
      else if (/tree-lights/.test(label(object))) muted.push([object, .75]);
      if (object.isPointLight || object.isSpotLight || object.isDirectionalLight) sources.push(object);
    });
    // Les animations réécrivent certaines intensités à chaque image : le dosage est reposé à chaque sous-image.
    this.muted = muted.map(([light, factor]) => ({ light, factor, base: light.intensity, set: null }));
    this.dose();
    this.restore.push(() => { for (const m of this.muted) if (m.light.intensity === m.set) m.light.intensity = m.base; });
    this.sources = sources.map(light => ({ light, home: light.position.clone(), world: light.getWorldPosition(new THREE.Vector3()), radius: radiusOf(label(light)), shadow: light.shadow?.radius }));
    // La source se déplace déjà d'une sous-image à l'autre : c'est elle qui fait la pénombre. Un flou plus court
    // suffit à relier les passes ; entier, il s'y ajouterait et noierait les contacts.
    for (const { light, shadow } of this.sources) if (light.shadow) {
      light.shadow.radius = shadow * .6; this.restore.push(() => { light.shadow.radius = shadow; });
    }
    this.bulbs = [];
    const matrix = new THREE.Matrix4(), point = new THREE.Vector3();
    for (const mesh of bulbs) for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      if (Math.abs(matrix.determinant()) > 1e-12) this.bulbs.push(point.setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld).clone());
    }
    // Ordre pseudo-aléatoire fixe : deux passes voisines éclairent des ampoules éloignées.
    this.bulbs = this.bulbs.map((p, i) => [halton(i, 5), p]).sort((a, b) => a[0] - b[0]).map(entry => entry[1]);
    this.added = [];
    // Abat-jour ouverts : la lumière sort franchement par le haut et le bas, le tissu n'en diffuse qu'une partie.
    this.scene.traverseVisible(object => {
      if (object.name !== 'floor-lamp-shade') return;
      const at = object.getWorldPosition(new THREE.Vector3());
      const lamp = this.sources.find(s => /floor-lamp/.test(s.light.name) && s.world.distanceTo(at) < .6)?.light;
      if (!lamp) return;
      for (const [way, angle, share] of [[1, .84, 1.1], [-1, .98, .7]]) {
        const cone = new THREE.SpotLight(lamp.color, lamp.intensity * share, lamp.distance, angle, .35, 2);
        cone.name = 'photo-lamp-cone'; cone.userData.photo = true;
        cone.position.copy(at); cone.target.position.copy(at).y += way;
        this.scene.add(cone, cone.target); this.added.push(cone, cone.target);
        cone.target.updateMatrixWorld();
      }
      const before = lamp.intensity; lamp.intensity = before * .7; this.restore.push(() => { lamp.intensity = before; });
    });
    this.fill = ROOM_FILL[engine.sceneKind] ? this.roomFill(ROOM_FILL[engine.sceneKind]) : null;
    this.emitters = this.sources.filter(s => (s.light.isPointLight || s.light.isSpotLight) && s.light.intensity > .05 && !/photo-bounce|cabin-bounce/.test(label(s.light)));
    this.bounces = Array.from({ length: BOUNCE_LIGHTS }, (_, i) => this.spot(`photo-gi-${i}`, i === 0 ? 768 : 512));
    this.garlandLight = this.bulbs.length ? this.point('photo-garland') : null;
    // Lentille : ouverture en mètres et distance nette mesurée devant la caméra.
    const interior = engine.sceneKind === 'fireplace' || engine.sceneKind === 'tree';
    this.lens = lens ?? (interior ? .02 : .007);
    this.focus = this.measureFocus();
    this.home = this.camera.position.clone();
  }

  spot(name, size) {
    const light = new THREE.SpotLight(0xffffff, 0, 0, 1.45, 1, 2);
    light.name = name; light.userData.photo = true; light.castShadow = true;
    light.shadow.mapSize.set(size, size); light.shadow.bias = -.002; light.shadow.normalBias = .03; light.shadow.radius = 6; light.shadow.camera.near = .05;
    this.scene.add(light, light.target); this.added.push(light, light.target);
    return light;
  }

  roomFill(intensity) {
    const light = new THREE.DirectionalLight(0xffe4c8, intensity);
    light.name = 'photo-fill'; light.userData.photo = true; light.castShadow = true;
    light.target.position.set(0, .5, -2);
    const shadow = light.shadow;
    shadow.mapSize.set(1024, 1024); shadow.bias = -.0006; shadow.normalBias = .03; shadow.radius = 5;
    Object.assign(shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
    shadow.camera.updateProjectionMatrix();
    this.scene.add(light, light.target); this.added.push(light, light.target);
    light.target.updateMatrixWorld();
    return light;
  }

  point(name) {
    const light = new THREE.PointLight(0xffa04a, 0, 6, 2);
    light.name = name; light.userData.photo = true; light.castShadow = true;
    light.shadow.mapSize.set(512, 512); light.shadow.bias = -.003; light.shadow.normalBias = .025; light.shadow.camera.near = .03;
    this.scene.add(light); this.added.push(light);
    return light;
  }

  measureFocus() {
    const hits = [];
    for (const [x, y] of [[0, 0], [0, -.25], [-.15, -.15], [.15, -.15]]) {
      this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
      const hit = this.ray.intersectObjects(this.surfaces, false)[0];
      if (hit) hits.push(hit.distance);
    }
    hits.sort((a, b) => a - b);
    return hits[hits.length >> 1] || 10;
  }

  dose() {
    for (const m of this.muted) {
      if (m.light.intensity !== m.set) m.base = m.light.intensity;
      m.light.intensity = m.set = m.base * m.factor;
    }
  }

  // Pose la sous-image i ; (jx, jy) est le décalage d'anticrénelage en pixels.
  sample(i, width, height, jx = 0, jy = 0) {
    this.dose();
    const offset = new THREE.Vector3();
    for (const [n, source] of this.sources.entries()) {
      const { light, home, radius } = source;
      sphere(halton(i + n * 7, 2), halton(i + n * 11, 3), offset).multiplyScalar(radius * Math.cbrt(halton(i + n * 13, 5)));
      light.position.copy(home).add(offset);
    }
    if (this.fill) this.fill.position.set((halton(i, 13) - .5) * 2, .3 + halton(i, 17) * .9, .5 + halton(i, 19) * .6)
      .normalize().multiplyScalar(18).add(this.fill.target.position);
    this.placeBounces(i);
    if (this.garlandLight) {
      const bulb = this.bulbs[i % this.bulbs.length];
      this.garlandLight.position.copy(bulb);
      this.garlandLight.intensity = Math.min(9, this.bulbs.length * .035) * this.gain.garland;
    }
    // Lentille : la caméra se déplace dans l'ouverture, le plan net reste immobile à l'image.
    const r = this.lens * Math.sqrt(halton(i, 7)), a = 2 * Math.PI * halton(i, 11), dx = r * Math.cos(a), dy = r * Math.sin(a);
    this.camera.position.copy(this.home);
    this.camera.translateX(dx); this.camera.translateY(dy);
    const pixels = height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) / this.focus;
    this.camera.setViewOffset(width, height, jx - dx * pixels, jy + dy * pixels, width, height);
    this.camera.updateMatrixWorld();
    this.engine.renderer.shadowMap.needsUpdate = true;
  }

  placeBounces(i) {
    const total = this.emitters.reduce((sum, s) => sum + s.light.intensity, 0);
    for (const [k, bounce] of this.bounces.entries()) {
      bounce.intensity = 0;
      if (!total) continue;
      const n = i * BOUNCE_LIGHTS + k;
      let pick = halton(n, 13) * total, source = this.emitters[0];
      for (const s of this.emitters) { source = s; if ((pick -= s.light.intensity) <= 0) break; }
      const direction = sphere(halton(n, 2), halton(n, 3), new THREE.Vector3());
      if (source.light.isSpotLight) {
        const aim = source.light.target.getWorldPosition(new THREE.Vector3()).sub(source.world).normalize();
        direction.multiplyScalar(Math.sin(source.light.angle)).add(aim).normalize();
      }
      this.ray.set(source.world, direction);
      this.ray.near = .15; this.ray.far = 25;
      const hit = this.ray.intersectObjects(this.surfaces, false)[0];
      this.ray.near = 0; this.ray.far = Infinity;
      if (!hit?.face) continue;
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      if (normal.dot(direction) > 0) normal.negate();
      const color = albedoOf(hit.object).multiply(source.light.color);
      const power = Math.max(color.r, color.g, color.b);
      if (power <= 0) continue;
      bounce.color.copy(color).multiplyScalar(1 / power);
      // Une surface mate renvoie son flux sur un demi-espace : intensité = 4 I ρ, partagée entre les rebonds.
      bounce.intensity = 4 * total * power * this.gain.bounce / BOUNCE_LIGHTS;
      bounce.position.copy(hit.point).addScaledVector(normal, .4);
      bounce.target.position.copy(bounce.position).add(normal);
      bounce.target.updateMatrixWorld();
    }
  }

  // Remet la scène comme avant la sous-image (les animations reprennent leurs positions).
  release() {
    for (const { light, home } of this.sources) light.position.copy(home);
    this.camera.position.copy(this.home);
    this.camera.clearViewOffset();
    this.camera.updateMatrixWorld();
  }

  dispose() {
    this.release();
    for (const object of this.added) { this.scene.remove(object); object.dispose?.(); }
    for (const undo of this.restore) undo();
    this.engine.renderer.shadowMap.needsUpdate = true;
  }
}

// Grain de pellicule : la moyenne des passes l'efface, il est reposé à la fin (plus fort dans les ombres).
export function filmGrain(pixels, width, amount = 5) {
  for (let i = 0; i < pixels.length; i += 4) {
    const n = i / 4, x = n % width, y = (n / width) | 0;
    const noise = (((Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) >>> 0) % 1009) / 1009
      + (((Math.imul(x + 17, 2246822519) ^ Math.imul(y + 29, 3266489917)) >>> 0) % 997) / 997 - 1;
    const d = noise * amount * (1 - .6 * pixels[i + 1] / 255);
    pixels[i] += d; pixels[i + 1] += d; pixels[i + 2] += d;
  }
}

// Une photo fixe de la scène, cumulée sur `samples` sous-images.
export async function renderPhotoStill(engine, { width = 1920, height = 1080, samples = 64, options, onProgress = () => {} } = {}) {
  const gl = engine.renderer.getContext();
  const pixels = new Uint8Array(width * height * 4), linear = new Float32Array(width * height * 4), output = new Uint8ClampedArray(width * height * 4);
  const jitters = jitterOffsets(samples);
  await engine.textures?.ready();
  const running = engine.running;
  engine.running = false;
  const id = engine.beginBake(width, height);
  let photo = null;
  try {
    engine.post.apply(engine.scene, engine.camera, photoSettings(engine.settings, engine.sceneKind));
    engine.renderFrame();
    photo = new PhotoLight(engine, options);
    for (let s = 0; s < samples; s++) {
      // Temps arrêté : sans cela les horloges propres (poussières, lueurs) suivent l'heure réelle et filent en traits.
      engine.advance(0);
      photo.sample(s, width, height, ...jitters[s]);
      engine.renderFrame();
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      accumulate(linear, pixels);
      photo.release();
      onProgress((s + 1) / samples);
      if (s % 2) await new Promise(resolve => setTimeout(resolve, 0));
    }
    resolve(linear, width, height, samples, true, output);
    filmGrain(output, width);
  } finally {
    photo?.dispose();
    engine.applyPost();
    engine.running = running;
    engine.endBake(id);
    if (running) engine.schedule();
  }
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  canvas.getContext('2d').putImageData(new ImageData(output, width, height), 0, 0);
  return canvas;
}
