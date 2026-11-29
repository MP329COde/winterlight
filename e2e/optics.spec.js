import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/optics-harness', route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }));
  await page.goto('/optics-harness');
  await page.evaluate(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const { AlphaDepthBokehPass, PostPipeline } = await import('/src/post-processing.js');
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(64, 64);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('blue');
    const camera = new THREE.PerspectiveCamera(90, 1, .1, 20);
    const map = new THREE.DataTexture(new Uint8Array([
      255, 255, 255, 255, 255, 255, 255, 0,
      255, 255, 255, 255, 255, 255, 255, 0
    ]), 2, 2);
    map.needsUpdate = true;
    const foliage = new THREE.MeshBasicMaterial({ map, alphaTest: .5, side: THREE.DoubleSide });
    const glass = new THREE.MeshBasicMaterial({ transparent: true, opacity: .4 });
    const plane = (material, z, size = 4) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
      mesh.position.z = z;
      scene.add(mesh);
      return mesh;
    };
    const back = plane(new THREE.MeshBasicMaterial(), -8, 16);
    const leaf = plane(foliage, -2);
    const pass = new AlphaDepthBokehPass(scene, camera, { focus: 2, aperture: .002, maxblur: .008 });
    pass.setSize(64, 64);
    const read = new THREE.WebGLRenderTarget(64, 64);
    const write = read.clone();
    const render = () => pass.render(renderer, write, read);
    const depth = (x, y = 32) => {
      const pixel = new Uint16Array(4);
      renderer.readRenderTargetPixels(pass._renderTargetDepth, x, y, 1, 1, pixel);
      const rgba = Array.from(pixel, THREE.DataUtils.fromHalfFloat);
      const d = rgba[0] * 255 / 256 + rgba[1] * 255 / 65536 +
        rgba[2] * 255 / 16777216 + rgba[3] / 16777216;
      return camera.near * camera.far / (camera.far - d * (camera.far - camera.near));
    };
    globalThis.optics = { THREE, PostPipeline, renderer, scene, camera, foliage, glass, map,
      leaf, back, plane, pass, read, write, render, depth };
  });
});

test('DOF focuses cutout branches, not their holes or non-occluding effects', async ({ page }) => {
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const result = await page.evaluate(() => {
    const o = globalThis.optics;
    const { THREE, scene, pass, renderer, foliage, glass } = o;
    o.plane(glass, -1);
    const fire = o.plane(new THREE.MeshBasicMaterial(), -.8);
    fire.userData.noAO = true;
    const effectGroup = new THREE.Group();
    effectGroup.userData.noAO = true;
    effectGroup.add(o.plane(new THREE.MeshBasicMaterial(), -.6));
    scene.add(effectGroup);
    const hidden = o.plane(new THREE.MeshBasicMaterial(), -.7);
    hidden.visible = false;
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-1, 0, -.5), new THREE.Vector3(1, 0, -.5)
    ]);
    const effects = [
      new THREE.Points(geometry, new THREE.PointsMaterial({ size: 3 })),
      new THREE.Line(geometry, new THREE.LineBasicMaterial()),
      new THREE.Sprite(new THREE.SpriteMaterial())
    ];
    effects[2].position.z = -.5;
    effects[2].scale.set(2, 2, 1);
    scene.add(...effects);
    o.render();
    const cutout = [o.depth(16), o.depth(48)];
    const restored = o.leaf.material === foliage && effects.every(effect => effect.visible) &&
      fire.visible && effectGroup.visible && !hidden.visible && scene.background.isColor;

    // A material array must not hide opaque groups just because another group is glass.
    o.leaf.visible = false;
    const grouped = new THREE.PlaneGeometry(4, 4);
    grouped.clearGroups();
    grouped.addGroup(0, 6, 0);
    const materials = [foliage, glass];
    const instances = new THREE.InstancedMesh(grouped, materials, 1);
    instances.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, -2));
    scene.add(instances);
    o.render();
    const instanced = [o.depth(16), o.depth(48)];
    grouped.groups[0].materialIndex = 1;
    o.render();
    const glassGroup = [o.depth(16), o.depth(48)];
    const arrayRestored = instances.material === materials;
    scene.remove(o.back, instances);
    o.render();
    const emptyDepth = o.depth(48);
    const livePrograms = renderer.info.programs.length;
    pass.dispose();
    return { cutout, instanced, glassGroup, emptyDepth, restored, arrayRestored, livePrograms };
  });
  for (const depths of [result.cutout, result.instanced]) {
    expect(depths[0]).toBeCloseTo(2, 1);
    expect(depths[1]).toBeCloseTo(8, 1);
  }
  for (const depth of result.glassGroup) expect(depth).toBeCloseTo(8, 1);
  expect(result.emptyDepth).toBeCloseTo(20, 1);
  expect(result.restored).toBe(true);
  expect(result.arrayRestored).toBe(true);
  expect(result.livePrograms).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('depth failures restore state, and scene/pass rebuilds release owned resources', async ({ page }) => {
  const result = await page.evaluate(() => {
    const o = globalThis.optics;
    const { THREE, scene, camera, renderer, pass } = o;
    const override = new THREE.MeshBasicMaterial();
    scene.overrideMaterial = override;
    renderer.setClearColor('red', .25);
    renderer.autoClear = true;
    renderer.setRenderTarget(o.read);
    const hidden = o.plane(o.glass, -1);
    hidden.visible = false;
    const originalRender = renderer.render;
    renderer.render = () => { throw new Error('injected depth failure'); };
    let failed = false;
    try { o.render(); } catch (error) { failed = error.message === 'injected depth failure'; }
    const depthRestored = failed && o.leaf.material === o.foliage && !hidden.visible &&
      scene.overrideMaterial === override && scene.background.isColor &&
      renderer.getClearColor(new THREE.Color()).equals(new THREE.Color('red')) &&
      renderer.getClearAlpha() === .25 && renderer.autoClear && renderer.getRenderTarget() === o.read;
    renderer.render = originalRender;
    const originalComposite = pass._fsQuad.render;
    pass._fsQuad.render = () => { throw new Error('injected composite failure'); };
    let compositeFailed = false;
    try { o.render(); } catch (error) { compositeFailed = error.message === 'injected composite failure'; }
    const compositeRestored = compositeFailed && o.leaf.material === o.foliage &&
      scene.overrideMaterial === override && renderer.autoClear && renderer.getRenderTarget() === o.read &&
      renderer.getClearColor(new THREE.Color()).equals(new THREE.Color('red')) &&
      renderer.getClearAlpha() === .25;
    pass._fsQuad.render = originalComposite;
    let released = 0;
    const cached = [...pass.depthMaterials.values()];
    cached.forEach(material => material.addEventListener('dispose', () => released++));
    scene.remove(o.leaf);
    o.render();
    const pruned = released === 1;
    pass.dispose();
    const cacheReleased = released === cached.length && pass.depthMaterials.size === 0;

    scene.overrideMaterial = null;
    scene.add(o.leaf);
    const pipeline = new o.PostPipeline(renderer);
    const settings = { ao: true, dof: true, bloom: true, bloomStrength: .2, antialias: 'fxaa' };
    pipeline.setSize(64, 64, 1);
    pipeline.build(scene, camera, settings);
    renderer.render = () => { throw new Error('injected AO failure'); };
    let aoFailed = false;
    try { pipeline.ao.render(renderer, o.write, o.read); } catch { aoFailed = true; }
    const aoRestored = aoFailed && o.leaf.visible && !hidden.visible &&
      scene.overrideMaterial === null && pipeline.ao._visibilityCache.length === 0 &&
      renderer.autoClear && renderer.getRenderTarget() === o.read &&
      renderer.getClearColor(new THREE.Color()).equals(new THREE.Color('red')) &&
      renderer.getClearAlpha() === .25;
    renderer.render = originalRender;
    pipeline.render(0);
    const beforeSwitch = [...pipeline.bokeh.depthMaterials.values()];
    let switched = 0;
    beforeSwitch.forEach(material => material.addEventListener('dispose', () => switched++));
    pipeline.setScene(new THREE.Scene(), camera);
    const sceneReleased = switched === beforeSwitch.length && beforeSwitch.length > 0;
    let ownedReleased = 0;
    const owned = [pipeline.composer.renderTarget1, pipeline.composer.renderTarget2,
      pipeline.bokeh._renderTargetDepth, pipeline.ao.gtaoMaterial, pipeline.ao.blendMaterial];
    owned.forEach(resource => resource.addEventListener('dispose', () => ownedReleased++));
    pipeline.build(scene, camera, { ...settings, antialias: 'smaa' });
    pipeline.render(1);
    const rebuilt = ownedReleased === owned.length;
    pipeline.dispose();
    const texturesAfterDispose = renderer.info.memory.textures;
    o.read.dispose();
    o.write.dispose();
    o.map.dispose();
    renderer.dispose();
    return { depthRestored, compositeRestored, aoRestored, pruned, cacheReleased, sceneReleased, rebuilt, texturesAfterDispose };
  });
  for (const key of ['depthRestored', 'compositeRestored', 'aoRestored', 'pruned', 'cacheReleased', 'sceneReleased', 'rebuilt']) {
    expect(result[key], key).toBe(true);
  }
  // Only the fixture's two color targets and shared alpha map remain.
  expect(result.texturesAfterDispose).toBeLessThanOrEqual(3);
});

test('Reflector retains surface depth without auxiliary reflection renders or callback corruption', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const o = globalThis.optics;
    const { Reflector } = await import('/node_modules/three/examples/jsm/objects/Reflector.js');
    const { THREE, scene, camera, renderer } = o;
    const lake = new Reflector(new THREE.PlaneGeometry(8, 8), {
      textureWidth: 16, textureHeight: 16, multisample: 0
    });
    lake.name = 'reflecting-lake';
    lake.position.z = -4;
    scene.add(lake);
    const originalCallback = lake.onBeforeRender;
    let updates = 0, reflectionRenders = 0;
    const callback = lake.onBeforeRender = function (...args) {
      updates++;
      return originalCallback.apply(this, args);
    };
    const originalRender = renderer.render;
    renderer.render = function (renderScene, renderCamera) {
      if (renderScene === scene && renderCamera !== camera) reflectionRenders++;
      return originalRender.call(this, renderScene, renderCamera);
    };
    renderer.setRenderTarget(o.read);
    renderer.render(scene, camera);
    const colorUpdated = updates === 1 && reflectionRenders === 1;
    const reflectionPixels = () => {
      const pixels = new Uint16Array(16 * 16 * 4);
      renderer.readRenderTargetPixels(lake.getRenderTarget(), 0, 0, 16, 16, pixels);
      return Array.from(pixels);
    };
    const before = reflectionPixels();
    o.render();
    const depths = [o.depth(16), o.depth(48)];
    const depthSafe = updates === 1 && reflectionRenders === 1 &&
      lake.onBeforeRender === callback && lake.visible && renderer.getRenderTarget() === o.read;

    const pipeline = new o.PostPipeline(renderer);
    pipeline.setSize(64, 64, 1);
    pipeline.build(scene, camera, { ao: true, dof: true, bloom: false, antialias: 'fxaa' });
    pipeline.ao.render(renderer, o.write, o.read);
    const aoSafe = updates === 1 && reflectionRenders === 1 && lake.onBeforeRender === callback;
    const after = reflectionPixels();
    const unchanged = before.every((value, index) => value === after[index]);
    const originalMaterial = lake.material;
    o.leaf.onBeforeRender = () => { throw new Error('injected draw failure'); };
    let failed = false;
    try { o.render(); } catch { failed = true; }
    const failureSafe = failed && lake.onBeforeRender === callback && lake.material === originalMaterial &&
      lake.visible && renderer.getRenderTarget() === o.read;
    o.leaf.onBeforeRender = () => {};
    o.back.onBeforeRender = () => { throw new Error('injected normal draw failure'); };
    let aoFailed = false;
    try { pipeline.ao.render(renderer, o.write, o.read); } catch { aoFailed = true; }
    const aoFailureSafe = aoFailed && lake.onBeforeRender === callback && lake.visible &&
      scene.overrideMaterial === null && renderer.getRenderTarget() === o.read;
    o.back.onBeforeRender = () => {};
    renderer.render(scene, camera);
    const colorResumed = updates === 2 && reflectionRenders === 2;
    const rendererRestored = !renderer.xr.enabled && renderer.shadowMap.autoUpdate;
    renderer.render = originalRender;
    pipeline.dispose();
    o.pass.dispose();
    lake.dispose();
    return { colorUpdated, depths, depthSafe, aoSafe, unchanged, failureSafe, aoFailureSafe, colorResumed, rendererRestored };
  });
  expect(result.depths[0]).toBeCloseTo(2, 1);
  expect(result.depths[1]).toBeCloseTo(4, 1);
  for (const key of ['colorUpdated', 'depthSafe', 'aoSafe', 'unchanged', 'failureSafe', 'aoFailureSafe', 'colorResumed', 'rendererRestored']) {
    expect(result[key], key).toBe(true);
  }
});
