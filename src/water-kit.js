// Ce qui vit avec l'eau : rochers mouillés coiffés de neige, neige et plaques de glace qui dérivent.
import * as THREE from 'three';
import { createBoulderGeometry, createSnowCapGeometry } from './boulders.js';
import { photoMaterial } from './pbr-assets.js';
import { bump, material } from './props-kit.js';
import { freshSnow } from './outdoor-kit.js';

// Pierre : sombre et luisante sous sa ligne d'eau, ourlée d'un liseré d'écume qui bat.
function wetRock(context, clock) {
  const rock = photoMaterial(context, 'render', { tint: '#9a9ea2', roughness: .92, normal: 1.7 });
  const previous = rock.onBeforeCompile;
  rock.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    shader.uniforms.wlClock = clock;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float wlLevel;\nvarying float vWlAbove;\nvarying vec3 vWlAt;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vWlAt = (instanceMatrix * vec4(transformed, 1.)).xyz;
        #else
        vWlAt = transformed;
        #endif
        vWlAbove = vWlAt.y - wlLevel;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float wlClock;\nvarying float vWlAbove;\nvarying vec3 vWlAt;\nfloat wlLap;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        wlLap = .012 * sin(vWlAt.x * 19. + wlClock * 3.1) * sin(vWlAt.z * 23. - wlClock * 2.3);
        float wlSoak = 1. - smoothstep(.025, .085, vWlAbove + wlLap * 2.);
        // Veines et taches : la pierre n'est pas un aplat.
        float wlVein = sin(vWlAt.x * 9. + sin(vWlAt.y * 13. + vWlAt.z * 7.) * 2.) * sin(vWlAt.z * 11. + sin(vWlAt.x * 17.) * 1.5);
        float wlFleck = fract(sin(dot(floor(vWlAt * 90.), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        diffuseColor.rgb *= (.86 + .22 * wlVein) * (.82 + .36 * wlFleck);
        diffuseColor.rgb *= mix(1., .38, wlSoak);
        float wlBroken = .5 + .5 * sin(vWlAt.x * 41. + vWlAt.z * 17. + wlClock * 1.7) * sin(vWlAt.z * 53. - wlClock * 2.9);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.6, .7, .8), (1. - smoothstep(.0, .016, abs(vWlAbove - .008 - wlLap))) * .5 * wlBroken);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .1, 1. - smoothstep(.025, .085, vWlAbove + wlLap * 2.));`);
  };
  rock.customProgramCacheKey = () => 'wl-wet-rock';
  return rock;
}

// spots : [{ x, y, z, sx, sy, sz, turn, level, snow, variant }] ; level : hauteur de l'eau au pied.
export function buildRocks(context, spots, { snow = true } = {}) {
  const group = new THREE.Group(), clock = { value: 0 };
  if (!spots.length) return { object: group, animate() {}, dispose() {} };
  const stone = wetRock(context, clock), white = freshSnow(context), owned = [];
  const shapes = [21, 5, 12].map(seed => createBoulderGeometry({ detail: 9, seed }));
  // Dans l'eau, pas de neige soufflée au pied : la calotte s'arrête sur le haut de la pierre.
  const caps = shapes.map(shape => {
    const cap = createSnowCapGeometry(shape, { thickness: .17 }), p = cap.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const low = 1 - THREE.MathUtils.smoothstep(p.getY(i), .12, .3);
      if (low > 0) p.setXYZ(i, p.getX(i) * (1 - .22 * low), p.getY(i), p.getZ(i) * (1 - .22 * low));
    }
    cap.computeVertexNormals();
    return cap;
  });
  const dummy = new THREE.Object3D(), tone = new THREE.Color();
  const fill = (geometry, mat, list, level) => {
    if (!list.length) return;
    const own = geometry.clone(); owned.push(own);
    if (level) own.setAttribute('wlLevel', new THREE.InstancedBufferAttribute(Float32Array.from(list, spot => spot.level), 1));
    const mesh = new THREE.InstancedMesh(own, mat, list.length);
    list.forEach((spot, i) => {
      dummy.position.set(spot.x, spot.y, spot.z); dummy.rotation.set(0, spot.turn, 0); dummy.scale.set(spot.sx, spot.sy, spot.sz);
      dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
      // Aucune pierre de la même teinte que sa voisine.
      if (level) mesh.setColorAt(i, tone.setHSL(.07 + .5 * bump(i, 71) * bump(i, 72), .08, .55 + .45 * bump(i, 73)));
    });
    mesh.castShadow = mesh.receiveShadow = true; mesh.computeBoundingSphere(); mesh.name = 'water-rocks';
    group.add(mesh);
  };
  for (let variant = 0; variant < 3; variant++) {
    const list = spots.filter(spot => spot.variant % 3 === variant);
    fill(shapes[variant], stone, list, true);
    fill(caps[variant], white, list.filter(spot => snow && spot.snow), false);
  }
  return {
    object: group,
    animate(time) { clock.value = time % 3600; },
    dispose() {
      group.children.forEach(mesh => mesh.dispose());
      [...shapes, ...caps, ...owned].forEach(geometry => geometry.dispose());
      stone.dispose();
    }
  };
}

// Paquet de neige : boule cabossée et aplatie ; plaque : polygone mince aux bords cassés.
function lump() {
  const geometry = new THREE.IcosahedronGeometry(1, 2), p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = .8 + .35 * Math.sin(x * 4.1 + z * 2.3) * Math.sin(z * 3.7 + y * 1.9) + .12 * Math.sin(x * 9 + y * 7);
    p.setXYZ(i, x * k, Math.max(-.15, y * k) * .42, z * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}
function plate() {
  const geometry = new THREE.CylinderGeometry(1, .92, .09, 9, 1), p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    if (!x && !z) continue;
    const k = .72 + .5 * bump(Math.round(Math.atan2(z, x) * 7), 3);
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// count morceaux ; place(i, time) donne { x, y, z, size, turn } à l'instant time.
export function buildFloats(context, count, place) {
  const group = new THREE.Group();
  if (count <= 0) return { object: group, animate() {}, dispose() {} };
  const white = freshSnow(context);
  const ice = material('#b9d4e8', { roughness: .12, metalness: .05, transparent: true, opacity: .78 });
  const shapes = [lump(), plate()], dummy = new THREE.Object3D();
  const meshes = shapes.map((shape, kind) => {
    const mesh = new THREE.InstancedMesh(shape, kind ? ice : white, Math.ceil(count / 2));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'water-floats';
    group.add(mesh);
    return mesh;
  });
  const animate = time => {
    meshes.forEach((mesh, kind) => {
      for (let n = 0; n < mesh.count; n++) {
        const i = n * 2 + kind, at = place(i, time);
        const size = at.size * (kind ? 1.5 : 1);
        dummy.position.set(at.x, at.y + (kind ? .004 : .008) + .004 * Math.sin(time * 1.7 + i), at.z);
        dummy.rotation.set(.04 * Math.sin(time * 1.3 + i), at.turn, .04 * Math.cos(time * 1.1 + i * 2));
        dummy.scale.set(size, size * (kind ? .7 : 1), size * (.7 + .3 * bump(i, 9)));
        dummy.updateMatrix(); mesh.setMatrixAt(n, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
  };
  animate(0);
  return {
    object: group, animate,
    dispose() { meshes.forEach(mesh => mesh.dispose()); shapes.forEach(shape => shape.dispose()); ice.dispose(); white.dispose(); }
  };
}
