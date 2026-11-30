import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createSky } from './sky.js';
import { enhanceMaterial, glintUniforms } from './materials.js';
import { createConiferForest } from './conifer.js';
import { fbm } from './textures.js';
import { createRug } from './textile-decor.js';
import { selectVariant } from './decor-models.js';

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
  const beams = [];
  for (let x = -6; x <= 6; x += 3) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(.26, .32, 12), beamMaterial);
    beam.position.set(x, 6.8, 2); beam.castShadow = true; scene.add(beam);
    beams.push(beam);
  }

  // Menuiseries et vitrage des baies.
  const trim = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.26, .16, .09], planks: 1, seed: 16 }), roughness: .7 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .03, transparent: true, opacity: .1, envMapIntensity: 2, depthWrite: false });
  const glazing = [];
  const bar = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), trim);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    glazing.push(m);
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
    glazing.push(pane);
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
    new THREE.MeshPhysicalMaterial({ color: 0xf5e6cc, roughness: .45, transparent: true, opacity: .62, side: THREE.DoubleSide,
      emissive: 0xffb070, emissiveIntensity: .8, clearcoat: 1, clearcoatRoughness: .08 }));
  shade.position.set(-1, 5.25, 1); shade.userData.noAO = true; scene.add(shade);
  const lamp = new THREE.Group();
  scene.add(lamp); lamp.add(interiorLight, cord, bulb, shade);
  const brass = new THREE.MeshStandardMaterial({ color: 0xad8248, roughness: .34, metalness: .78 });
  const bell = new THREE.Mesh(new THREE.ConeGeometry(.43, .44, 48, 1, true), brass);
  brass.side = THREE.DoubleSide;
  bell.position.set(-1, 5.43, 1); lamp.add(bell);
  const cage = new THREE.Group();
  cage.position.set(-1, 5.3, 1); lamp.add(cage);
  const post = new THREE.BoxGeometry(.02, .54, .02);
  for (const x of [-.18,.18]) for (const z of [-.18,.18]) {
    const bar = new THREE.Mesh(post, brass); bar.position.set(x, 0, z); cage.add(bar);
  }
  const plate = new THREE.BoxGeometry(.4, .035, .4);
  for (const y of [-.28,.28]) { const cap = new THREE.Mesh(plate, brass); cap.position.y = y; cage.add(cap); }

  // Canapé en laine bouillie : socle sur pieds tournés, coussins d'assise et de dossier séparés
  // et bombés (ils s'affaissent au centre), accoudoirs roulés, plaid écossais et coussin.
  const fabric = new THREE.MeshPhysicalMaterial({ ...textures.pbr('fabric', { tone: [.36, .15, .1], seed: 52 }, [3, 3]),
    roughness: .95, sheen: .7, sheenRoughness: .7, sheenColor: 0x8a5a48 });
  const plaid = new THREE.MeshPhysicalMaterial({ ...textures.pbr('fabric', { plaid: true, seed: 54 }, [1.4, 1.4]),
    roughness: .95, sheen: .7, sheenRoughness: .6, sheenColor: 0x9a7060 });
  const sofa = new THREE.Group();
  sofa.position.set(-4, 0, .9); sofa.rotation.y = .25;
  const plump = (geometry, amount) => {
    // Rembourrage : le dessus et l'avant gonflent au centre, les coutures restent tendues.
    const p = geometry.attributes.position;
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) - min.x) / (max.x - min.x) * 2 - 1, v = (p.getZ(i) - min.z) / (max.z - min.z) * 2 - 1;
      const w = (p.getY(i) - min.y) / (max.y - min.y) * 2 - 1;
      const puff = (1 - u * u) * (1 - Math.min(1, v * v)) * Math.max(0, w);
      p.setY(i, p.getY(i) + puff * amount);
    }
    geometry.computeVertexNormals();
    return geometry;
  };
  const cushion = (w, h, d, x, y, z, { material = fabric, rx = 0, puff = 0, radius = .08 } = {}) => {
    const geometry = new RoundedBoxGeometry(w, h, d, 4, Math.min(radius, h / 2.2, w / 2.2));
    if (puff) plump(geometry, puff);
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; m.receiveShadow = true; sofa.add(m);
    return m;
  };
  cushion(2.1, .26, .95, 0, .24, 0, { radius: .05 });
  cushion(2.1, .62, .24, -.0, .66, -.43, { radius: .07 });
  for (const x of [-1, 1]) {
    cushion(.24, .46, .95, x * .99, .53, 0, { radius: .1 });
    // Accoudoir roulé : boudin couché sur le bras.
    const roll = new THREE.Mesh(new THREE.CapsuleGeometry(.13, .72, 6, 16), fabric);
    roll.rotation.x = Math.PI / 2; roll.position.set(x * 1, .78, .02); roll.castShadow = roll.receiveShadow = true; sofa.add(roll);
  }
  for (const x of [-.44, .44]) {
    cushion(.86, .17, .8, x, .45, .07, { puff: .035, radius: .07 });
    cushion(.84, .48, .18, x, .78, -.25, { rx: -.18, puff: .03, radius: .08 });
  }
  const pillow = cushion(.42, .4, .13, -.62, .73, -.07, { material: plaid, rx: -.35, puff: .04, radius: .06 });
  pillow.rotation.y = .3;
  const throwBlanket = cushion(.72, .035, 1.02, .5, .585, .06, { material: plaid, radius: .015 });
  throwBlanket.rotation.z = -.04;
  const footGeometry = new THREE.LatheGeometry([[0, 0], [.03, 0], [.04, .07], [.045, .1], [0, .1]].map(([r, y]) => new THREE.Vector2(r, y)), 12);
  const seats = new THREE.Group();
  sofa.name = 'sofa'; seats.add(sofa);
  const chair = new THREE.Group(), bench = new THREE.Group();
  chair.name = 'armchair'; bench.name = 'bench'; seats.add(chair, bench); scene.add(seats);
  const velvet = new THREE.MeshPhysicalMaterial({ ...textures.pbr('fabric', { seed: 53 }), color: 0x42645b, roughness: .84, sheen: 1, sheenColor: 0xa3b1a3 });
  for (const x of [-.95, .95]) for (const z of [-.38, .38]) {
    const foot = new THREE.Mesh(footGeometry, beamMaterial); foot.position.set(x, 0, z); foot.castShadow = true; sofa.add(foot);
  }
  for (const group of [chair, bench]) {
    group.position.set(-4,.02,.9); group.rotation.y = .3;
    const isChair = group === chair, w = isChair ? 1 : 2;
    const part = (width,h,d,x,y,z,mat) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(width,h,d,2,Math.min(.07,h/3)), mat);
      m.position.set(x,y,z); m.castShadow = m.receiveShadow = true; group.add(m); return m;
    };
    for (const x of [-1,1]) for (const z of [-1,1]) part(.09,.43,.09,x*w*.42,.215,z*.29,beamMaterial);
    part(w,isChair ? .24 : .13,.78,0,.49,0,isChair ? velvet : beamMaterial);
    part(w, isChair ? .79 : .24,.13,0,.89,-.34,isChair ? velvet : beamMaterial).rotation.x = -.09;
    if (isChair) for (const x of [-.49,.49]) part(.14,.28,.7,x,.69,0,velvet);
    else for (const x of [-.82,.82]) part(.07,.53,.07,x,.69,-.38,beamMaterial);
  }
  const rug = createRug(textures, 4.4, 3);
  rug.rotation.y = .08; rug.position.set(-.6, .012, 1.2); rug.receiveShadow = true; scene.add(rug);

  // Extérieur : ciel, sol enneigé scintillant et forêt.
  const sky = createSky(scene, textures.moon(), { radius: 60 });
  sky.material.uniforms.moonDirection.value.set(-.3, .25, -1).normalize();
  const outside = new THREE.DirectionalLight(0xb8cdf0, 1.2);
  outside.position.set(-6, 10, -18); outside.target.position.set(0, 0, -10);
  outside.castShadow = true;
  outside.shadow.mapSize.set(1024, 1024);
  Object.assign(outside.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, far: 65 });
  outside.shadow.bias = -.0003; outside.shadow.normalBias = .025;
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
  for (let i = 0; i < 112; i++) {
    const x = -16 + ((i * 37) % 97) / 97 * 32;
    const z = -7.5 - ((i * 13) % 61) / 61 * 22;
    trees.push({ x, z, y: heightAt(x, z) - .1, scale: .8 + (i % 5) * .15 + Math.max(0, -z - 15) * .03, rotation: i * .7, seed: 200 + i });
  }
  const forest = createConiferForest({ textures, stands: [{ trees, quality, foreground: true }], throughWindow: true });
  scene.add(...forest.meshes);
  scene.fog = new THREE.FogExp2(0x101a26, .018);

  return {
    interiorLight, sky, outside, architecture: { logs: instanced, ceiling, beams, glazing }, seats,
    setTreesVisible: forest.setTreesVisible,
    applySettings(settings) {
      selectVariant(rug, settings.rugModel);
      selectVariant(seats, settings.seatModel);
      lamp.visible = settings.lampModel !== 'none';
      shade.visible = settings.lampModel === 'frosted';
      cage.visible = settings.lampModel === 'lantern';
      bell.visible = settings.lampModel === 'brass';
      const mood = sky.setMood(settings.skyMood, settings.moonLight);
      sky.material.uniforms.starsOn.value = settings.stars ? { night: 1, blueHour: .08, dusk: 0 }[settings.skyMood] : 0;
      scene.fog.color.setHex(mood.fog);
      outside.color.setHex(mood.moonLight);
      outside.intensity = 1.2 * settings.moonLight;
      interiorLight.intensity = lamp.visible ? 7 * settings.cabinLight : 0;
      bulbMaterial.color.setRGB(1, .75, .45).multiplyScalar(12 * Math.max(.02, settings.cabinLight));
      shade.material.emissiveIntensity = .8 * settings.cabinLight;
      glintUniforms.glintDirection.value.set(-.3, .5, -1).normalize();
      glintUniforms.glintStrength.value = settings.moonLight;
    },
    dispose: forest.dispose
  };
}
