import * as THREE from 'three';
import { contactShadow } from './textile-decor.js';
import { beat } from './motion-fx.js';
import { blob, eye, limb, patch, sculpt } from './sculpt.js';

// ── Animaux procéduraux ──────────────────────────────────────────────────────────────────
// Chien couché, lapin assis (intérieur) ; hibou et rouge-gorge (rebord de fenêtre) ; renard dans
// la neige (extérieur). Peau continue modelée puis couverte de poils ou de plumes (sculpt.js).
// Chaque constructeur renvoie { group, update(t) } : `update` ne touche qu'à quelques
// transformations (respiration, oreilles, tête, paupières) et reçoit le temps de vie de la scène.
// Les volumes sont décrits museau vers +x puis retournés : dans le groupe, la face regarde −x.
// Tous les animaux sont posés au sol : le groupe est décalé pour que le point le plus bas soit en y = 0.

const SIDES = [-1, 1];

function animal(name) {
  const group = new THREE.Group(); group.name = name;
  const model = new THREE.Group(); model.rotation.y = Math.PI; group.add(model);
  return { group, model };
}

// Pose le groupe au sol : le point le plus bas touche y = 0 (contact réel, pas de flottement).
function grounded(group) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3();
  group.traverse(child => { if (child.isMesh && child.name !== 'pet-shadow') box.expandByObject(child); });
  group.position.y -= box.min.y;
  group.updateMatrixWorld(true);
  return group;
}

// Partie articulée : pivot en `at` ; ses volumes restent décrits dans le repère du corps.
function joint(parent, at) {
  const pivot = new THREE.Group(), local = new THREE.Group();
  pivot.position.set(...at); local.position.set(...at).negate();
  pivot.add(local); parent.add(pivot);
  return { pivot, local };
}

// Œil avec son reflet, dans un groupe que la paupière peut écraser.
function petEye(parent, x, y, z, radius, iris) {
  const socket = new THREE.Group(); socket.position.set(x, y, z);
  if (z < 0) socket.scale.z = -1;
  eye(socket, 0, 0, 0, radius, iris); parent.add(socket);
  return socket;
}

// Clignement : les yeux s'écrasent un instant, à intervalles irréguliers.
function blink(eyes, t, period) {
  const open = 1 - .9 * Math.max(beat(t, period, .18), beat(t, period * 2.7, .18, 1.1));
  for (const socket of eyes) socket.scale.y = open;
}

function addShadow(group, width, depth, opacity = .5) {
  const shade = contactShadow(width, depth, { kind: 'round', opacity });
  shade.position.y = .002; shade.name = 'pet-shadow'; group.add(shade);
}

// ── Chien couché (retriever fauve) : poitrail au sol, pattes avant allongées, queue rabattue ──
// Longueur ≈ 0,85 m (le chat de la cheminée fait ≈ 0,5 m), hauteur ≈ 0,4 m.
export function createDog() {
  const { group, model } = animal('pet-dog');
  const coat = '#b9813f', dark = '#8a5728', light = '#e3c595';
  const parts = [blob([.09, .15, 0], [.14, .14, .12], coat), blob([-.07, .135, 0], [.19, .115, .115], coat),
    blob([-.21, .13, 0], [.13, .12, .12], coat), limb([.13, .18, 0], [.22, .29, 0], .085, .058, coat)];
  for (const side of SIDES) parts.push(
    limb([.12, .12, side * .075], [.17, .035, side * .085], .05, .032, coat),
    limb([.17, .035, side * .085], [.34, .028, side * .082], .03, .026, coat), blob([.355, .027, side * .082], [.042, .027, .033], light),
    blob([-.19, .1, side * .11], [.105, .085, .05], coat), limb([-.19, .045, side * .14], [-.03, .026, side * .15], .034, .025, coat),
    blob([-.015, .025, side * .15], [.038, .025, .03], light));
  const body = joint(model, [0, 0, 0]);
  sculpt(body.local, { parts, cell: .009, blend: .045, mottle: .025, patches: [
    patch([-.05, .27, 0], [.22, .06, .09], dark, .7), patch([.21, .15, 0], [.07, .1, .08], light, .6), patch([-.03, .03, 0], [.22, .05, .1], light, .6)
  ], fur: { count: 13000, length: .02, width: .0022, flow: [-1, -.35, 0], lie: 4 } });

  const head = joint(model, [.22, .3, 0]);
  sculpt(head.local, { parts: [blob([.25, .33, 0], [.078, .07, .07], coat), limb([.27, .31, 0], [.365, .292, 0], .043, .029, coat),
    limb([.27, .288, 0], [.345, .268, 0], .03, .019, coat), limb([.21, .28, 0], [.25, .32, 0], .062, .056, coat)],
  cell: .006, blend: .026, mottle: .025, patches: [patch([.36, .28, 0], [.06, .04, .04], light, .6), patch([.25, .4, 0], [.06, .02, .05], dark, .7),
    patch([.393, .298, 0], [.018, .022, .026], '#2a1a12', .3)],
  fur: { count: 3600, length: .009, width: .0017, flow: [-1, -.2, 0], lie: 3 } });
  sculpt(head.local, { parts: [blob([.392, .3, 0], [.015, .015, .021], '#120d0c')], cell: .0035, mottle: .1, surface: { roughness: .35 } });
  const eyes = SIDES.map(side => petEye(head.local, .312, .345, side * .042, .0095, '#2b1608'));
  // Paupières supérieures : sans elles le regard est rond comme celui d'une peluche.
  sculpt(head.local, { parts: SIDES.map(side => limb([.3, .36, side * .032], [.318, .354, side * .056], .008, .006, coat)), cell: .004, blend: .008 });
  const ears = SIDES.map(side => {
    const ear = joint(head.local, [.235, .375, side * .06]);
    sculpt(ear.local, { parts: [blob([.232, .345, side * .074], [.032, .038, .014], dark), blob([.238, .29, side * .082], [.028, .048, .011], dark),
      limb([.235, .37, side * .06], [.232, .34, side * .074], .018, .02, dark)], cell: .005, blend: .025,
    fur: { count: 900, length: .026, width: .0012, flow: [0, -1, 0], lie: 3.5 } });
    return ear.pivot;
  });
  const tail = joint(model, [-.3, .08, 0]);
  sculpt(tail.local, { parts: [limb([-.3, .1, 0], [-.4, .045, .04], .045, .034, coat), limb([-.4, .045, .04], [-.4, .03, .15], .034, .024, coat),
    limb([-.4, .03, .15], [-.32, .025, .2], .024, .01, light)], cell: .007, blend: .03,
  fur: { count: 2400, length: .045, width: .0013, flow: [-1, -.3, .3], lie: 3 } });
  addShadow(group, .95, .5, .5);
  grounded(group);
  return {
    group,
    update(t) {
      const b = Math.sin(t * 2 * Math.PI / 3.2);
      body.pivot.scale.y = 1 + .014 * (b * .5 + .5);
      const look = beat(t, 29, 5, 8);
      head.pivot.position.y = .3 + .002 * b;
      head.pivot.rotation.z = .16 * look; head.pivot.rotation.y = .35 * look * Math.sin(t * .9);
      // Oreille : un battement rare, pendant une demi-seconde.
      const tw = (t / 17) % 1; const flick = tw < .03 ? Math.sin(tw / .03 * Math.PI) * .22 : 0;
      ears[0].rotation.x = flick; ears[1].rotation.x = .1 * beat(t, 23, .5, 4);
      blink(eyes, t, 4.3);
      // La queue bat le sol par salves.
      tail.pivot.rotation.y = .18 * beat(t, 12, 3) * Math.sin(t * 11);
    }
  };
}

// ── Lapin assis : fourrure gris-brun, ventre clair, oreilles longues, nez qui frémit ─────────
// Hauteur ≈ 0,34 m.
export function createRabbit() {
  const { group, model } = animal('pet-rabbit');
  const coat = '#8d755c', light = '#d9cbb6', dark = '#6a5644';
  const parts = [blob([-.035, .095, 0], [.11, .092, .085], coat), blob([.015, .12, 0], [.075, .095, .07], coat), limb([.04, .15, 0], [.065, .2, 0], .052, .046, coat),
    blob([-.14, .07, 0], .034, light)];
  for (const side of SIDES) parts.push(blob([-.04, .062, side * .062], [.078, .058, .035], coat),
    limb([-.055, .016, side * .072], [.06, .015, side * .066], .018, .015, coat),
    limb([.052, .115, side * .034], [.085, .018, side * .036], .025, .015, coat), blob([.095, .014, side * .036], [.022, .014, .018], light));
  const body = joint(model, [0, 0, 0]);
  sculpt(body.local, { parts, cell: .006, blend: .028, mottle: .07, patches: [
    patch([.075, .1, 0], [.045, .08, .055], light, .6), patch([-.04, .19, 0], [.1, .04, .06], dark, .7)
  ], fur: { count: 9000, length: .013, width: .0009, flow: [-1, -.5, 0], lie: 2.6 } });

  const head = joint(model, [.065, .21, 0]);
  sculpt(head.local, { parts: [blob([.085, .232, 0], [.058, .052, .048], coat), blob([.128, .216, 0], [.031, .028, .031], coat), limb([.05, .18, 0], [.08, .22, 0], .042, .04, coat)],
    cell: .0045, blend: .018, mottle: .06, patches: [patch([.145, .207, 0], [.022, .022, .03], light, .7), patch([.1, .19, 0], [.04, .018, .035], light, .7),
      ...SIDES.map(side => patch([.108, .247, side * .038], [.019, .017, .016], light, .6))],
    fur: { count: 3000, length: .007, width: .0007, flow: [-1, -.3, 0], lie: 2.6 } });
  const nose = sculpt(head.local, { parts: [blob([.157, .222, 0], [.006, .0055, .01], '#a8675f')], cell: .0022, surface: { roughness: .5 } });
  const eyes = SIDES.map(side => petEye(head.local, .108, .243, side * .042, .0095, '#1c0d07'));
  const ears = SIDES.map(side => {
    const ear = joint(head.local, [.06, .27, side * .022]);
    sculpt(ear.local, { parts: [limb([.062, .268, side * .022], [.035, .33, side * .032], .012, .022, coat),
      limb([.035, .33, side * .032], [.012, .39, side * .04], .022, .007, coat)], cell: .0035, blend: .012,
    patches: [patch([.043, .335, side * .033], [.022, .052, .012], '#b9847c', .5), patch([.012, .388, side * .04], [.016, .02, .014], dark, .6)],
    fur: { count: 800, length: .006, width: .0006, flow: [-.35, 1, 0], lie: 3 } });
    return ear.pivot;
  });
  const whisker = new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: .6 });
  for (const side of SIDES) for (let i = 0; i < 3; i++) {
    const hair = new THREE.Mesh(new THREE.CylinderGeometry(.00025, .0006, .065, 3), whisker);
    hair.position.set(.14, .208 + (i - 1) * .006, side * .055); hair.rotation.set(side * (Math.PI / 2 - .2), 0, (i - 1) * .2 - .2);
    head.local.add(hair);
  }
  addShadow(group, .36, .26, .45);
  grounded(group);
  return {
    group,
    update(t) {
      const b = Math.sin(t * 2 * Math.PI / 3.0);
      body.pivot.scale.y = 1 + .016 * (b * .5 + .5);
      // Nez : frémissement rapide (≈ 3,5 Hz), faible amplitude, par à-coups.
      const twitch = Math.sin(t * 2 * Math.PI * 3.5) * Math.sin(t * .9) > .2 ? 1 : 0;
      nose.position.y = .0012 * twitch;
      blink(eyes, t, 5.1);
      ears[0].rotation.x = -.35 * beat(t, 9, 1.1); ears[1].rotation.x = .35 * beat(t, 13, .9, 5);
      // Toilette : la tête plonge et s'agite entre les pattes.
      const wash = beat(t, 21, 3, 6);
      head.pivot.rotation.z = -.45 * wash + .06 * wash * Math.sin(t * 16);
      head.pivot.rotation.y = .03 * Math.sin(t * .27) + .5 * beat(t, 16, 2.5, 2);
    }
  };
}

// ── Hibou moyen-duc, perché sur le rebord : disque facial, aigrettes, yeux ambrés ───────────
// Pieds au contact du rebord (y = 0). Hauteur ≈ 0,4 m.
export function createOwl() {
  const { group, model } = animal('pet-owl');
  const brown = '#8a6440', dark = '#4a321f', pale = '#dcc7a0';
  const body = joint(model, [0, 0, 0]);
  // Poitrail strié de brun.
  const streaks = Array.from({ length: 30 }, (_, i) => {
    const column = i % 5, row = Math.floor(i / 5);
    return patch([.072, .055 + row * .018 + (column % 2) * .008, (column - 2) * .022 + (row % 2) * .01], [.03, .011, .0045], '#5a3a22', .6);
  });
  sculpt(body.local, { parts: [blob([0, .112, 0], [.072, .098, .072], brown), limb([-.035, .08, 0], [-.07, .012, 0], .035, .016, dark)],
    cell: .0045, blend: .025, mottle: .22, patches: [patch([.06, .1, 0], [.045, .085, .055], pale, .4), ...streaks],
    fur: { count: 6500, length: .014, width: .002, flow: [0, -1, 0], lie: 3.4 } });
  const wings = SIDES.map(side => {
    const wing = joint(body.local, [-.005, .17, side * .058]);
    sculpt(wing.local, { parts: [limb([-.002, .165, side * .062], [-.02, .1, side * .074], .026, .024, brown),
      limb([-.02, .1, side * .074], [-.062, .035, side * .05], .023, .005, dark)], cell: .0045, blend: .02, mottle: .25,
    patches: [.14, .11, .085].map(y => patch([-.015, y, side * .09], [.045, .006, .025], pale, .6)),
    fur: { count: 1100, length: .018, width: .0028, flow: [-.35, -1, 0], lie: 6 } });
    return wing.pivot;
  });
  const head = joint(model, [0, .19, 0]);
  sculpt(head.local, { parts: [blob([.004, .238, 0], [.07, .063, .074], brown), ...SIDES.map(side => limb([0, .285, side * .042], [-.01, .345, side * .062], .016, .002, dark))],
    cell: .004, blend: .016, mottle: .22, patches: [
      ...SIDES.map(side => patch([.062, .236, side * .03], [.03, .042, .033], '#4a3020', .25)),
      ...SIDES.map(side => patch([.066, .235, side * .028], [.028, .034, .028], pale, .3)),
      patch([.07, .258, 0], [.02, .035, .007], dark, .6)
    ], fur: { count: 3800, length: .012, width: .0016, flow: [-1, -.4, 0], lie: 3 } });
  const eyes = SIDES.map(side => {
    const socket = petEye(head.local, .062, .242, side * .029, .0132, '#d8870c');
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(.0078, 16, 12), new THREE.MeshPhysicalMaterial({ color: 0x050302, roughness: .05, clearcoat: 1 }));
    pupil.position.x = .0098; socket.add(pupil);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(.0024, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    glint.position.set(.0172, .0042, .003); socket.add(glint);
    return socket;
  });
  sculpt(head.local, { parts: [limb([.072, .228, 0], [.088, .204, 0], .009, .0015, '#3a3128')], cell: .0025, blend: .006, surface: { roughness: .3 } });
  const talons = [];
  for (const side of SIDES) for (const toe of [-.014, 0, .014]) talons.push(limb([.028, .016, side * .03], [.064, .005, side * .03 + toe], .007, .002, '#8b7250'));
  sculpt(model, { parts: talons, cell: .0025, blend: .007, surface: { roughness: .45 } });
  group.scale.setScalar(1.3);
  grounded(group);
  return {
    group,
    update(t) {
      // Rotation lente de la tête, ±40°, un cycle d'environ 26 s, avec un temps d'arrêt aux extrémités.
      const s = Math.sin(t * 2 * Math.PI / 26);
      head.pivot.rotation.y = .7 * Math.sign(s) * Math.pow(Math.abs(s), .7);
      head.pivot.rotation.x = .03 * Math.sin(t * .4) + .18 * beat(t, 19, 1.4, 7);
      blink(eyes, t, 6.7);
      const fluff = beat(t, 31, 1.6, 12);
      wings.forEach((wing, i) => { wing.rotation.x = (i ? -1 : 1) * (.45 * fluff + .1 * fluff * Math.sin(t * 25)); });
    }
  };
}

// ── Rouge-gorge posé sur le rebord : silhouette ronde, poitrail orange vif, bec fin ─────────
// Pattes sur le rebord. Agrandi (≈ 0,35 m de long) pour rester lisible depuis la caméra.
export function createRobin() {
  const { group, model } = animal('pet-robin');
  const olive = '#7a6440', dark = '#4c3d28', orange = '#d9591c', belly = '#d8ccb6', grey = '#8f949a';
  const body = joint(model, [0, .03, 0]);
  sculpt(body.local, { parts: [blob([-.004, .055, 0], [.042, .036, .034], olive), blob([.014, .06, 0], [.03, .034, .031], olive),
    limb([-.03, .056, 0], [-.088, .072, 0], .014, .004, dark)], cell: .0022, blend: .012, mottle: .18, patches: [
    patch([.04, .062, 0], [.022, .034, .034], grey, .35), patch([.042, .06, 0], [.022, .03, .028], orange, .25), patch([.012, .026, 0], [.04, .02, .032], belly, .5)
  ], fur: { count: 3600, length: .0075, width: .0008, flow: [-1, -.4, 0], lie: 3.4 } });
  const wings = SIDES.map(side => {
    const wing = joint(body.local, [.012, .072, side * .028]);
    sculpt(wing.local, { parts: [blob([-.008, .062, side * .032], [.026, .018, .007], olive), limb([-.018, .06, side * .032], [-.064, .054, side * .022], .01, .0025, dark)],
      cell: .0018, blend: .008, mottle: .2, patches: [patch([-.012, .066, side * .038], [.016, .003, .008], '#b89a6a', .6)],
      fur: { count: 450, length: .011, width: .0011, flow: [-1, -.2, 0], lie: 4 } });
    return wing.pivot;
  });
  const head = joint(model, [.018, .082, 0]);
  sculpt(head.local, { parts: [blob([.032, .097, 0], [.027, .025, .026], olive)], cell: .0018, mottle: .14, patches: [
    patch([.052, .097, 0], [.015, .021, .026], grey, .3), patch([.055, .093, 0], [.015, .019, .022], orange, .25)
  ], fur: { count: 1400, length: .0045, width: .0006, flow: [-1, -.2, 0], lie: 3.4 } });
  const eyes = SIDES.map(side => petEye(head.local, .0485, .103, side * .0185, .0046, '#0a0604'));
  sculpt(head.local, { parts: [limb([.056, .0975, 0], [.072, .094, 0], .0046, .0008, '#2b211b')], cell: .0012, blend: .003, surface: { roughness: .3 } });
  const legs = [];
  for (const side of SIDES) {
    legs.push(limb([0, .032, side * .012], [.004, .003, side * .014], .0028, .0022, '#5d4636'));
    for (const toe of [-.008, 0, .008]) legs.push(limb([.004, .003, side * .014], [.02, .0016, side * .014 + toe], .0018, .001, '#5d4636'));
    legs.push(limb([.004, .003, side * .014], [-.01, .0016, side * .014], .0018, .001, '#5d4636'));
  }
  sculpt(model, { parts: legs, cell: .0009, blend: .0022, surface: { roughness: .5 } });
  group.scale.setScalar(2.6);
  grounded(group);
  let rest = null;
  return {
    group,
    update(t) {
      // Deux petits bonds d'affilée, ailes entrouvertes ; position reprise à chaque déplacement du groupe.
      rest ??= group.position.y;
      const hop = beat(t, 8, .35) + beat(t, 8, .35, -.45);
      group.position.y = rest + .035 * hop;
      wings.forEach((wing, i) => { wing.rotation.x = (i ? -1 : 1) * hop * (.9 + .5 * Math.sin(t * 40)); });
      const b = Math.sin(t * 2 * Math.PI / 2.6);
      // Gonfle vers le haut : le pivot est sous le ventre, qui ne s'enfonce pas sous les pattes.
      body.pivot.scale.y = 1 + .035 * (b * .5 + .5);
      head.pivot.position.y = .082 - .016 * beat(t, 13, .9, 4) * Math.abs(Math.sin(t * 12));
      // Petit coup de tête, rare.
      const tw = (t / 11) % 1; head.pivot.rotation.x = tw < .04 ? .25 * Math.sin(tw / .04 * Math.PI) : 0;
    }
  };
}

// ── Renard roux debout dans la neige : poitrail et pointe de queue blancs, bas noirs ───────
// Pattes au contact de la neige. Longueur ≈ 0,95 m, queue comprise.
export function createFox() {
  const { group, model } = animal('pet-fox');
  const red = '#bd581f', deep = '#8f3f18', white = '#eee6d8', black = '#1e1613';
  const parts = [blob([.1, .25, 0], [.11, .1, .085], red), blob([-.02, .242, 0], [.15, .074, .07], red), blob([-.13, .252, 0], [.095, .09, .08], red),
    limb([.14, .28, 0], [.23, .355, 0], .066, .045, red)];
  for (const side of SIDES) {
    const z = side * .052;
    parts.push(limb([.12, .24, z], [.135, .13, z], .038, .018, red), limb([.135, .13, z], [.14, .024, z], .017, .012, black),
      blob([.152, .016, z], [.026, .016, .018], black),
      limb([-.13, .25, z], [-.095, .16, z], .056, .026, red), limb([-.095, .16, z], [-.17, .1, z], .024, .014, red),
      limb([-.17, .1, z], [-.15, .024, z], .014, .012, black), blob([-.137, .016, z], [.027, .016, .018], black));
  }
  const body = joint(model, [0, .2, 0]);
  sculpt(body.local, { parts, cell: .0075, blend: .035, mottle: .045, patches: [
    patch([.19, .25, 0], [.075, .09, .07], white, .35), patch([.02, .175, 0], [.17, .04, .06], white, .5), patch([-.02, .32, 0], [.2, .035, .045], deep, .7),
    ...SIDES.flatMap(side => [patch([.142, .055, side * .052], [.05, .085, .032], black, .3), patch([-.15, .055, side * .052], [.055, .08, .032], black, .3)])
  ], fur: { count: 11000, length: .02, width: .0012, flow: [-1, -.35, 0], lie: 3 } });

  const head = joint(model, [.22, .35, 0]);
  sculpt(head.local, { parts: [blob([.262, .385, 0], [.062, .055, .062], red), limb([.29, .375, 0], [.385, .352, 0], .032, .012, red),
    limb([.27, .352, 0], [.362, .338, 0], .026, .01, white), ...SIDES.map(side => blob([.262, .362, side * .04], [.04, .032, .032], white)),
    ...SIDES.map(side => limb([.25, .42, side * .037], [.232, .508, side * .062], .026, .002, red))],
  cell: .0045, blend: .018, mottle: .1, patches: [patch([.31, .345, 0], [.075, .028, .065], white, .3),
    ...SIDES.flatMap(side => [patch([.256, .465, side * .052], [.022, .035, .012], '#d9b9a0', .4), patch([.23, .505, side * .063], [.022, .028, .018], black, .4),
      patch([.318, .385, side * .03], [.022, .007, .008], black, .6)])],
  fur: { count: 3600, length: .011, width: .0009, flow: [-1, -.25, 0], lie: 3 } });
  sculpt(head.local, { parts: [blob([.394, .354, 0], [.012, .0105, .013], '#0f0b0a')], cell: .0028, surface: { roughness: .3 } });
  const eyes = SIDES.map(side => petEye(head.local, .308, .397, side * .039, .0085, '#8a4e0c'));
  const tail = joint(model, [-.2, .27, 0]);
  sculpt(tail.local, { parts: [limb([-.2, .27, 0], [-.31, .21, .01], .03, .062, red), limb([-.31, .21, .01], [-.43, .145, .02], .062, .05, red),
    limb([-.43, .145, .02], [-.53, .11, .025], .048, .008, white)], cell: .0065, blend: .03, mottle: .14,
  patches: [patch([-.51, .115, .025], [.085, .06, .065], white, .25)],
  fur: { count: 5200, length: .045, width: .0014, flow: [-1, -.45, 0], lie: 2.8 } });
  addShadow(group, .75, .26, .4);
  grounded(group);
  return {
    group,
    update(t) {
      const b = Math.sin(t * 2 * Math.PI / 3.4);
      body.pivot.scale.y = 1 + .012 * (b * .5 + .5);
      // Flaire la neige, puis relève la tête et guette.
      const sniff = beat(t, 17, 5);
      head.pivot.rotation.z = -1 * sniff - .05 * sniff * Math.sin(t * 9);
      head.pivot.position.y = .35 - .09 * sniff;
      head.pivot.rotation.y = .04 * Math.sin(t * .31) + .5 * beat(t, 26, 4, 9);
      tail.pivot.rotation.y = .06 * Math.sin(t * .8) + .2 * beat(t, 11, 1.6, 3) * Math.sin(t * 6);
      blink(eyes, t, 5.7);
    }
  };
}
