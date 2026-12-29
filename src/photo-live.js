import * as THREE from 'three';
import { ROOM_FILL, albedoOf, halton, isPhotoSurface, sphere } from './photo-light.js';

// Lumière « photo » du mode temps réel : la moyenne des passes de PhotoLight, calculée une fois et résumée.
// - remplissage de pièce et rebonds : une sonde (harmoniques sphériques). Elle remplace des dizaines de sources
//   par neuf coefficients, sans boucle de lumière ni carte d'ombre de plus ; l'occlusion ambiante du
//   post-traitement assombrit les contacts ;
// - guirlandes : leur lueur est confiée aux lumières déjà posées dans le sapin ;
// - lampadaire : deux cônes, comme dans la photo ;
// - ombres : bords élargis, sur les cartes existantes.
// Rien ne varie au hasard d'une image à l'autre, donc rien ne scintille. Tout est posé juste avant l'image et
// retiré juste après (comme le studio de lumière) : la scène n'en garde jamais trace, même si le rendu échoue.
export const LIVE_BOUNCE = .4, LIVE_GARLAND = .55;
const RAYS = 24, EMITTERS = 4, POINTS = 8;
// Dans l'éditeur, les éléments bougent sans prévenir : le relevé est repris de temps en temps (ms).
const EDIT_SURVEY = 2000;
// Sources trop petites pour que leur rebond se voie, et faux rebonds déjà placés à la main.
const MINOR = /candle-light|photo-bounce|cabin-bounce/;
// Intensité d'une lumière de sapin quand sa guirlande est pleinement allumée (christmas-tree.js).
const STRING_FULL = 2;
// Même dosage des lumières du sapin que PhotoLight : la guirlande éclaire par ailleurs.
const STRING_DOSE = .75;
const MASK_SOFTNESS = 1.4, SOFTNESS_LIMIT = 9;

const basis = new Array(9).fill(0), color = new THREE.Color();
/** Ajoute à `out` (9 vecteurs) la lumière venue de `direction` (unitaire), d'éclairement (r, g, b). */
export function addDirection(out, direction, r, g, b) {
  THREE.SphericalHarmonics3.getBasisAt(direction, basis);
  for (let j = 0; j < 9; j++) { out[j].x += basis[j] * r; out[j].y += basis[j] * g; out[j].z += basis[j] * b; }
}
export const emptyHarmonics = () => Array.from({ length: 9 }, () => new THREE.Vector3());

/** Remplissage de pièce : les mêmes tirages que PhotoLight.sample, déjà moyennés. */
export function fillHarmonics(intensity, samples = 64) {
  const out = emptyHarmonics(), tint = new THREE.Color(0xffe4c8), at = new THREE.Vector3();
  for (let i = 0; i < samples; i++) {
    at.set((halton(i, 13) - .5) * 2, .3 + halton(i, 17) * .9, .5 + halton(i, 19) * .6).normalize();
    addDirection(out, at, tint.r * intensity / samples, tint.g * intensity / samples, tint.b * intensity / samples);
  }
  return out;
}

/** Part des ampoules confiée à chaque lumière de sapin : la plus proche les prend. Somme : 1 (ou 0 sans lumière). */
export function garlandShares(bulbs, lights) {
  const shares = lights.map(() => 0);
  if (!lights.length) return shares;
  for (const bulb of bulbs) {
    let best = 0, near = Infinity;
    for (const [i, at] of lights.entries()) { const d = bulb.distanceToSquared(at); if (d < near) { near = d; best = i; } }
    shares[best] += 1 / bulbs.length;
  }
  return shares;
}

const CONES = [[1, .84, 1.1], [-1, .98, .7]]; // sens, ouverture, part : ceux de PhotoLight

export class PhotoLive {
  constructor() {
    this.scene = null; this.dirty = true; this.posed = null;
    // Version réduite (machine à la peine) : la sonde seule, sans ombre ni cône de plus. Moins de lumières par pixel
    // que la scène d'origine, et la même ambiance.
    this.reduced = false;
    // Groupe attaché à la scène pendant le rendu seulement : ni l'éditeur, ni l'export, ni la libération d'une
    // scène ne le voient. Il sert d'une scène à l'autre.
    this.group = new THREE.Group(); this.group.name = 'photo-live';
    this.probe = new THREE.LightProbe(); this.probe.name = 'photo-live-probe';
    this.probe.userData.photo = true;
    this.group.add(this.probe);
    this.cones = []; this.emitters = []; this.muted = []; this.strings = []; this.soft = [];
    this.keep = []; this.watched = null;
  }

  /** Scène changée ou décor modifié : le relevé est refait à la prochaine image. */
  invalidate() { this.dirty = true; }

  survey(engine) {
    const { scene, camera, sceneKind: kind } = engine;
    this.scene = scene; this.dirty = false; this.surveyedAt = performance.now();
    this.watch(engine, scene);
    scene.updateMatrixWorld();
    // Essayé aussi avec une moitié dirigée et ombrée : une carte de plus, sans différence visible.
    this.fill = fillHarmonics(ROOM_FILL[kind] ?? 0);
    this.muted = []; this.strings = []; this.soft = [];
    const surfaces = [], sources = [], bulbs = [], shades = [], matrix = new THREE.Matrix4();
    scene.traverseVisible(object => {
      // Seules les grandes surfaces renvoient assez de lumière ; un lancer sur les aiguilles coûterait des secondes.
      if (isPhotoSurface(object) && !object.isInstancedMesh && !object.isSkinnedMesh && large(object)) surfaces.push(object);
      if (object.isInstancedMesh && /led-glass|garland-bulbs/.test(object.name)) for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, matrix);
        if (Math.abs(matrix.determinant()) > 1e-12) bulbs.push(new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(object.matrixWorld));
      }
      if (object.name === 'floor-lamp-shade') shades.push(object);
      if (!object.isLight || object.userData.photo) return;
      if (/photo-bounce|cabin-bounce/.test(object.name || object.parent?.name || '')) this.muted.push([object, 0]);
      else if (object.isHemisphereLight) this.muted.push([object, .85]);
      if (!object.isPointLight && !object.isSpotLight) return;
      const parent = object.parent?.name ?? '';
      if (parent === 'tree-lights') this.strings.push({ light: object, at: object.getWorldPosition(new THREE.Vector3()), extra: 0 });
      // Bord des ombres d'une source étendue : pris sur la carte existante, qui reste figée.
      if (object.castShadow && object.isPointLight) this.soft.push(object);
      if (!MINOR.test(object.name) && !MINOR.test(parent)) sources.push(object);
    });
    const power = Math.min(9, bulbs.length * .035) * LIVE_GARLAND;
    garlandShares(bulbs, this.strings.map(s => s.at)).forEach((share, i) => { this.strings[i].extra = share * power; });
    this.poseCones(this.reduced ? [] : shades, sources);
    this.emitters = this.measureBounces(sources, surfaces, camera, LIVE_BOUNCE * (kind === 'cabin' ? 1.8 : 1));
  }

  // La capture des reflets dessine la scène entre deux images, hors de before / after. Le groupe y est présent mais
  // éteint : le nombre de lumières reste le même (sinon tous les matériaux seraient compilés une seconde fois, avec
  // un à-coup) et les reflets, que les photos fixes partagent, ne changent pas.
  // Les crochets déjà posés sur la scène (animation des animaux, src/life-common.js) sont toujours appelés.
  watch(engine, scene) {
    if (this.watched === scene) return;
    this.watched = scene;
    const { onBeforeRender, onAfterRender } = scene;
    let dark = false;
    scene.onBeforeRender = (...args) => {
      onBeforeRender?.apply(scene, args);
      if (this.posed || dark || this.scene !== scene || !engine.photoLight?.()) return;
      for (const c of this.probe.sh.coefficients) c.set(0, 0, 0);
      for (const { cone } of this.cones) cone.intensity = 0;
      scene.add(this.group); this.group.updateMatrixWorld(true); dark = true;
    };
    scene.onAfterRender = (...args) => {
      if (dark) { dark = false; scene.remove(this.group); }
      onAfterRender?.apply(scene, args);
    };
  }

  poseCones(shades, sources) {
    for (const { cone } of this.cones) { this.group.remove(cone, cone.target); cone.dispose(); }
    this.cones = [];
    const at = new THREE.Vector3();
    for (const shade of shades) {
      shade.getWorldPosition(at);
      const lamp = sources.find(l => /floor-lamp/.test(l.name) && l.getWorldPosition(new THREE.Vector3()).distanceTo(at) < .6);
      if (!lamp) continue;
      for (const [way, angle, share] of CONES) {
        const cone = new THREE.SpotLight(0xffffff, 0, lamp.distance, angle, .35, 2);
        cone.name = 'photo-lamp-cone'; cone.userData.photo = true;
        this.group.add(cone, cone.target); this.cones.push({ cone, lamp, share, shade, way });
      }
    }
    this.lamps = [...new Set(this.cones.map(c => c.lamp))];
  }

  // Rebonds : là où la lumière de chaque source frappe, une surface mate la renvoie. Au lieu de poser une source
  // par point (PhotoLight), leur éclairement moyen aux points vus par la caméra est rangé dans la sonde, par
  // source et pour une intensité de 1 : il suit ensuite le feu et les lampes sans aucun nouveau lancer.
  measureBounces(sources, surfaces, camera, gain) {
    const ray = new THREE.Raycaster(), points = [], direction = new THREE.Vector3(), aim = new THREE.Vector3();
    for (let i = 0; i < POINTS; i++) {
      ray.setFromCamera(new THREE.Vector2(halton(i, 2) * 1.8 - .9, halton(i, 3) * 1.6 - .9), camera);
      const hit = ray.intersectObjects(surfaces, false)[0];
      if (hit) points.push(hit.point.addScaledVector(ray.ray.direction, -.3));
    }
    if (!points.length) return [];
    ray.near = .15; ray.far = 25;
    const strongest = [...sources].sort((a, b) => b.intensity - a.intensity).slice(0, EMITTERS);
    return strongest.map((light, n) => {
      const harmonics = emptyHarmonics(), from = light.getWorldPosition(new THREE.Vector3());
      for (let i = 0; i < RAYS; i++) {
        sphere(halton(i + n * 7, 2), halton(i + n * 7, 3), direction);
        if (light.isSpotLight) {
          light.target.getWorldPosition(aim).sub(from).normalize();
          direction.multiplyScalar(Math.sin(light.angle)).add(aim).normalize();
        }
        ray.set(from, direction);
        const hit = ray.intersectObjects(surfaces, false)[0];
        if (!hit?.face) continue;
        const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        if (normal.dot(direction) > 0) normal.negate();
        const at = hit.point.addScaledVector(normal, .4), albedo = albedoOf(hit.object);
        for (const point of points) {
          aim.copy(at).sub(point);
          const distance = Math.max(1, aim.length()), facing = -aim.normalize().dot(normal);
          if (facing <= 0) continue;
          const e = 4 * gain * facing / (distance * distance * RAYS * points.length);
          addDirection(harmonics, aim, albedo.r * e, albedo.g * e, albedo.b * e);
        }
      }
      return { light, harmonics };
    });
  }

  /** Pose la lumière photo pour cette image. Sans effet si elle l'est déjà. */
  before(engine, reduced = false) {
    if (this.posed) return;
    if (reduced !== this.reduced) { this.reduced = reduced; this.dirty = true; }
    if (engine.editing && performance.now() - this.surveyedAt > EDIT_SURVEY) this.dirty = true;
    if (this.dirty || this.scene !== engine.scene) this.survey(engine);
    const keep = (holder, key, value) => { this.keep.push(holder, key, holder[key]); holder[key] = value; };
    const sh = this.probe.sh.coefficients;
    for (let j = 0; j < 9; j++) sh[j].copy(this.fill[j]);
    for (const { light, harmonics } of this.emitters) {
      if (!light.visible || light.intensity <= 0) continue;
      color.copy(light.color).multiplyScalar(light.intensity);
      for (let j = 0; j < 9; j++) { const h = harmonics[j]; sh[j].x += h.x * color.r; sh[j].y += h.y * color.g; sh[j].z += h.z * color.b; }
    }
    for (const { cone, lamp, share, shade, way } of this.cones) {
      shade.getWorldPosition(cone.position); cone.target.position.copy(cone.position).y += way;
      cone.color.copy(lamp.color); cone.intensity = lamp.visible ? lamp.intensity * share : 0;
    }
    for (const lamp of this.lamps ?? []) keep(lamp, 'intensity', lamp.intensity * .7);
    for (const [light, factor] of this.muted) keep(light, 'intensity', light.intensity * factor);
    // L'extinction ou le clignotement de la guirlande vaut aussi pour la part ajoutée.
    for (const { light, extra } of this.strings) keep(light, 'intensity', light.intensity * STRING_DOSE + extra * Math.min(1, light.intensity / STRING_FULL));
    for (const light of this.soft) keep(light.shadow, 'radius', Math.min(Math.max(SOFTNESS_LIMIT, light.shadow.radius), light.shadow.radius * MASK_SOFTNESS));
    engine.scene.add(this.group);
    this.posed = engine.scene;
  }

  /** Retire tout et rend chaque valeur, dans l'ordre inverse. */
  after() {
    if (!this.posed) return;
    this.posed.remove(this.group);
    this.posed = null;
    for (let i = this.keep.length - 3; i >= 0; i -= 3) this.keep[i][this.keep[i + 1]] = this.keep[i + 2];
    this.keep.length = 0;
  }

  dispose() {
    this.after();
    for (const { cone } of this.cones) { this.group.remove(cone, cone.target); cone.dispose(); }
    this.cones = []; this.emitters = []; this.muted = []; this.strings = []; this.soft = []; this.lamps = [];
    this.scene = null; this.dirty = true;
  }
}

const sizes = new THREE.Vector3();
function large(object) {
  const geometry = object.geometry, count = (geometry.index?.count ?? geometry.attributes.position?.count ?? 0) / 3;
  if (!count || count > 6000) return false;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  return geometry.boundingSphere.radius * object.getWorldScale(sizes).length() / 1.733 > .45;
}
