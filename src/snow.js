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
export const FLAKES_PER_PARTICLE = 12;

// Volume de chute par type de scène : x et z bornés, flocons recyclés en haut.
export function snowDomain(scene) {
  if (scene === 'forest' || scene === 'night') return { minX: -8, maxX: 8, minZ: -17, maxZ: 6, top: 7.4, bottom: -.25 };
  if (scene === 'cabin') return { minX: -7, maxX: 7, minZ: -12.5, maxZ: -4.5, top: 6.2, bottom: .1 };
  // Cheminée : la neige tombe dehors, derrière le mur (z = -4) ; on ne la voit que par la fenêtre.
  return { minX: -12, maxX: -1.5, minZ: -12, maxZ: -4.4, top: 7, bottom: -.4 };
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
  const large = scene === 'forest' || scene === 'night' || scene === 'cabin';
  for (let i = preserved; i < count; i++) {
    positions[i*3] = domain.minX + Math.random() * (domain.maxX - domain.minX);
    positions[i*3+1] = domain.bottom + Math.random() * (domain.top - domain.bottom);
    // Plus dense près de la caméra (côté maxZ) : ce sont les flocons proches qui se voient.
    positions[i*3+2] = domain.maxZ - Math.random() ** 1.7 * (domain.maxZ - domain.minZ);
    speeds[i] = .15 + Math.random()*.35;
  }
  for (let i = 0; i < count; i++) {
    // Distribution des tailles biaisée vers les petits flocons, quelques gros agrégats.
    if (i >= oldSizes.length) sizes[i] = large ? .01 + Math.random() ** 2.2 * .034 : .008 + Math.random() ** 2.2 * .02;
    if (i >= oldPhases.length) phases[i] = Math.random()*Math.PI*2;
  }
  return { positions, speeds, sizes, phases };
}

const positive = (value, period) => ((value % period) + period) % period;

// Oscillation latérale douce : deux fréquences incommensurables, sans zigzag mécanique.
export function snowSway(time, phase) {
  return [
    .06 * Math.sin(time * .8 + phase) + .025 * Math.sin(time * 1.93 + phase * 2.7),
    .045 * Math.sin(time * .57 + phase * 1.9)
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
  const x = domain.minX + positive(positions[i*3] - domain.minX + state.drift + swayX, width);
  const z = positions[i*3+2] + swayZ;
  const floor = floorAt ? floorAt(x, z) : domain.bottom;
  return { x, y, z, visible: y >= floor };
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
