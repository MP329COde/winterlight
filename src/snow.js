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
  const outdoors = scene === 'forest' || scene === 'night';
  const cabin = scene === 'cabin';
  for (let i = preserved; i < count; i++) {
    positions[i*3] = outdoors ? -8+Math.random()*16 : cabin ? -7+Math.random()*14 : -5.5+Math.random()*3;
    positions[i*3+1] = outdoors ? .4+Math.random()*7 : cabin ? .2+Math.random()*6 : 2.2+Math.random()*2.8;
    positions[i*3+2] = outdoors ? -17+Math.random()*23 : cabin ? -4.5-Math.random()*8 : -3.72;
    speeds[i] = .15 + Math.random()*.35;
  }
  for (let i = 0; i < count; i++) {
    if (i >= oldSizes.length) sizes[i] = outdoors || cabin ? .012+Math.random()*.028 : .009+Math.random()*.018;
    if (i >= oldPhases.length) phases[i] = Math.random()*Math.PI*2;
  }
  return { positions, speeds, sizes, phases };
}

export function advanceSnow(buffers, scene, dt, time, speed, wind, trees = []) {
  const { positions, speeds, phases } = buffers;
  const forest = scene === 'forest' || scene === 'night';
  const cabin = scene === 'cabin';
  const minX = forest ? -8 : cabin ? -7 : -5.5, maxX = forest ? 8 : cabin ? 7 : -2.5;
  const maxY = forest ? 7.4 : cabin ? 6.2 : 5;
  for (let i = 0; i < speeds.length; i++) {
    const index = i*3;
    positions[index+1] -= speeds[i]*dt*speed;
    positions[index] += (wind*.3 + Math.sin(time*.8+phases[i])*.05)*dt;
    if (positions[index] > maxX) positions[index] = minX;
    if (positions[index] < minX) positions[index] = maxX;
    const floor = forest ? snowSurfaceHeight(positions[index], positions[index+2], trees) : cabin ? .1 : 2.2;
    if (positions[index+1] < floor) positions[index+1] = Math.max(maxY, floor + .3);
  }
}
