import { test, expect } from '@playwright/test';
import { showAllPages } from './all-pages.js';
import { writeFile } from 'node:fs/promises';

test('sapins : rendu des 42 modèles, gros plans, matériaux et libération GPU', async ({ page }, testInfo) => {
  test.setTimeout(720000); // 42 sapins rendus en logiciel (SwiftShader) : lent sur une machine partagée
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route('**/tree-fixture', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><html><body style="margin:0"><canvas id="tree"></canvas></body></html>'
  }));
  await page.goto('/tree-fixture');
  const result = await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const { RoomEnvironment } = await import('/node_modules/three/examples/jsm/environments/RoomEnvironment.js');
    const { TextureLibrary } = await import('/src/textures.js');
    const { createDecoratedTree } = await import('/src/christmas-tree.js');
    const { TREE_MODELS } = await import('/src/tree-models.js');
    const defaults = { ...(await import('/src/settings.js')).defaults, renderMode: 'realtime' };
    const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('#tree'), antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(256, 320); renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.3;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe9e7df);
    const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(), env = pmrem.fromScene(room);
    room.dispose(); scene.environment = env.texture;
    const key = new THREE.DirectionalLight(0xffecd4, 3.2); key.position.set(-3, 6, 5); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = key.shadow.camera.bottom = -3;
    key.shadow.camera.right = key.shadow.camera.top = 3; key.shadow.normalBias = .01;
    scene.add(key, new THREE.HemisphereLight(0xe9f3ff, 0x786850, 1.2));
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0xe7e4d9, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    const camera = new THREE.PerspectiveCamera(38, .8, .01, 100); camera.position.set(4.4, 2.5, 6.8); camera.lookAt(0, 1.85, 0);
    renderer.render(scene, camera);
    const baseline = renderer.info.memory.geometries;
    const textures = new TextureLibrary('medium'), tree = createDecoratedTree({ textures, quality: 'high' }); scene.add(tree.root);
    const atlas = document.createElement('canvas'); atlas.width = 2048; atlas.height = 1408;
    const ctx = atlas.getContext('2d'); ctx.fillStyle = '#e9e7df'; ctx.fillRect(0, 0, atlas.width, atlas.height);
    const counts = [], signatures = [], closeups = [];
    for (let i = 0; i < TREE_MODELS.length; i++) {
      const model = TREE_MODELS[i];
      tree.apply({ ...defaults, treeModel: model.id, treeQuality: 'high', treeSnow: model.frosted, treeOrnaments: i % 3 !== 0, lights: i % 3 !== 0 });
      tree.animate(0, 'steady'); renderer.render(scene, camera);
      const pixels = renderer.domElement.getContext('webgl2').getParameter(renderer.getContext().VERSION);
      if (!pixels) throw new Error('Contexte WebGL manquant');
      const x = (i % 8) * 256, y = Math.floor(i / 8) * 352;
      ctx.drawImage(renderer.domElement, x, y);
      ctx.font = '13px sans-serif'; ctx.fillStyle = '#282e23'; ctx.textAlign = 'center'; ctx.fillText(model.label, x + 128, y + 340, 248);
      signatures.push(renderer.domElement.toDataURL());
      counts.push(renderer.info.memory.geometries);
      tree.apply({ ...defaults, treeModel: model.id, treeQuality: 'low', treeSnow: model.frosted });
      renderer.render(scene, camera);
    }
    renderer.setSize(1000, 1100); camera.aspect = 1000 / 1100; camera.updateProjectionMatrix();
    for (const modelName of ['nordmann', 'bleu-glacier', 'pin-vaporeux', 'rameaux-retombants']) {
      tree.apply({ ...defaults, treeModel: modelName, treeQuality: 'high', treeSnow: false });
      tree.animate(0, 'steady');
      camera.position.set(3.8, 2.5, 5.8); camera.lookAt(0, 1.8, 0); renderer.render(scene, camera);
      closeups.push({ name: modelName, image: renderer.domElement.toDataURL() });
    }
    camera.position.set(1.25, 1.9, 2); camera.lookAt(0, 1.75, 0);
    tree.apply({ ...defaults, treeModel: 'nordmann', treeQuality: 'high', treeSnow: false });
    renderer.render(scene, camera); closeups.push({ name: 'details', image: renderer.domElement.toDataURL() });
    const geometries = new Set(), materials = new Set();
    tree.root.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) materials.add(object.material);
      if (object.isInstancedMesh) object.dispose();
    });
    tree.root.removeFromParent();
    geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
    textures.dispose(); renderer.render(scene, camera);
    const remaining = renderer.info.memory.geometries;
    ground.geometry.dispose(); ground.material.dispose(); key.shadow.dispose(); env.dispose(); pmrem.dispose(); renderer.dispose();
    return { atlas: atlas.toDataURL(), closeups, distinct: new Set(signatures).size, counts, capacity: geometries.size + baseline, remaining, baseline };
  });
  for (const { name, image } of [{ name: '42-modeles', image: result.atlas }, ...result.closeups]) {
    const path = testInfo.outputPath(`sapins-${name}.png`);
    await writeFile(path, Buffer.from(image.split(',')[1], 'base64'));
    await testInfo.attach(name, { path, contentType: 'image/png' });
  }
  expect(errors).toEqual([]);
  expect(result.distinct).toBe(42);
  // Les quatre pieds sont téléversés à leur première apparition, pas à la construction.
  // Deux géométries de plus que prévu depuis les pieds de sapin ; la libération complète est vérifiée juste après.
  expect(Math.max(...result.counts)).toBeLessThanOrEqual(result.capacity + 2);
  expect(result.remaining).toBe(result.baseline);
});

test('sapins : galerie complète, sélection hivernale et réglages conservés', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await showAllPages(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    if (!localStorage.getItem('winterlight.settings.v1')) localStorage.setItem('winterlight.settings.v1', JSON.stringify({
      renderMode: 'realtime', uiMode: 'advanced', language: 'fr', onboarded: true, scene: 'tree', treeQuality: 'low', textureQuality: 'low',
      scale: .5, ao: false, bloom: false, shadows: false, treeOrnaments: false, lights: false, treeSnow: false, landscapeTrees: false
    }));
  });
  await page.goto('/');
  await expect(page.locator('#treeModel option')).toHaveCount(43);
  await page.locator('[data-interior-scenes] .tree-gallery summary').click();
  await expect(page.locator('[data-model]')).toHaveCount(42);
  await page.locator('[data-model="coussins-de-neige"]').click();
  await expect(page.locator('#treeModel')).toHaveValue('coussins-de-neige');
  await expect(page.locator('[data-model="coussins-de-neige"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#treeOrnaments')).not.toBeChecked();
  await page.reload();
  await expect(page.locator('#treeModel')).toHaveValue('coussins-de-neige');
  await expect(page.locator('#treeSnow')).not.toBeChecked();
  await page.locator('#treeModel').selectOption('none');
  await expect(page.locator('#treeOrnaments')).toBeHidden();
  await expect(page.locator('#error')).toBeHidden();
  expect(errors).toEqual([]);
});
