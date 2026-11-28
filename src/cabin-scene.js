import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createSky } from './sky.js';
import { enhanceMaterial, glintUniforms } from './materials.js';
import { createCardGeometry, createConiferForest, createConiferMaterials } from './conifer.js';
import { fbm } from './textures.js';

const LOG = .34; // diamètre des rondins

// Chalet en rondins : le mur du fond garde deux grandes baies pour que la neige reste dehors.
export function createCabinEnvironment(scene, { floor, textures, quality = 'medium' }) {
  const logSet = textures.pbr('planks', { tone: [.55, .36, .21], planks: 1, seed: 12 }, [1, 5]);
  const logMaterial = new THREE.MeshStandardMaterial({ ...logSet, roughness: .78 });
  const logGeometry = new THREE.CylinderGeometry(.5, .5, 1, 20, 1);
  logGeometry.rotateZ(Math.PI/2);
  const logs = [];
  const addLog = (x0, x1, y, z, alongZ = false) => logs.push({ x0, x1, y, z, alongZ });
  for (let y = LOG/2; y < 7; y += LOG * .92) {
    const inWindow = y > 1.65 && y < 5.7;
    if (inWindow) { addLog(-7.6, -6.95, y, -4); addLog(-1.4, 1.4, y, -4); addLog(6.95, 7.6, y, -4); }
    else addLog(-7.7, 7.7, y, -4);
    addLog(-4.3, 8.2, y, -7.5, true); addLog(-4.3, 8.2, y, 7.5, true);
  }
  const instanced = new THREE.InstancedMesh(logGeometry, logMaterial, logs.length);
  const t = new THREE.Object3D();
  logs.forEach(({ x0, x1, y, z, alongZ }, i) => {
    const length = x1 - x0, center = (x0 + x1) / 2;
    const wobble = 1 + .06 * Math.sin(i * 12.9);
    if (alongZ) { t.position.set(z, y, center); t.rotation.set(0, Math.PI/2, 0); }
    else { t.position.set(center, y, z); t.rotation.set(0, 0, 0); }
    t.scale.set(length, LOG * wobble, LOG * wobble);
    t.updateMatrix(); instanced.setMatrixAt(i, t.matrix);
  });
  instanced.castShadow = instanced.receiveShadow = true;
  scene.add(instanced);

  // Plafond et poutres.
  const ceilingSet = textures.pbr('planks', { tone: [.42, .28, .17], planks: 8, seed: 14 }, [15.4/2.4, 12.4/1.6]);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(15.4, 12.4), new THREE.MeshStandardMaterial({ ...ceilingSet, roughness: .9, side: THREE.DoubleSide }));
  ceiling.rotation.x = Math.PI/2; ceiling.position.set(0, 7, 2); scene.add(ceiling);
  const beamMaterial = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.3, .19, .11], planks: 1, seed: 15 }, [1, 4]), roughness: .8 });
  for (let x = -6; x <= 6; x += 3) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(.26, .32, 12), beamMaterial);
    beam.position.set(x, 6.8, 2); beam.castShadow = true; scene.add(beam);
  }

  // Menuiseries et vitrage des baies.
  const trim = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.26, .16, .09], planks: 1, seed: 16 }), roughness: .7 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .03, transparent: true, opacity: .1, envMapIntensity: 2, depthWrite: false });
  const bar = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trim);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
  };
  for (const cx of [-4.175, 4.175]) {
    const w = 5.55, h = 4.05, cy = 3.675;
    bar(w, .14, .22, cx, 1.68, -3.9); bar(w, .14, .22, cx, 5.66, -3.9);
    bar(.14, h, .22, cx - w/2, cy, -3.9); bar(.14, h, .22, cx + w/2, cy, -3.9);
    for (const f of [-1/6, 1/6]) bar(.08, h, .14, cx + f * w, cy, -3.92);
    bar(w, .08, .14, cx, 4.3, -3.92);
    bar(w + .3, .07, .4, cx, 1.62, -3.75);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass);
    pane.position.set(cx, cy, -3.95); pane.userData.noAO = true; pane.renderOrder = 2; scene.add(pane);
  }

  // Suspension : abat-jour en verre dépoli et ampoule HDR ; intensité réglable.
  const interiorLight = new THREE.PointLight(0xffc28c, 7, 16, 2);
  interiorLight.position.set(-1, 5.2, 1);
  interiorLight.castShadow = true;
  interiorLight.shadow.mapSize.set(512, 512); interiorLight.shadow.bias = -.003; interiorLight.shadow.radius = 5;
  scene.add(interiorLight);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, 1.5, 6), new THREE.MeshStandardMaterial({ color: 0x111111 }));
  cord.position.set(-1, 6.2, 1); scene.add(cord);
  const bulbMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .75, .45).multiplyScalar(12) });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.08, 16, 12), bulbMaterial);
  bulb.position.set(-1, 5.3, 1); bulb.userData.noAO = true; scene.add(bulb);
  const shade = new THREE.Mesh(new THREE.SphereGeometry(.32, 32, 16, 0, Math.PI*2, 0, Math.PI*.55),
    new THREE.MeshPhysicalMaterial({ color: 0xf5e6cc, roughness: .6, transparent: true, opacity: .55, side: THREE.DoubleSide, emissive: 0xffb070, emissiveIntensity: .8 }));
  shade.position.set(-1, 5.25, 1); shade.userData.noAO = true; scene.add(shade);

  // Canapé capitonné et tapis de laine.
  const fabric = new THREE.MeshStandardMaterial({ ...textures.pbr('wool', { colors: [[.3, .12, .08], [.27, .11, .07], [.24, .1, .06]], seed: 52 }, [3, 3]), roughness: 1 });
  const cushion = (w, h, d, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, .08), fabric);
    m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; scene.add(m);
  };
  cushion(2.1, .42, .95, -4, .4, .9, .25);
  cushion(2.1, .8, .28, -4.12, .85, .47, .25);
  cushion(.28, .62, .95, -5.03, .62, .64, .25);
  cushion(.28, .62, .95, -2.98, .62, 1.17, .25);
  cushion(.92, .2, .8, -4.5, .7, .8, .25);
  cushion(.92, .2, .8, -3.55, .7, 1.04, .25);
  const rug = new THREE.Mesh(new THREE.BoxGeometry(4.4, .02, 3), new THREE.MeshStandardMaterial({ ...textures.pbr("wool", {}), roughness: 1 }));
  rug.rotation.y = .08; rug.position.set(-.6, .012, 1.2); rug.receiveShadow = true; scene.add(rug);

  // Extérieur : ciel, sol enneigé scintillant et forêt.
  const sky = createSky(scene, textures.moon(), { radius: 60 });
  sky.material.uniforms.moonDirection.value.set(-.3, .25, -1).normalize();
  const outside = new THREE.DirectionalLight(0xb8cdf0, 1.2);
  outside.position.set(-6, 10, -18); outside.target.position.set(0, 0, -10);
  scene.add(outside, outside.target);
  const snowMaterial = enhanceMaterial(new THREE.MeshStandardMaterial({ ...textures.pbr('snow', {}, [10, 10]), color: 0xdfe8f2, roughness: .9 }), { glints: 1 });
  const groundGeometry = new THREE.PlaneGeometry(70, 40, 120, 60);
  const gp = groundGeometry.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), y = gp.getY(i);
    const distance = Math.max(0, y - 2);
    gp.setZ(i, (fbm(x * .08 + 7, y * .08 + 7, [60, 60], 4, 5) - .4) * .25 * Math.min(1, distance) + Math.pow(distance / 20, 2) * 4 * fbm(x * .04, y * .04, [30, 30], 3, 6));
  }
  groundGeometry.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeometry, snowMaterial);
  ground.rotation.x = -Math.PI/2; ground.position.set(0, -.05, -24); ground.receiveShadow = true;
  scene.add(ground);
  const heightAt = (x, z) => {
    const y = -(z + 24); const distance = Math.max(0, y - 2);
    return -.05 + (fbm(x * .08 + 7, y * .08 + 7, [60, 60], 4, 5) - .4) * .25 * Math.min(1, distance) + Math.pow(distance / 20, 2) * 4 * fbm(x * .04, y * .04, [30, 30], 3, 6);
  };
  const trees = [];
  for (let i = 0; i < 46; i++) {
    const x = -16 + ((i * 37) % 97) / 97 * 32;
    const z = -7.5 - ((i * 13) % 61) / 61 * 22;
    trees.push({ x, z, y: heightAt(x, z) - .1, scale: .8 + (i % 5) * .15 + Math.max(0, -z - 15) * .03, rotation: i * .7, seed: 200 + i });
  }
  const materials = createConiferMaterials(textures);
  const forest = createConiferForest({ trees, cardsPerTree: { low: 60, medium: 110, high: 180 }[quality], materials, cardGeometry: createCardGeometry() });
  forest.meshes.forEach(mesh => { mesh.castShadow = false; });
  scene.add(...forest.meshes);
  scene.fog = new THREE.FogExp2(0x101a26, .018);

  return {
    interiorLight, sky, outside,
    applySettings(settings) {
      const mood = sky.setMood(settings.skyMood, settings.moonLight);
      sky.material.uniforms.starsOn.value = settings.skyMood === 'dusk' ? 0 : 1;
      scene.fog.color.setHex(mood.fog);
      outside.color.setHex(mood.moonLight);
      outside.intensity = 1.2 * settings.moonLight;
      interiorLight.intensity = 7 * settings.cabinLight;
      bulbMaterial.color.setRGB(1, .75, .45).multiplyScalar(12 * Math.max(.02, settings.cabinLight));
      shade.material.emissiveIntensity = .8 * settings.cabinLight;
      glintUniforms.glintDirection.value.set(-.3, .5, -1).normalize();
      glintUniforms.glintStrength.value = settings.moonLight;
    },
    dispose() { forest.dispose(); }
  };
}
