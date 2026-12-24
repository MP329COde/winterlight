// Variantes de la guirlande du manteau (garlandModel) : décors posés le long de la courbe de la
// guirlande. Les rameaux, baies, pommes de pin et ampoules restent construits par fireplace-scene.js.
import * as THREE from 'three';
import * as shapes from './tree-ornament-shapes.js';

const bump = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

// Ce que chaque style garde de la guirlande de base : rameaux, baies (nombre), pommes de pin.
export const MANTEL_STYLES = {
  fir: { sprigs: true, berries: 40, cones: true },
  berries: { sprigs: true, berries: 90, cones: false },
  eucalyptus: { sprigs: false, berries: 0, cones: false },
  citrus: { sprigs: true, berries: 0, cones: true },
  velvet: { sprigs: true, berries: 40, cones: false },
  bells: { sprigs: true, berries: 40, cones: false },
  baubles: { sprigs: true, berries: 0, cones: false },
  snowy: { sprigs: true, berries: 90, cones: true },
  wire: { sprigs: false, berries: 0, cones: false }
};

export function createMantelExtras(parent) {
  const group = new THREE.Group(); group.name = 'garland-extras'; parent.add(group);
  const o = new THREE.Object3D(), point = new THREE.Vector3(), color = new THREE.Color();
  let key = null;

  function clear() {
    for (const mesh of [...group.children]) {
      mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose();
    }
  }
  // count éléments répartis sur la courbe, posés devant les rameaux.
  function scatter(curve, name, geometry, options, count, { size, forward = .11, drop = 0, spread = .03, tilt = .25, colors } = {}) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshPhysicalMaterial(options), count);
    mesh.name = `garland-${name}`;
    for (let i = 0; i < count; i++) {
      curve.getPointAt((i + .5 + (bump(i, 2) - .5) * .5) / count, point);
      o.position.set(point.x, point.y - drop + (bump(i, 3) - .5) * spread, point.z + forward + bump(i, 5) * .02);
      o.rotation.set((bump(i, 7) - .5) * tilt, (bump(i, 11) - .5) * tilt * 2, (bump(i, 13) - .5) * tilt * 2);
      o.scale.setScalar(size * (.85 + .3 * bump(i, 17))); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
      if (colors) mesh.setColorAt(i, color.setHex(colors[i % colors.length]));
    }
    mesh.computeBoundingSphere(); group.add(mesh);
    return mesh;
  }
  const painted = { vertexColors: true, roughness: .35, clearcoat: .8, side: THREE.DoubleSide };

  const BUILD = {
    eucalyptus(curve) {
      // Feuilles rondes argentées, par paires le long de la tige.
      const leaf = new THREE.SphereGeometry(1, 12, 8).scale(1, .9, .09).translate(0, .9, 0);
      const mesh = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ roughness: .62, metalness: .05 }), 620);
      mesh.name = 'garland-eucalyptus';
      const greens = [0x7f9a86, 0x93ab98, 0x688473, 0xa7b9a9];
      for (let i = 0; i < mesh.count; i++) {
        curve.getPointAt((i + .5) / mesh.count, point);
        const angle = bump(i, 1) * Math.PI * 2, radius = .015 + .075 * bump(i, 2);
        o.position.set(point.x, point.y + Math.sin(angle) * radius, point.z + .04 + Math.abs(Math.cos(angle)) * radius);
        o.rotation.set((bump(i, 3) - .5) * 1.3, (bump(i, 4) - .5) * 1.3, angle - Math.PI / 2 + (bump(i, 5) - .5));
        o.scale.setScalar(.022 + .022 * bump(i, 6)); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
        mesh.setColorAt(i, color.setHex(greens[i % greens.length]));
      }
      mesh.computeBoundingSphere(); group.add(mesh);
    },
    citrus(curve) {
      scatter(curve, 'oranges', shapes.orangeSlice(), painted, 13, { size: .075 });
      scatter(curve, 'cinnamon', new THREE.CylinderGeometry(.12, .12, 2.4, 10).rotateZ(1.2), { color: 0x7a4320, roughness: .9 }, 10, { size: .055, drop: .06, tilt: 1.2 });
    },
    velvet(curve) {
      scatter(curve, 'bows', shapes.velvetBow(), painted, 5, { size: .11, forward: .14, spread: 0, tilt: .2 });
    },
    bells(curve) {
      scatter(curve, 'bells', shapes.bell(), { vertexColors: true, metalness: .85, roughness: .22, clearcoat: .6 }, 15, { size: .055, drop: .07, forward: .13 });
    },
    baubles(curve) {
      const options = { color: 0xffffff, metalness: .8, roughness: .18, clearcoat: 1 };
      scatter(curve, 'baubles', new THREE.SphereGeometry(1, 24, 16), options, 24, { size: .05, spread: .09, colors: [0x9a1016, 0xc9932e, 0x0f4a2a, 0xd8d8d8] });
      scatter(curve, 'baubles-small', new THREE.SphereGeometry(1, 16, 12), options, 30, { size: .026, drop: .05, spread: .08, colors: [0xc9932e, 0xd8d8d8, 0x9a1016] });
    },
    snowy(curve) {
      scatter(curve, 'snow', new THREE.IcosahedronGeometry(1, 2).scale(1.5, .4, 1), { color: 0xf4f8ff, roughness: .92, sheen: .6 }, 70, { size: .045, drop: -.065, forward: .05, spread: .03 });
      scatter(curve, 'flakes', shapes.snowflake(), painted, 9, { size: .05, forward: .14, spread: .07 });
    }
  };

  return {
    group,
    // signature : ce qui redessine la courbe (réglages de la guirlande).
    update(style, curve, signature) {
      const next = `${style}|${signature}`;
      if (next === key) return;
      key = next; clear();
      if (Object.hasOwn(BUILD, style)) BUILD[style](curve);
    }
  };
}
