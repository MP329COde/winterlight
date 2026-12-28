// Objets de jardin et de fête (élément « yarddecor »), seconde série : jouets, animaux, grands décors.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, disposeTree, glowMaterial, instances, material, mesh } from './props-kit.js';
import { photoMaterial, snowSlab, worldUv } from './pbr-assets.js';
import { beat, createParticles, fxUpdater, pivot, surfacePoints, twinkle } from './motion-fx.js';
import { createPlume } from './life-common.js';
import { CRITTER_GESTURES, CRITTER_ITEMS } from './props-critters.js';
import { TREAT_GESTURES, TREAT_ITEMS } from './props-treats.js';
import { horseModel, owlModel, penguinModel, rabbitModel } from './props-animals.js';
import { beam, bow, drift, freshSnow, pine, pole, satin, snowCap } from './outdoor-kit.js';
import { ball, box, cyl, gold, iron, lathe, paint, plank, rod, wood, YARD_ITEMS_A } from './props-yard.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

const YARD_ITEMS_B = {
  rockinghorse: ['Cheval à bascule', ({ group, context, main, accent }) => {
    for (const z of [-.16, .16]) mesh(group, new THREE.TorusGeometry(.9, .028, 10, 56, 1.1).rotateZ(-Math.PI / 2 - .55), paint(main), 0, .93, z);
    horseModel(group, { mane: accent });
    const saddle = paint(main, { roughness: .45 });
    mesh(group, new THREE.SphereGeometry(1, 32, 20), saddle, -.02, .735).scale.set(.135, .05, .138);
    for (const x of [-.14, .1]) mesh(group, new THREE.TorusGeometry(.129, .009, 8, 40).rotateY(Math.PI / 2), gold(), x, .62);
    rod(group, iron(), [.38, .93, -.16], [.38, .93, .16], .014);
  }],
  train: ['Petit train de bois', ({ group, main, accent }) => {
    const a = paint(main), b = paint(accent), dark = paint('#1b1c20');
    const wheels = (x, r = .075) => { for (const dx of [-.11, .11]) for (const z of [-.14, .14]) { cyl(group, dark, r, r, .04, x + dx, r, z).rotation.x = Math.PI / 2; ball(group, gold(), .018, x + dx, r, z * 1.18); } };
    wheels(.45); box(group, dark, .42, .05, .24, .45, .15);
    cyl(group, a, .11, .11, .28, .52, .28).rotation.z = Math.PI / 2; box(group, b, .17, .28, .25, .31, .31); box(group, a, .22, .04, .3, .31, .47);
    cyl(group, dark, .05, .035, .13, .59, .44); ball(group, gold(), .045, .67, .28);
    [[-.02, '#1f5a3c'], [-.49, main]].forEach(([x, hex], i) => {
      wheels(x); box(group, paint(hex), .38, .15, .26, x, .22);
      instances(group, new THREE.BoxGeometry(.1, .1, .1), paint(i ? accent : '#d8a32e'), 5, (k, o) => { o.position.set(x + (k % 3 - 1) * .11, .34 + Math.floor(k / 3) * .09, (bump(k, i) - .5) * .08); o.rotation.y = bump(k, 7); });
      box(group, iron(), .09, .02, .02, x + .235, .17);
    });
  }],
  drum: ['Tambour', ({ group, main }) => {
    cyl(group, paint(main), .3, .3, .34, 0, .19, 0, 48);
    for (const y of [.03, .35]) mesh(group, new THREE.TorusGeometry(.305, .024, 10, 56).rotateX(Math.PI / 2), gold(), 0, y);
    cyl(group, material('#f3ead6'), .29, .29, .01, 0, .366, 0, 48);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, b = (i + .5) / 12 * Math.PI * 2;
      rod(group, material('#f2ead8'), [Math.cos(a) * .31, .04, Math.sin(a) * .31], [Math.cos(b) * .31, .34, Math.sin(b) * .31], .006);
      rod(group, material('#f2ead8'), [Math.cos(b) * .31, .34, Math.sin(b) * .31], [Math.cos(a + Math.PI / 6) * .31, .04, Math.sin(a + Math.PI / 6) * .31], .006);
    }
    for (const side of [-1, 1]) { rod(group, material('#c79a68'), [side * .24, .39, -.14], [-side * .12, .42, .16], .014); ball(group, material('#c79a68'), .032, -side * .12, .42, .16); }
  }],
  penguin: ['Pingouin', ({ group, main }) => penguinModel(group, { scarf: main })],
  owl: ['Chouette sur sa bûche', ({ group, context }) => {
    mesh(group, worldUv(new THREE.CylinderGeometry(.14, .17, .45, 32), 'bark'), photoMaterial(context, 'bark'), 0, .22);
    owlModel(group);
  }],
  rabbit: ['Lapin des neiges', ({ group }) => rabbitModel(group)],
  santasack: ['Hotte du Père Noël', ({ group, context, main }) => {
    const cloth = photoMaterial(context, 'velvet', { tint: '#' + new THREE.Color(main).multiplyScalar(1.5).getHexString() }); for (const map of [cloth.map, cloth.normalMap, cloth.roughnessMap]) map?.repeat.set(6, 3);
    const geometry = new THREE.LatheGeometry(new THREE.SplineCurve([[0, 0], [.3, .02], [.42, .2], [.4, .45], [.25, .66], [.13, .74], [.2, .86], [.24, .9]].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(48), 64);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + .07 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 9 + p.getY(i) * 7) * Math.min(1, p.getY(i) * 3);
      p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    }
    geometry.computeVertexNormals();
    cloth.side = THREE.DoubleSide; mesh(group, geometry, cloth);
    mesh(group, new THREE.TorusGeometry(.14, .022, 8, 36).rotateX(Math.PI / 2), gold(), 0, .74);
    [[.05, .88, .02, '#1f5a3c'], [-.11, .85, .05, '#e8e2d0'], [.12, .84, -.08, '#22386a']].forEach(([x, y, z, hex], i) => { mesh(group, new RoundedBoxGeometry(.14, .14, .14, 3, .008), paint(hex), x, y, z).rotation.set(.3, i, .2); mesh(group, new RoundedBoxGeometry(.028, .146, .146, 2, .008), gold(), x, y, z).rotation.set(.3, i, .2); });
  }],
  snowglobe: ['Boule à neige géante', ({ group, context, main }) => {
    lathe(group, wood(context, '#8a5a3a'), [[0, 0], [.5, 0], [.52, .08], [.42, .14], [.4, .26], [.44, .3], [0, .3]], 0, 0, 0, 'planks');
    mesh(group, new THREE.TorusGeometry(.43, .02, 8, 56).rotateX(Math.PI / 2), gold(), 0, .29);
    mesh(group, worldUv(new THREE.SphereGeometry(.42, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, .3, 1), 'snow'), photoMaterial(context, 'snow'), 0, .3);
    for (const [x, z, h] of [[-.14, -.08, .42], [.17, .02, .3], [-.02, -.2, .26]]) {
      for (let i = 0; i < 3; i++) mesh(group, new THREE.ConeGeometry(h * (.3 - i * .06), h * .45, 20), material('#1f4a2c'), x, .4 + h * (.22 + i * .24), z);
    }
    box(group, paint(main), .16, .13, .13, .05, .45, .15); mesh(group, new THREE.ConeGeometry(.13, .1, 4).rotateY(Math.PI / 4), paint('#f4f6fa'), .05, .57, .15);
    box(group, glowMaterial('#ffc27b', 2.5), .04, .05, .005, .05, .45, .218);
    instances(group, new THREE.SphereGeometry(.008, 6, 4), glowMaterial('#eef6ff', 1.4), 150, (i, o) => {
      const r = .42 * Math.cbrt(bump(i, 1)), a = bump(i, 2) * Math.PI * 2, c = bump(i, 3) * 2 - 1, s = Math.sqrt(1 - c * c);
      o.position.set(r * s * Math.cos(a), .72 + r * c * .85, r * s * Math.sin(a));
    });
    mesh(group, new THREE.SphereGeometry(.5, 64, 48), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .02, transparent: true, opacity: .14, clearcoat: 1, clearcoatRoughness: 0, depthWrite: false }), 0, .72).castShadow = false;
  }],
  wheelbarrow: ['Brouette de sapins', ({ group, context, main }) => {
    const m = wood(context);
    plank(group, m, .7, .05, .46, 0, .34);
    for (const z of [-.23, .23]) plank(group, m, .74, .24, .035, 0, .47, z);
    for (const x of [-.36, .36]) plank(group, m, .035, .24, .46, x, .47);
    mesh(group, new THREE.TorusGeometry(.17, .03, 10, 32), iron(), .48, .2);
    for (let i = 0; i < 4; i++) rod(group, iron(), [.48, .2, 0], [.48 + Math.cos(i * Math.PI / 4) * .16, .2 + Math.sin(i * Math.PI / 4) * .16, 0], .008);
    for (const z of [-.18, .18]) { rod(group, m, [.48, .2, z * .3], [-.72, .52, z], .022); rod(group, m, [-.28, .36, z], [-.34, 0, z], .022); }
    for (let i = 0; i < 4; i++) pine(group, new THREE.LineCurve3(V(0, .5), V((i - 1.5) * .26, .86 + .1 * bump(i, 2), (bump(i, 5) - .5) * .3)), .13, { density: 12, seed: i + 1, snow: .3 });
    ball(group, paint(main, { metalness: .6 }), .08, -.1, .68, .12); ball(group, gold(), .06, .16, .66, .1);
  }],
  well: ['Puits à souhaits', ({ group, context, accent }) => {
    const stone = photoMaterial(context, 'drystone'), m = photoMaterial(context, 'timber'), snow = freshSnow(context);
    // Margelle maçonnée : cylindre à uv déroulées, puis couronne de pierres taillées en volume.
    const drum = new THREE.CylinderGeometry(.5, .53, .65, 48, 1, true), uv = drum.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * .33);
    stone.side = THREE.DoubleSide; mesh(group, drum, stone, 0, .325);
    instances(group, worldUv(new RoundedBoxGeometry(.2, .11, .19, 3, .025), 'ashlar'), photoMaterial(context, 'ashlar'), 16, (i, o) => {
      const a = i / 16 * Math.PI * 2; o.position.set(Math.sin(a) * .5, .69 + .01 * bump(i, 3), Math.cos(a) * .5); o.rotation.set((bump(i, 1) - .5) * .06, a, (bump(i, 2) - .5) * .06); o.scale.set(.95 + .07 * bump(i, 4), 1, 1);
    }, ['#ffffff', '#d8d4cc', '#efe9df', '#c4c0ba']);
    instances(group, snowSlab(.2, .17, .05, 3), snow, 16, (i, o) => { const a = i / 16 * Math.PI * 2; o.position.set(Math.sin(a) * .5, .765, Math.cos(a) * .5); o.rotation.y = a; o.scale.set(1.02, .6 + .7 * bump(i, 6), 1); });
    drift(group, snow, .8, .75, .14, 0, 0, 5);
    mesh(group, new THREE.CircleGeometry(.47, 40).rotateX(-Math.PI / 2), paint('#14222e', { roughness: .05, metalness: .5 }), 0, .46);
    for (const x of [-.46, .46]) beam(group, m, .09, 1.05, .09, x, 1.2);
    pole(group, m, [-.52, 1.36, 0], [.52, 1.36, 0], .035); rod(group, iron(), [0, 1.36, 0], [0, 1.02, 0], .006);
    lathe(group, m, [[0, 0], [.08, 0], [.1, .13]], 0, .89, 0, 'planks');
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) beam(group, m, 1.16 + .03 * bump(k, side + 3), .03, .15, 0, 1.94 - k * .078 + (k % 2) * .006, side * (.045 + k * .102), { bevel: .006 }).rotation.x = side * .65;
      snowCap(group, snow, 1.12, .5, .08, 0, 1.845, side * .215, side + 4).rotation.x = side * .65;
    }
    pine(group, new THREE.LineCurve3(V(-.46, 1.58), V(.46, 1.58)), .12, { density: 14, seed: 2, snow: .2 });
    bow(group, satin(accent), .13, 0, 1.56, .12);
  }],
  hay: ['Bottes de paille', ({ group, main }) => {
    // Botte pressée : bloc aux arêtes molles, couvert de brins couchés dans le même sens et de quelques brins fous.
    const core = material('#9a7a34', { roughness: 1 }), twine = material(main, { roughness: .9 });
    const stalk = new THREE.CylinderGeometry(.0028, .0028, 1, 3).rotateZ(Math.PI / 2), blond = material('#ffffff', { roughness: .85 });
    [[-.36, .18, 0, .1], [.38, .18, .05, -.15], [0, .53, 0, .05]].forEach(([x, y, z, turn], k) => {
      const bale = new THREE.Group(); bale.position.set(x, y, z); bale.rotation.y = turn; group.add(bale);
      mesh(bale, new RoundedBoxGeometry(.66, .32, .38, 4, .05), core);
      instances(bale, stalk, blond, 2600, (i, o) => {
        const face = i % 5, u = bump(i, k) - .5, v = bump(i, 2 + k) - .5, loose = bump(i, 8) > .93;
        if (face < 2) o.position.set(u * .6, (face ? 1 : -1) * .168, v * .36);
        else if (face < 4) o.position.set(u * .6, v * .3, (face === 2 ? 1 : -1) * .198);
        else o.position.set((bump(i, 4) > .5 ? 1 : -1) * .338, v * .29, u * .34);
        const spread = loose ? 1.6 : .3;
        o.rotation.set((bump(i, 3) - .5) * spread, (face === 4 ? Math.PI / 2 * bump(i, 9) * 2 : 0) + (bump(i, 5) - .5) * spread, (bump(i, 6) - .5) * spread);
        o.scale.set(face === 4 ? .035 + .03 * bump(i, 7) : .07 + .11 * bump(i, 7), 1, 1);
      }, ['#e2c46c', '#c9a449', '#efd790', '#a8842f']);
      for (const dx of [-.18, .18]) for (const [w, h, d, py, pz] of [[.012, .008, .39, .175, 0], [.012, .008, .39, -.175, 0], [.012, .35, .008, 0, .204], [.012, .35, .008, 0, -.204]]) box(bale, twine, w, h, d, dx, py, pz);
    });
  }],
  bells: ['Cloches suspendues', ({ group, context, main }) => {
    const m = photoMaterial(context, 'timber');
    for (const x of [-.55, .55]) { beam(group, m, .1, 1.5, .1, x, .75); beam(group, m, .06, .42, .06, x - Math.sign(x) * .13, 1.35).rotation.z = Math.sign(x) * -.75; }
    beam(group, m, 1.35, .1, .12, 0, 1.52);
    [[-.28, .9, .8], [0, 1.02, 1], [.28, .82, .72]].forEach(([x, y, s]) => {
      rod(group, material('#a5141f'), [x, 1.48, 0], [x, y + .2 * s, 0], .008);
      lathe(group, paint('#d8a93c', { metalness: .95, roughness: .2, side: THREE.DoubleSide }), [[.02, .2], [.09, .18], [.12, .08], [.13, -.04], [.19, -.12], [.17, -.14]].map(([r, h]) => [r * s, h * s]), x, y);
      ball(group, gold(), .035 * s, x, y - .15 * s);
    });
    pine(group, new THREE.LineCurve3(V(-.62, 1.58), V(.62, 1.58)), .15, { density: 14, seed: 3, snow: .2 });
    bow(group, satin(main), .17, 0, 1.58, .15);
  }]
};

export const YARD_ITEMS = { ...YARD_ITEMS_A, ...YARD_ITEMS_B, ...TREAT_ITEMS, ...CRITTER_ITEMS };

export function buildYardDecor(spec, context = {}) {
  const p = spec.params, group = new THREE.Group();
  (YARD_ITEMS[p.item] ?? YARD_ITEMS.giftpile)[1]({ group, context, main: p.color, accent: p.accent });
  if (p.snow) drift(group, freshSnow(context), .62, .46, .09, 0, 0, 2);
  const motion = animateYard(p, group);
  group.scale.setScalar(p.size);
  return { object: group, animate: motion, dispose: () => disposeTree(group) };
}

// Geste propre à chaque objet ; renvoie (time, settings) => void. L'ensemble des pièces est
// d'abord réuni sous `body` quand il doit bouger d'un bloc.
// Balancement d'une plante dans le vent autour de son collet.
const breeze = (time, settings, phase = 0) => {
  const wind = settings?.wind ?? .3;
  return wind * .03 + (.012 + .04 * Math.abs(wind)) * Math.sin(time * 1.6 + phase) * (.7 + .3 * Math.sin(time * .53 + phase * 2));
};
const swayOf = (group, at, parts) => {
  const top = pivot(group, at, parts);
  return (time, s) => { top.rotation.z = breeze(time, s); top.rotation.x = .5 * breeze(time, s, 1.7); };
};

const GESTURES = {
  ...TREAT_GESTURES, ...CRITTER_GESTURES,
  giftpile(group, items) {
    const gifts = items.filter(child => child.isGroup), top = gifts.at(-1), under = gifts.at(-2);
    const rest = top.position.y, turn = top.rotation.y;
    // Le petit paquet du dessus tressaute : quelque chose l'habite.
    return time => {
      const hop = beat(time, 9, .5) + beat(time, 9, .5, -.7);
      top.position.y = rest + .07 * hop; top.rotation.y = turn + .25 * hop; top.rotation.z = .1 * hop * Math.sin(time * 22);
      under.rotation.z = .03 * beat(time, 9, .9, -.2) * Math.sin(time * 19);
    };
  },
  baubles(group, items) {
    const balls = [0, 1, 2].map(i => {
      const parts = items.slice(i * 3, i * 3 + 3);
      return pivot(group, [parts[0].position.x, 0, parts[0].position.z], parts);
    });
    return (time, s) => balls.forEach((ball, i) => { ball.rotation.z = breeze(time, s, i * 2.1) * .9; });
  },
  topiary: (group, items) => swayOf(group, [0, .42, 0], items.slice(1)),
  pottedfir: (group, items) => swayOf(group, [0, .44, 0], items.slice(1)),
  barrel: (group, items) => swayOf(group, [0, .8, 0], items.filter(child => child.isInstancedMesh || child.position.y > .84)),
  milkcan: (group, items) => swayOf(group, [0, .72, 0], items.filter(child => child.isInstancedMesh)),
  wheelbarrow: (group, items) => swayOf(group, [0, .5, 0], items.filter(child => child.isInstancedMesh)),
  crate(group, items) {
    // Une pomme du dessus roule dans son creux.
    const apples = items.find(child => child.isInstancedMesh), k = (apples.count - 1) * 16;
    const at = apples.instanceMatrix.array, x = at[k + 12], y = at[k + 13];
    return time => {
      const roll = beat(time, 11, 1.4);
      at[k + 12] = x + .03 * roll * Math.sin(time * 6); at[k + 13] = y + .015 * roll;
      apples.instanceMatrix.needsUpdate = true;
    };
  },
  firewood(group, items) {
    // La dernière bûche posée se cale.
    const log = items.filter(child => child.isMesh && Math.abs(child.rotation.x - Math.PI / 2) < 1e-3).at(-1);
    const x = log.position.x, y = log.position.y;
    return time => {
      const settle = beat(time, 14, 1.1);
      log.position.x = x + .025 * settle * Math.sin(time * 9); log.position.y = y + .012 * settle;
    };
  },
  birdhouse(group) {
    // Un oiseau passe la tête par le trou, regarde, puis rentre.
    const bird = new THREE.Group(); group.add(bird);
    ball(bird, paint('#7a5a34', { roughness: .8 }), .042, 0, 0);
    ball(bird, paint('#e8661c', { roughness: .8 }), .028, 0, -.014, .02);
    for (const side of [-1, 1]) ball(bird, paint('#0c0a08'), .007, side * .017, .012, .036);
    mesh(bird, new THREE.ConeGeometry(.011, .03, 8).rotateX(Math.PI / 2), gold(), 0, 0, .052);
    return time => {
      const out = Math.min(1, 2.2 * beat(time, 12, 5));
      bird.visible = out > .02;
      bird.position.set(0, 1.3, .08 + .09 * out);
      bird.rotation.y = .6 * out * Math.sin(time * 3.1); bird.rotation.z = .25 * beat(time, 4, .5) * out;
    };
  },
  signpost(group, items) {
    const arms = items.filter(child => child.isGroup).map(arm => ({ arm, turn: arm.rotation.y }));
    return (time, s) => arms.forEach(({ arm, turn }, i) => { arm.rotation.y = turn + breeze(time, s, i * 1.9) * 2.2; });
  },
  skis(group, items) {
    const skis = items.filter(child => child.isGroup).map(ski => ({ ski, rest: ski.rotation.z }));
    return (time, s) => skis.forEach(({ ski, rest }, i) => {
      ski.rotation.z = rest + .012 * (.3 + Math.abs(s?.wind ?? .3)) * Math.sin(time * 11 + i * 3) * beat(time, 6, 1.5);
    });
  },
  shovel(group, items) {
    const handle = pivot(group, [0, .25, .05], items.slice(0, 2));
    return (time, s) => { handle.rotation.z = breeze(time, s) * .35; };
  },
  drum(group, items) {
    // Les baguettes jouent un roulement, puis se reposent.
    const sticks = [-1, 1].map((side, i) => {
      const base = new THREE.Vector3(side * .24, .39, -.14), tip = new THREE.Vector3(-side * .12, .42, .16);
      const axis = tip.clone().sub(base).cross(new THREE.Vector3(0, 1, 0)).normalize();
      return { node: pivot(group, base.toArray(), items.slice(-4 + i * 2, i ? undefined : -2)), axis };
    });
    return time => {
      const playing = beat(time, 10, 4.5) > 0;
      sticks.forEach(({ node, axis }, i) => {
        node.quaternion.setFromAxisAngle(axis, playing ? .55 * Math.abs(Math.sin(time * 9 + i * Math.PI / 2)) : 0);
      });
    };
  },
  well(group, items) {
    const bucket = pivot(group, [0, 1.36, 0], items.filter(child => child.isMesh && !child.isInstancedMesh
      && Math.abs(child.position.x) < 1e-3 && child.position.y > .8 && child.position.y < 1.25));
    return (time, s) => {
      bucket.rotation.x = (.05 + .18 * Math.abs(s?.wind ?? .3)) * Math.sin(time * 2.1);
      bucket.rotation.y = .5 * Math.sin(time * .47);
    };
  },
  hay(group) {
    // Brins de paille emportés par le vent.
    const straw = createParticles('spindrift', Array.from({ length: 22 }, (_, i) => [(bump(i, 1) - .5) * 1.1, .2 + bump(i, 2) * .5, .22]),
      { color: 0xe6c36a, size: .025, life: 3.5, travel: .22, drift: [.9, 0, .25], opacity: .9, additive: false });
    group.add(straw);
    return (time, s) => { straw.material.uniforms.drift.value.x = .15 + 1.3 * (s?.wind ?? .3); };
  },
  owl(group, items) {
    // La bûche reste en place ; la chouette respire et se penche.
    const owl = pivot(group, [0, .45, 0], items.slice(1));
    return time => {
      owl.scale.y = 1 + .014 * Math.sin(time * 1.9);
      owl.rotation.y = .5 * Math.sin(time * .36) ** 3; owl.rotation.z = .12 * beat(time, 17, 2.2);
    };
  },
  rockinghorse(group, items) {
    // Bascule autour du centre de l'arc des patins : ils roulent au sol.
    const body = pivot(group, [0, .93, 0], items);
    return time => { body.rotation.z = .13 * Math.sin(time * 2.4) * (.55 + .45 * Math.sin(time * .23)); };
  },
  train(group, items) {
    const body = pivot(group, [0, 0, 0], items);
    const steam = createPlume({ time: { value: 0 }, count: 20, life: 2.4, rise: .5, spread: .09, sizeStart: .05, sizeEnd: .22,
      curl: .05, drift: [-.4, 0, 0], color: 0xdfe6f0, opacity: .3, fog: false, name: 'fx-steam' });
    steam.position.set(.59, .53, 0); steam.userData.fx = true; body.add(steam);
    return time => { body.position.y = .006 * Math.abs(Math.sin(time * 9)); body.position.x = .012 * Math.sin(time * 1.3); };
  },
  penguin(group, items) {
    const body = pivot(group, [0, 0, 0], items);
    return time => {
      body.rotation.z = .09 * Math.sin(time * 6) * beat(time, 9, 3.5);
      body.rotation.y = .3 * Math.sin(time * .5);
    };
  },
  rabbit(group, items) {
    const body = pivot(group, [0, 0, 0], items);
    return time => { body.scale.y = 1 + .016 * Math.sin(time * 2.3); body.position.y = .09 * (beat(time, 7, .4) + beat(time, 7, .4, -.55)); };
  },
  santasack(group, items) {
    const body = pivot(group, [0, 0, 0], items);
    // Quelque chose remue dans la hotte.
    return time => { body.rotation.z = .05 * beat(time, 13, 1.4) * Math.sin(time * 18); };
  },
  bells(group) {
    const bells = [-.28, 0, .28].map(x => pivot(group, [x, 1.48, 0],
      group.children.filter(child => child.isMesh && child.position.y > .55 && child.position.y < 1.45 && Math.abs(child.position.x - x) < .12)));
    return (time, s) => bells.forEach((bell, i) => {
      bell.rotation.z = (.04 + .05 * Math.abs(s?.wind ?? .3)) * Math.sin(time * 2.3 + i * 2) + .25 * beat(time, 12, 2.5, i * .25) * Math.sin(time * 7 + i);
    });
  },
  skates(group) {
    const hung = [-1, 1].map(side => pivot(group, [0, 1.2, 0],
      group.children.filter(child => child.position.x * side > .01 && child.position.y < 1.18)));
    return (time, s) => hung.forEach((skate, i) => {
      skate.rotation.z = (.02 + .06 * Math.abs(s?.wind ?? .3)) * Math.sin(time * 1.9 + i * 1.6);
    });
  },
  snowglobe(group) {
    // La neige tombe dans le globe et recommence en haut, sans jamais en sortir.
    const snow = group.children.find(child => child.isInstancedMesh);
    const at = snow.instanceMatrix.array, rest = at.slice();
    return time => {
      for (let i = 0; i < snow.count; i++) {
        const k = i * 16, x = rest[k + 12], z = rest[k + 14];
        const half = Math.sqrt(Math.max(.0001, .42 * .42 - x * x - z * z)) * .85;
        const fallen = (half - (rest[k + 13] - .72) + time * (.035 + .025 * (i % 5) / 5)) % (2 * half);
        at[k + 13] = .72 + half - fallen;
        at[k + 12] = x + .012 * Math.sin(time * 1.7 + i);
      }
      snow.instanceMatrix.needsUpdate = true;
    };
  }
};

function animateYard(p, group) {
  // La plaque de neige au pied, ajoutée en dernier, ne bouge pas avec l'objet.
  const gesture = GESTURES[p.item]?.(group, group.children.slice(0, p.snow ? -1 : undefined));
  // La neige du globe n'est pas une guirlande : elle ne clignote pas.
  const lamps = p.item === 'snowglobe' ? null : twinkle(group);
  group.add(createParticles('glint', surfacePoints(group, p.snow ? 26 : 12), { color: 0xfff0d8, boost: 1.7, size: .04 }));
  const particles = fxUpdater(group);
  return (time, settings) => { lamps?.(time, settings); particles(time); gesture?.(time, settings); };
}
