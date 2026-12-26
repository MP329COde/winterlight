export function snowGroundHeight(x, z) {
  return .1 * Math.sin(x*.35) * Math.cos(z*.25);
}

export function snowSurfaceHeight(x, z, trees = []) {
  let height = snowGroundHeight(x, z) + .05;
  for (const tree of trees) {
    const dx = x-tree.x, dz = z-tree.z;
    if (tree.type === 'roof') {
      const c = Math.cos(tree.rotation || 0), s = Math.sin(tree.rotation || 0);
      const localX = dx * c - dz * s, localZ = dx * s + dz * c;
      if (Math.abs(localX) <= tree.halfWidth && Math.abs(localZ) <= tree.halfDepth) {
        height = Math.max(height, tree.y + tree.eaves + tree.rise * (1 - Math.abs(localX) / tree.halfWidth));
      }
      continue;
    }
    const distanceSquared = dx*dx + dz*dz;
    const maxRadius = tree.maxRadius ?? (tree.profile ? Math.max(...tree.profile) * tree.height : 1.05 * tree.scale);
    if (distanceSquared > maxRadius*maxRadius) continue;
    const distance = Math.sqrt(distanceSquared);
    if (tree.profile) {
      // Intersection la plus haute avec le profil de révolution, au repos.
      // Les rayons mesurés peuvent croître puis décroître entre deux étages.
      const r = distance / tree.height, last = tree.profile.length - 1;
      for (let row = last; row >= 0; row--) {
        const radius = tree.profile[row];
        if (radius < r) continue;
        const fraction = row === last ? 0 : (radius - r) / (radius - tree.profile[row + 1]);
        height = Math.max(height, tree.y + tree.height * (row + fraction) / last);
        break;
      }
      continue;
    }
    for (let layer = 0; layer < 4; layer++) {
      const radius = (1.05-layer*.17)*tree.scale;
      const center = (1.05+layer*.61)*tree.scale;
      if (distance <= radius) height = Math.max(height, center + .675*tree.scale - 1.35*tree.scale*distance/radius);
      if (distance <= radius*.55) height = Math.max(height, center + .675*tree.scale - .47*tree.scale*distance/(radius*.55));
    }
  }
  return height;
}

// Chute de neige animée sur le GPU. Chaque flocon ne possède que des graines fixes
// (colonne de départ, hauteur, vitesse, taille, phase) ; sa position à l'instant t est une
// fonction de trois accumulateurs globaux (chute, dérive du vent, temps). Aucun tampon n'est
// renvoyé au GPU pendant l'animation. snowPosition() est la même loi en JavaScript.

// Chaque unité du réglage « particules » correspond à plusieurs flocons : animés sur le GPU,
// ils ne coûtent presque rien, et une chute de neige crédible en demande des milliers.
export const FLAKES_PER_PARTICLE = 45;

// Volume de chute par type de scène : x et z bornés, flocons recyclés en haut.
export function snowDomain(scene) {
  // Volume imposé par la scène (bloc weather.snowArea, src/weather.js).
  if (typeof scene === 'object' && scene) return scene;
  // Base vide (studio des scènes de la bibliothèque) : même volume que la forêt, autour de la caméra.
  if (scene === 'forest' || scene === 'night' || scene === 'empty') return { minX: -8, maxX: 8, minZ: -17, maxZ: 7.2, top: 7.4, bottom: -.25 };
  if (scene === 'cabin') return { minX: -7, maxX: 7, minZ: -12.5, maxZ: -4.5, top: 6.2, bottom: .1 };
  // Cheminée : la neige tombe dehors, derrière le mur (z = -4) ; on ne la voit que par la fenêtre.
  return { minX: -12, maxX: -1.5, minZ: -12, maxZ: -4.4, top: 7, bottom: -.4 };
}

// Taille (diamètre en mètres) d'un flocon : une chute de neige réelle est faite surtout de petits
// flocons (petits, ~78 %), de flocons moyens (~18 %) et de rares gros agrégats (~4 %, jusqu'à 3-5 cm)
// qui, près de l'objectif, deviennent de larges taches floues.
export function flakeSize(large = true, r = Math.random(), t = Math.random()) {
  const k = large ? 1 : .62;
  if (r < .78) return k * (.008 + t ** 1.5 * .013);
  if (r < .96) return k * (.021 + t * .017);
  return k * (.038 + t ** 1.4 * .032);
}

export function createSnowBuffers(count, oldPositions = new Float32Array(), oldSpeeds = new Float32Array(), scene = 'fireplace', oldSizes = new Float32Array(), oldPhases = new Float32Array()) {
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const preserved = Math.min(count, oldSpeeds.length);
  positions.set(oldPositions.subarray(0, preserved * 3));
  speeds.set(oldSpeeds.subarray(0, preserved));
  sizes.set(oldSizes.subarray(0, preserved));
  phases.set(oldPhases.subarray(0, preserved));
  const domain = snowDomain(scene);
  const large = typeof scene !== 'string' || scene === 'forest' || scene === 'night' || scene === 'cabin';
  for (let i = preserved; i < count; i++) {
    positions[i*3] = domain.minX + Math.random() * (domain.maxX - domain.minX);
    positions[i*3+1] = domain.bottom + Math.random() * (domain.top - domain.bottom);
    // Plus dense près de la caméra (côté maxZ) : ce sont les flocons proches qui se voient.
    positions[i*3+2] = domain.maxZ - Math.random() ** 1.7 * (domain.maxZ - domain.minZ);
  }
  for (let i = 0; i < count; i++) {
    if (i >= oldSizes.length) sizes[i] = flakeSize(large);
    if (i >= oldPhases.length) phases[i] = Math.random()*Math.PI*2;
    // Vitesse de chute : poussière fine lente et très dispersée, gros agrégats un peu plus rapides
    // mais plus réguliers (vitesse limite d'un flocon : 0,5 à 1,5 m/s, presque indépendante de sa taille).
    if (i >= preserved) {
      const coarse = Math.min(1, sizes[i] / (large ? .05 : .035));
      speeds[i] = .4 + Math.random() * (.3 - .05 * coarse) + .45 * coarse;
    }
  }
  return { positions, speeds, sizes, phases };
}

const positive = (value, period) => ((value % period) + period) % period;

// Mouvement latéral d'un flocon (déplacement en mètres, axes x et z) :
//  - balancement lent, d'amplitude propre à chaque flocon (deux fréquences incommensurables) ;
//  - petite hélice rapide (flocon qui tournoie en tombant) ;
//  - rafales : une enveloppe lente qui pousse tous les flocons dans le même sens, avec un léger
//    décalage d'un flocon à l'autre (le front de la rafale traverse le volume).
// Horloge périodique : pulsations arrondies aux multiples de 2π / SNOW_CLOCK (même loi que W() du shader).
export const SNOW_CLOCK = 3600;
const W = w => Math.floor(w * SNOW_CLOCK / (2 * Math.PI) + .5) / (SNOW_CLOCK / (2 * Math.PI));
// Repli de l'horloge : au-delà d'une heure, elle tourne entre 3600 et 7200 s (la mise en mouvement de
// l'air, sur les premières secondes, n'a lieu qu'une fois).
export const snowClock = time => time < SNOW_CLOCK ? time : SNOW_CLOCK + time % SNOW_CLOCK;

export function snowSway(time, phase) {
  const amplitude = .55 + .9 * (((phase * 3.17) % 1 + 1) % 1);
  const spin = W(2.6 + 1.6 * Math.sin(phase * 4.3));
  const gust = Math.pow(.5 + .5 * Math.sin(time * W(.19) + .3 * Math.sin(phase)), 4);
  return [
    amplitude * (.06 * Math.sin(time * W(.8) + phase) + .025 * Math.sin(time * W(1.93) + phase * 2.7))
      + .012 * Math.sin(time * spin + phase * 5.1) + .22 * gust,
    amplitude * .045 * Math.sin(time * W(.57) + phase * 1.9) + .012 * Math.cos(time * spin + phase * 5.1) + .05 * gust
  ];
}

// Turbulence : tourbillons portés par l'air (dépendent du lieu, pas du flocon) : des flocons
// voisins tournent ensemble, comme dans une vraie chute, au lieu d'osciller chacun pour soi.
export function snowTurbulence(time, y, z, x) {
  const rise = Math.min(1, time * .25); // l'air se met en mouvement sur les premières secondes
  return [
    .16 * rise * Math.sin(y * 1.3 + time * W(.7) + z * .45) * Math.sin(z * .8 - time * W(.31)) + .07 * rise * Math.sin(z * 1.9 + y * 2.1 - time * W(1.3)),
    .09 * rise * Math.sin(y * 1.7 - time * W(.55) + x * .6) + .05 * rise * Math.sin(x * 1.6 + y * 2.6 + time * W(.9))
  ];
}

// Position d'un flocon (même calcul que le vertex shader). state = { fall, drift, time } :
// fall = Σ dt·vitesse de neige, drift = Σ dt·vent·0,3. visible = false une fois posé sur un obstacle.
export function snowPosition(buffers, i, scene, state, floorAt = null) {
  const domain = snowDomain(scene);
  const { positions, speeds, phases } = buffers;
  const height = domain.top - domain.bottom;
  const width = domain.maxX - domain.minX;
  const [swayX, swayZ] = snowSway(state.time, phases[i]);
  const y = domain.top - positive(domain.top - positions[i*3+1] + state.fall * speeds[i], height);
  const [eddyX, eddyZ] = snowTurbulence(state.time, y, positions[i*3+2], positions[i*3]);
  const x = domain.minX + positive(positions[i*3] - domain.minX + state.drift + swayX + eddyX, width);
  const z = positions[i*3+2] + swayZ + eddyZ;
  const floor = floorAt ? floorAt(x, z) : domain.bottom;
  return { x, y, z, visible: y >= floor };
}

// Remise à zéro des accumulateurs sans déplacer un seul flocon : la chute et la dérive passent dans les
// positions de départ. Replier simplement les cumuls faisait sauter toute la neige (les vitesses ne
// partagent aucune période) ; les laisser grandir usait la précision float32 du shader.
export function rebaseSnow({ positions, speeds }, scene, state) {
  const { minX, maxX, top, bottom } = snowDomain(scene);
  for (let i = 0; i < speeds.length; i++) {
    positions[i*3] = minX + positive(positions[i*3] - minX + state.drift, maxX - minX);
    positions[i*3+1] = top - positive(top - positions[i*3+1] + state.fall * speeds[i], top - bottom);
  }
  state.fall = state.drift = 0;
}

// Carte des hauteurs de neige (sol, sapins, toitures) échantillonnée par le vertex shader.
export const SNOW_FIELD_SIZE = 160;
export function snowHeightField(scene, obstacles = [], size = SNOW_FIELD_SIZE) {
  const domain = snowDomain(scene);
  const outdoors = scene === 'forest' || scene === 'night';
  const data = new Float32Array(size * size);
  const extents = obstacles.map(tree => tree.type === 'roof'
    ? Math.hypot(tree.halfWidth, tree.halfDepth)
    : tree.maxRadius ?? (tree.profile ? Math.max(...tree.profile) * tree.height : 1.05 * tree.scale));
  const depth = Math.max(1e-6, domain.maxZ - domain.minZ);
  for (let row = 0; row < size; row++) {
    const z = domain.minZ + (row + .5) / size * depth;
    // Seuls les obstacles qui touchent cette rangée sont testés.
    const near = obstacles.filter((tree, i) => Math.abs(tree.z - z) <= extents[i]);
    for (let col = 0; col < size; col++) {
      const x = domain.minX + (col + .5) / size * (domain.maxX - domain.minX);
      data[row * size + col] = outdoors || near.length ? Math.max(domain.bottom, snowSurfaceHeight(x, z, near)) : domain.bottom;
    }
  }
  const floorAt = (x, z) => {
    const col = Math.min(size - 1, Math.max(0, Math.floor((x - domain.minX) / (domain.maxX - domain.minX) * size)));
    const row = Math.min(size - 1, Math.max(0, Math.floor((z - domain.minZ) / depth * size)));
    return data[row * size + col];
  };
  return { data, size, domain, floorAt };
}

// Empreinte bon marché des obstacles : la carte n'est recalculée que s'ils changent.
export function obstacleSignature(scene, obstacles = []) {
  let hash = 2166136261;
  const mix = value => { hash = Math.imul(hash ^ Math.round((value ?? 0) * 1000), 16777619) >>> 0; };
  for (const tree of obstacles) {
    mix(tree.x); mix(tree.z); mix(tree.y); mix(tree.height ?? tree.scale);
    mix(tree.eaves); mix(tree.rotation); mix(tree.halfWidth); mix(tree.halfDepth); mix(tree.rise);
  }
  return `${scene}:${obstacles.length}:${hash}`;
}
