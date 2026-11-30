import * as THREE from 'three';
import { createDecoratedTree, treeDetail } from './christmas-tree.js';
import { createWindowView } from './window-view.js';
import { contactShadow, createRug, createGifts } from './textile-decor.js';
import { decorBase, decorParams, selectVariant } from './decor-models.js';

// Cadeaux : modélisés avec les autres textiles (papier, rubans, sachets).
export { createGifts };

export function buildRoom(scene, textures, { width = 24, depth = 16, height = 7, wallZ = -5, window: windowSpec, quality = 'medium', wallpaper = false } = {}) {
  const floorSet = textures.pbr('planks', { tone: [.4, .25, .14], planks: 8 }, [width/2.4, depth/1.6]);
  // Parquet vitrifié satiné : la carte de rugosité module ce plafond (fil du bois plus mat que le vernis).
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ ...floorSet, roughness: .68, envMapIntensity: 1 }));
  floor.rotation.x = -Math.PI/2; floor.position.z = wallZ + depth/2; floor.receiveShadow = true; scene.add(floor);
  // Papier peint (tuiles de 3 m) ou enduit chaulé.
  const plasterSet = wallpaper ? textures.pbr('wallpaper', {}, [width / 3, height / 3]) : textures.pbr('plaster', { tone: [.62, .58, .5] }, [5, 2]);
  const plaster = new THREE.MeshStandardMaterial({ ...plasterSet });
  for (const sx of [-width/2, width/2]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(depth, height), plaster);
    side.position.set(sx, height/2, wallZ + depth/2);
    side.rotation.y = sx < 0 ? Math.PI/2 : -Math.PI/2;
    side.receiveShadow = true; scene.add(side);
  }
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(width, height, 1, 1), plaster);
  wall.position.set(0, height/2, wallZ); wall.receiveShadow = true; scene.add(wall);
  const panelSet = textures.pbr('planks', { tone: [.5, .34, .2], planks: 3, seed: 5 }, [6, 1]);
  const panelMaterial = new THREE.MeshStandardMaterial({ ...panelSet, roughness: .8 });
  const wainscot = new THREE.Mesh(new THREE.BoxGeometry(width, 1.25, .05), panelMaterial);
  wainscot.position.set(0, .625, wallZ + .025); wainscot.receiveShadow = true; scene.add(wainscot);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(width, .06, .09), panelMaterial);
  rail.position.set(0, 1.27, wallZ + .045); rail.castShadow = true; scene.add(rail);
  // Plinthe peinte (laque satinée, blanc cassé un peu patiné), qui reçoit l'ombre des meubles.
  const baseboard = new THREE.Mesh(new THREE.BoxGeometry(width, .16, .07), new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: .55 }));
  baseboard.position.set(0, .08, wallZ + .085); baseboard.receiveShadow = true; scene.add(baseboard);
  // Occlusion des angles rentrants (pied des murs) : sans GTAO, le parquet et les murs se
  // rejoignent sans ombre et la pièce paraît une maquette. Dégradés plaqués au sol le long des
  // murs et sur le bas des murs latéraux.
  const corner = (w, d, x, z, rotationY, opacity = .65) => {
    const m = contactShadow(w, d, { kind: 'edge', opacity });
    m.position.set(x, .002, z); m.rotation.y = rotationY; scene.add(m);
    return m;
  };
  corner(width, .55, 0, wallZ + .12 + .55 / 2, 0);
  for (const side of [-1, 1]) corner(depth, .55, side * (width / 2 - .55 / 2), wallZ + depth / 2, -side * Math.PI / 2);
  for (const side of [-1, 1]) {
    const wallShade = contactShadow(depth, .8, { kind: 'edge', opacity: .45 });
    // Plaqué contre le mur latéral, plus sombre au ras du sol.
    wallShade.rotation.set(-Math.PI / 2, side * Math.PI / 2, 0, 'YXZ');
    wallShade.position.set(side * (width / 2 - .004), .4, wallZ + depth / 2);
    scene.add(wallShade);
  }
  let view = null;
  if (windowSpec) {
    const { x, y, w, h } = windowSpec;
    // Mur percé : quatre panneaux autour de l'ouverture.
    wall.visible = false;
    const piece = (pw, ph, px, py) => {
      if (pw <= 0 || ph <= 0) return;
      const geometry = new THREE.PlaneGeometry(pw, ph);
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (px - pw/2 + uv.getX(i)*pw + width/2) / width, (py - ph/2 + uv.getY(i)*ph) / height);
      const m = new THREE.Mesh(geometry, plaster);
      m.position.set(px, py, wallZ); m.receiveShadow = true; m.castShadow = true; scene.add(m);
    };
    const left = x - w/2, right = x + w/2, bottom = y - h/2, top = y + h/2;
    piece(left + width/2, height, (-width/2 + left)/2, height/2);
    piece(width/2 - right, height, (right + width/2)/2, height/2);
    piece(w, bottom, x, bottom/2);
    piece(w, height - top, x, (top + height)/2);
    // Embrasure (épaisseur du mur).
    const reveal = new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: .8 });
    const jamb = (jw, jh, jd, jx, jy) => { const m = new THREE.Mesh(new THREE.BoxGeometry(jw, jh, jd), reveal); m.position.set(jx, jy, wallZ - jd/2); m.receiveShadow = m.castShadow = true; scene.add(m); };
    jamb(.04, h, .3, left - .02, y); jamb(.04, h, .3, right + .02, y); jamb(w + .08, .04, .3, x, top + .02); jamb(w + .08, .04, .3, x, bottom - .02);
    view = createWindowView(scene, textures, { wallZ: wallZ - .3, x, quality });
    const frame = new THREE.MeshStandardMaterial({ color: 0xeae4d8, roughness: .45 });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .02, metalness: 0, transparent: true, opacity: .05, envMapIntensity: .3, depthWrite: false }));
    glass.position.set(x, y, wallZ - .15); glass.userData.noAO = true; scene.add(glass);
    const bar = (bw, bh, px, py, pz = wallZ - .12) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, .08), frame); m.position.set(px, py, pz); m.castShadow = true; scene.add(m); };
    bar(w, .09, x, top - .045); bar(w, .12, x, bottom + .06); bar(.09, h, left + .045, y); bar(.09, h, right - .045, y);
    bar(.05, h, x, y); bar(w, .05, x, y + h * .12);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + .35, .06, .3), frame);
    sill.position.set(x, bottom - .03, wallZ + .1); sill.castShadow = sill.receiveShadow = true; scene.add(sill);
  }
  return { floor, wall, plaster, view };
}

// Lampadaire : pied en laiton, abat-jour en tissu éclairé de l'intérieur. La lumière de la
// pièce vient de la lampe ponctuelle placée dans l'abat-jour (voir createChristmasTreeScene).
function createFloorLamp() {
  const lamp = new THREE.Group(); lamp.name = 'floor-lamp';
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a4e, metalness: .85, roughness: .32 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.17, .2, .035, 40), brass);
  base.position.y = .018;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.014, .016, 1.5, 16), brass);
  pole.position.y = .78;
  // Abat-jour en lin : diffusant, lumineux de l'intérieur (émission chaude), ouvert en haut et en bas.
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(.2, .28, .34, 48, 1, true), new THREE.MeshStandardMaterial({
    color: 0xeadcc2, emissive: 0xffb466, emissiveIntensity: 1.6, roughness: .95, side: THREE.DoubleSide
  }));
  shade.position.y = 1.56; shade.userData.noAO = true;
  lamp.add(base, pole, shade);
  lamp.traverse(mesh => { if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = mesh !== shade; });
  lamp.add(contactShadow(.4, .4, { kind: 'round', opacity: .7 }));
  return lamp;
}

// Tableau : paysage d'hiver peint (ciel crépusculaire, montagnes, sapins), cadre doré.
function paintingTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 544;
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, 340);
  sky.addColorStop(0, '#2f3d57'); sky.addColorStop(.6, '#8d7c86'); sky.addColorStop(1, '#d9a978');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 768, 544);
  let state = 17;
  const rand = () => ((state = (state * 9301 + 49297) % 233280) / 233280);
  const ridge = (base, amplitude, color, roughness) => {
    ctx.beginPath(); ctx.moveTo(0, 544);
    for (let x = 0; x <= 768; x += 8) ctx.lineTo(x, base - amplitude * (Math.sin(x * .011 + base) * .6 + Math.sin(x * .031) * .3 + rand() * roughness));
    ctx.lineTo(768, 544); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  };
  ridge(300, 90, '#6f7891', .3); ridge(350, 55, '#4c566d', .25);
  // Champ de neige et sapins en silhouettes.
  const snow = ctx.createLinearGradient(0, 360, 0, 544);
  snow.addColorStop(0, '#c9cdd6'); snow.addColorStop(1, '#8d93a6');
  ctx.fillStyle = snow; ctx.fillRect(0, 380, 768, 164);
  for (let i = 0; i < 26; i++) {
    const x = rand() * 768, y = 380 + rand() * 60, h = 50 + rand() * 90, w = h * .38;
    ctx.fillStyle = `rgba(${28 + rand() * 12}, ${42 + rand() * 12}, ${38 + rand() * 10}, .95)`;
    ctx.beginPath(); ctx.moveTo(x, y - h);
    for (let k = 1; k <= 5; k++) { const t = k / 5; ctx.lineTo(x + w * t * .5, y - h + h * t); ctx.lineTo(x + w * t * .3, y - h + h * t); }
    for (let k = 5; k >= 1; k--) { const t = k / 5; ctx.lineTo(x - w * t * .3, y - h + h * t); ctx.lineTo(x - w * t * .5, y - h + h * t); }
    ctx.closePath(); ctx.fill();
  }
  // Touches de pinceau : grain de toile et coups de brosse légers.
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = `rgba(${rand() > .5 ? '255,245,230' : '20,18,24'}, ${.03 + rand() * .04})`;
    ctx.fillRect(rand() * 768, rand() * 544, 6 + rand() * 18, 1.5 + rand() * 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function createPainting(width = 1.15, height = .82) {
  const painting = new THREE.Group(); painting.name = 'wall-painting';
  const canvasMaterial = new THREE.MeshStandardMaterial({ map: paintingTexture(), roughness: .72 });
  const canvas = new THREE.Mesh(new THREE.PlaneGeometry(width, height), canvasMaterial);
  canvas.position.z = .03;
  const gilt = new THREE.MeshStandardMaterial({ color: 0x9c7a3c, metalness: .8, roughness: .38 });
  const frame = .075;
  for (const [w, h, x, y] of [[width + frame * 2, frame, 0, (height + frame) / 2], [width + frame * 2, frame, 0, -(height + frame) / 2],
    [frame, height, (width + frame) / 2, 0], [frame, height, -(width + frame) / 2, 0]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, .06), gilt);
    bar.position.set(x, y, .03); painting.add(bar);
  }
  painting.add(canvas);
  painting.traverse(mesh => { if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true; });
  return painting;
}

export function createChristmasTreeScene(scene, initialQuality, { textures, settings } = {}) {
  scene.background = new THREE.Color(0x0c0a08);
  const hemisphere = new THREE.HemisphereLight(0xffe2c0, 0x2a1a10, .25);
  scene.add(hemisphere);
  // Lumière principale : lampe chaude hors champ, ombres douces.
  const keyLight = new THREE.SpotLight(0xffd2a0, 60, 20, .8, .9, 2);
  keyLight.position.set(-4, 6.5, 6);
  keyLight.target.position.set(0, 1.5, 0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -.0005; keyLight.shadow.normalBias = .02;
  scene.add(keyLight, keyLight.target);
  // Clair de lune entrant par la fenêtre.
  const moon = new THREE.DirectionalLight(0x9db4dc, .5);
  moon.position.set(-8, 8, -12);
  scene.add(moon);
  // Lampadaire près du mur : flaque de lumière chaude sur le papier peint, contre-jour doux.
  const floorLamp = createFloorLamp();
  floorLamp.position.set(4.3, 0, -4.35); scene.add(floorLamp);
  const lamp = new THREE.PointLight(0xffb070, 9, 12, 2);
  lamp.position.set(4.3, 1.58, -4.3); scene.add(lamp);

  const room = buildRoom(scene, textures, { window: { x: -3.6, y: 3.3, w: 2.2, h: 2.6 }, quality: initialQuality, wallpaper: true });
  const painting = createPainting();
  painting.position.set(2.75, 3.05, -5); scene.add(painting);
  const rug = createRug(textures, 4.6, 3.2);
  scene.add(rug);

  const decorated = createDecoratedTree({
    textures, quality: treeDetail(settings, initialQuality), height: 3.6, modelName: settings?.treeModel,
    palette: settings?.ornamentPalette, lightColor: settings?.lightColor
  });
  decorated.root.position.y = .025;
  scene.add(decorated.root);
  // Pied du sapin : ombre de contact du cache-pot et pénombre large sous la ramure basse.
  const treeShade = new THREE.Group(); treeShade.name = 'tree-contact';
  const potShadow = contactShadow(.75, .75, { kind: 'round', opacity: .85 });
  const canopyShadow = contactShadow(1.9, 1.9, { kind: 'round', opacity: .45 });
  treeShade.add(potShadow, canopyShadow); treeShade.position.y = .034;
  scene.add(treeShade);
  // Lueur de la guirlande sur le mur : l'une des deux lampes de lueur du sapin passe derrière
  // la ramure, côté mur (les ampoules du dos du sapin éclairent le papier peint).
  const glows = [];
  decorated.lights.traverse(object => { if (object.isPointLight) glows.push(object); });
  const rearGlow = glows[1];
  if (rearGlow) { rearGlow.position.set(.2, 3.6 * .5, -3.6 * .3); rearGlow.distance = 9; }

  const gifts = createGifts(textures, [
    [-1.15, 1.05, .5, .34, .5, -.3, 0], [-.35, 1.35, .38, .46, .38, .2, 1],
    [.55, 1.15, .62, .3, .45, .4, 2], [1.3, .55, .34, .28, .34, -.5, 3], [-1.5, .2, .3, .22, .3, .9, 1]
  ]);
  // Paquets posés sur le tapis : ils enfoncent à peine la laine (sinon leur base et leur ombre de
  // contact disparaissent dans l'épaisseur du tapis).
  gifts.position.y = .02;
  scene.add(gifts);

  return {
    keyLight, gifts, decorated, view: room.view,
    applyDecor(s) {
      gifts.setModel(s.giftModel, decorParams(s, 'giftModel'));
      selectVariant(rug, decorBase('rugModel', s.rugModel));
      rug.setParams(decorParams(s, 'rugModel'));
    },
    dispose() { room.view?.dispose(); },
    get branchCount() { return decorated.branchCount; },
    get branchMatrixBytes() { return decorated.branchMatrixBytes; },
    animate(time, mode, strength) {
      decorated.animate(time, mode, strength);
      // Le mur est à près de 4 m : la lueur arrière doit porter plus loin que celle du devant.
      // (animate ne recalcule l'intensité que si la guirlande est visible : pas d'emballement.)
      if (rearGlow && decorated.root.visible && decorated.lights.visible) rearGlow.intensity *= 4;
    }
  };
}
