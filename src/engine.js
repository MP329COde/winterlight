import * as THREE from 'three';
import { adaptPerformance } from './performance.js';
import { advanceSnow, createSnowBuffers } from './snow.js';
import { FireSimulation } from './fire-simulation.js';
import { createRoomDetails } from './room-details.js';
import { EmberSystem } from './embers.js';
import { createForestScene } from './forest-scene.js';
import { createBurningLogs } from './burning-logs.js';
import { createChristmasTreeScene } from './christmas-tree-scene.js';
import { createWinterNightScene } from './winter-night-scene.js';
import { createCabinEnvironment } from './cabin-scene.js';

const photoUrls = Object.entries(import.meta.glob('../fond_image/*.jpeg', { eager: true, query: '?url', import: 'default' }))
  .sort(([a], [b]) => a.localeCompare(b)).map(([, url]) => url);

const fireVertex = `
  varying vec3 localPosition;
  void main() {
    localPosition = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const snowVertex = `
  attribute float flakeSize;
  uniform float viewportHeight;
  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = clamp(flakeSize * viewportHeight * .5 / max(.1, -viewPosition.z), 1.0, 24.0);
  }
`;
const snowFragment = `
  void main() {
    float alpha = 1.0 - smoothstep(.18, .5, length(gl_PointCoord - .5));
    if (alpha < .01) discard;
    gl_FragColor = vec4(vec3(.94, .97, 1.0), alpha * .85);
  }
`;
const fireFragment = `
  varying vec3 localPosition;
  uniform float time;
  uniform vec3 localCamera;
  uniform int steps;
  uniform float smokeEnabled;
  uniform float strength;
  uniform float wind;
  uniform sampler2D fluid;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(
      mix(mix(hash(i),hash(i+vec3(1.,0.,0.)),f.x),mix(hash(i+vec3(0.,1.,0.)),hash(i+vec3(1.,1.,0.)),f.x),f.y),
      mix(mix(hash(i+vec3(0.,0.,1.)),hash(i+vec3(1.,0.,1.)),f.x),mix(hash(i+vec3(0.,1.,1.)),hash(i+vec3(1.,1.,1.)),f.x),f.y),f.z);
  }
  void main() {
    vec3 direction = normalize(localPosition - localCamera);
    vec3 inv = 1.0 / direction;
    vec3 a = (-0.5 - localCamera) * inv, b = (0.5 - localCamera) * inv;
    vec3 nearSide = min(a,b), farSide = max(a,b);
    float enter = max(max(nearSide.x,nearSide.y),nearSide.z);
    float exit = min(min(farSide.x,farSide.y),farSide.z);
    float start = max(0.0,enter);
    if (exit <= start) discard;
    float stepSize = (exit-start)/float(steps);
    vec3 color = vec3(0.0);
    float alpha = 0.0;
    vec3 tips = vec3(
      .52 + .35*noise(vec3(time*.18,1.0,2.0)),
      .63 + .28*noise(vec3(time*.15,3.0,4.0)),
      .48 + .37*noise(vec3(time*.20,5.0,6.0))
    );
    for (int i=0; i<48; i++) {
      if (i >= steps) break;
      vec3 p = localCamera + direction*(start+(float(i)+0.5)*stepSize);
      float height = p.y + .5;
      vec4 field = texture2D(fluid,vec2(clamp(p.x+.5,0.0,1.0),height));
      vec3 flow = vec3(p.x*3.5, height*3.2-time*1.35, p.z*4.0);
      float turbulence = noise(flow) + .5*noise(flow*2.1+vec3(3.1,-time*.35,1.7));
      vec2 bend = vec2(noise(vec3(height*2.5,time*.28,1.0))-.5,noise(vec3(2.0,height*2.0,time*.25))-.5)*height*.22;
      bend.x -= wind * height * .16;
      float radius = length((p.xz+bend)*vec2(1.0,1.4));
      vec3 centers = vec3(-.24,0.0,.24) - bend.x +
        .09*height*sin(vec3(1.0,3.1,5.2)+height*8.0-time*1.2) + (turbulence-.7)*height*.08;
      vec3 distances = sqrt((vec3(p.x)-centers)*(vec3(p.x)-centers) + pow((p.z+bend.y)*1.4,2.0));
      float width = .15*(1.0-.65*height) + (turbulence-.7)*.15 + (field.b-.35)*.07;
      vec3 tongues = smoothstep(vec3(-.025),vec3(.04),vec3(width)-distances);
      tongues *= 1.0-smoothstep(tips-vec3(.22),tips,vec3(height));
      float density = strength * max(max(tongues.x,tongues.y),tongues.z);
      density *= smoothstep(.01,.12,height);
      float heat = clamp(density * (1.25-height),0.0,1.0);
      vec3 flame = mix(vec3(.62,.035,.003),vec3(1.0,.28,.015),heat);
      flame = mix(flame,vec3(1.0,.8,.28),heat*heat);
      float smoke = smokeEnabled * (1.0-smoothstep(.05,.35,abs(radius-.08))) *
        smoothstep(.47,.7,height) * (1.0-smoothstep(.82,1.0,height)) *
        smoothstep(.55,1.1,turbulence) * (.04 + field.a*.08);
      float opacity = 1.0-exp(-(density*5.0+smoke)*stepSize);
      vec3 sampleColor = mix(flame,vec3(.32,.29,.26),smoke/(density*5.0+smoke+.001));
      color += (1.0-alpha)*sampleColor*opacity;
      alpha += (1.0-alpha)*opacity;
    }
    if (alpha < .001) discard;
    gl_FragColor = vec4(color/alpha, alpha);
  }
`;

export class Engine {
  constructor(canvas, settings, onError, onStats = () => {}) {
    this.canvas = canvas;
    this.settings = settings;
    this.onError = onError;
    this.onStats = onStats;
    this.running = true;
    this.visible = !document.hidden;
    this.last = 0;
    this.lastRendered = 0;
    this.time = 0;
    this.combustion = 1;
    this.combustionTarget = 1;
    this.combustionTimer = 0;
    this.frame = 0;
    this.timer = 0;
    this.sampleStart = 0;
    this.sampleFrames = 0;
    this.measuredFps = null;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x101d20);
    this.scene = new THREE.Scene();
    this.sceneId = settings.scene;
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    this.camera.position.set(6.6, 4.1, 9.5);
    this.camera.lookAt(0, 2.1, 0);
    try {
      this.buildSelectedScene(settings);
      this.apply(settings);
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
      this.onVisibility = () => {
        this.visible = !document.hidden; this.last = 0; this.lastRendered = 0; this.sampleStart = 0; this.sampleFrames = 0;
        if (!this.visible) this.cancelScheduled();
        else if (this.running) this.schedule();
        else this.render();
      };
      document.addEventListener('visibilitychange', this.onVisibility);
      this.onContextLost = e => {
        e.preventDefault(); this.running = false; this.cancelScheduled();
        onError('Le contexte graphique a été perdu. Rechargez la page pour réessayer.');
      };
      canvas.addEventListener('webglcontextlost', this.onContextLost);
      this.resize();
      this.schedule();
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  buildScene(cabin = false) {
    const scene = this.scene;
    scene.add(new THREE.HemisphereLight(0xb3c8d8, 0x33231b, 1.1));
    const moon = new THREE.DirectionalLight(0xb5c9e8, 1.1);
    this.moon = moon;
    moon.position.set(-5, 8, 5); moon.castShadow = true;
    moon.shadow.mapSize.set(512, 512);
    moon.shadow.camera.left = -8; moon.shadow.camera.right = 8;
    moon.shadow.camera.top = 8; moon.shadow.camera.bottom = -8;
    scene.add(moon);
    const mat = (color, roughness = 0.85) => new THREE.MeshStandardMaterial({ color, roughness });
    const wood = mat(0x553826), stone = mat(0x68635c), dark = mat(0x181510), pine = mat(0x183e2d);
    const box = (w,h,d,x,y,z,material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material);
      m.position.set(x,y,z); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m;
    };
    box(15,.3,12,0,-.15,0,wood);
    if (!cabin) box(15,7,.3,0,3.5,-4,mat(0x493428));
    this.roomDetails = createRoomDetails();
    scene.add(this.roomDetails.root);
    if (cabin) {
      this.roomDetails.seams.visible = false;
      this.cabin = createCabinEnvironment(scene, this.roomDetails.planks);
    }
    box(3.9,3.4,1.15,0,1.7,-3.1,stone);
    box(2.6,1.95,.08,0,1.25,-2.48,dark);
    box(4.3,.25,1.45,0,3.35,-3.0,wood);
    box(4.1,.22,1.5,0,.11,-2.7,stone);
    const stoneGeometry = new THREE.BoxGeometry(1,1,1);
    const stones = new THREE.InstancedMesh(stoneGeometry, stone, 48);
    const transform = new THREE.Object3D();
    const stoneColor = new THREE.Color();
    let stoneCount = 0;
    for (let row=0; row<7; row++) {
      for (let column=0; column<7; column++) {
        const x = -1.67 + column*.56 + (row%2)*.08;
        const y = .37 + row*.43;
        if (y < 2.3 && Math.abs(x) < 1.4) continue;
        transform.position.set(x,y,-2.48);
        transform.scale.set(.51,.37,.11);
        transform.rotation.set(0,0,(column%3-1)*.008);
        transform.updateMatrix();
        stones.setMatrixAt(stoneCount,transform.matrix);
        stoneColor.setHSL(.08,.07,.8+((row*7+column)%4)*.045);
        stones.setColorAt(stoneCount,stoneColor);
        stoneCount++;
      }
    }
    stones.count = stoneCount; stones.castShadow = true; stones.receiveShadow = true; scene.add(stones);
    this.emberMaterial = new THREE.MeshStandardMaterial({ color:0x4d1f0e, emissive:0xd83b08, emissiveIntensity:.75, roughness:1 });
    const embers = new THREE.Mesh(new THREE.CylinderGeometry(.1,.12,1.45,9), this.emberMaterial);
    embers.rotation.z = Math.PI/2; embers.position.set(0,.35,-2.12); scene.add(embers);
    this.burningLogs = createBurningLogs();
    scene.add(this.burningLogs.root);
    this.fireMaterial = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, localCamera: { value: new THREE.Vector3() }, steps: { value: 24 }, smokeEnabled: { value: 1 }, strength: { value: 1 }, wind: { value: 0 }, fluid: { value: null } },
      vertexShader: fireVertex, fragmentShader: fireFragment,
      transparent: true, depthWrite: false
    });
    this.fire = new THREE.Mesh(new THREE.BoxGeometry(1,1,1), this.fireMaterial);
    this.fire.scale.set(1.45,1.8,.7);
    this.fire.position.set(0,1.25,-2.05);
    scene.add(this.fire);
    this.fireLight = new THREE.PointLight(0xff721d, 15, 8, 2);
    this.fireLight.position.set(0,1.05,-1.9); scene.add(this.fireLight);
    // Fenêtre et neige sont volontairement séparées de la pièce.
    if (!cabin) {
    box(3.25,2.85,.08,-4,3.6,-3.78,mat(0x7295a2));
    const outsidePine = mat(0x486b6d);
    for (let i=0;i<7;i++) {
      const outsideTree = new THREE.Mesh(new THREE.ConeGeometry(.3+(i%3)*.07,1.1+(i%3)*.3,7),outsidePine);
      outsideTree.scale.z = .1;
      outsideTree.position.set(-5.3+i*.43,2.8+(i%3)*.1,-3.73);
      scene.add(outsideTree);
    }
    box(.12,2.9,.13,-4,3.6,-3.65,wood);
    box(3.3,.12,.13,-4,3.6,-3.65,wood);
    }
    const tree = new THREE.Group();
    for (let i=0;i<5;i++) {
      const layer = new THREE.Mesh(new THREE.ConeGeometry(1.15-i*.16,1.2,12), pine);
      layer.position.y = .8+i*.48; layer.castShadow = true; tree.add(layer);
    }
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.13,.16,.65,8), wood); trunk.position.y=.35; tree.add(trunk);
    const branches = new THREE.InstancedMesh(new THREE.ConeGeometry(.25,.68,7),pine,60);
    for (let i=0;i<60;i++) {
      const layer = i%6, a = i*2.399, y = .7+layer*.34, r = .69-layer*.075;
      transform.position.set(Math.cos(a)*r,y,Math.sin(a)*r);
      transform.rotation.set(Math.sin(a)*.35,0,-Math.cos(a)*.35);
      transform.scale.setScalar(1-layer*.08);
      transform.updateMatrix(); branches.setMatrixAt(i,transform.matrix);
    }
    branches.castShadow = true; tree.add(branches);
    const ornamentMat = new THREE.MeshStandardMaterial({color:0xb54b3c, metalness:.6, roughness:.25});
    const ornaments = new THREE.InstancedMesh(new THREE.SphereGeometry(.08,10,8), ornamentMat, 18);
    for (let i=0;i<18;i++) {
      const y = .8+(i%6)*.34, a = i*2.4, r = .9-(y-.8)*.25;
      transform.position.set(Math.cos(a)*r,y,Math.sin(a)*r);
      transform.rotation.set(0,0,0); transform.scale.setScalar(1);
      transform.updateMatrix(); ornaments.setMatrixAt(i,transform.matrix);
    }
    tree.add(ornaments);
    this.bulbMaterial = new THREE.MeshStandardMaterial({color:0xffe6a8,emissive:0xffaa40,emissiveIntensity:2,roughness:.45});
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.035,6,5),this.bulbMaterial,72);
    for (let i=0;i<72;i++) {
      const y = .62+i*.027, a = i*.64, r = .91-(y-.62)*.24;
      transform.position.set(Math.cos(a)*r,y,Math.sin(a)*r);
      transform.rotation.set(0,0,0); transform.scale.setScalar(1);
      transform.updateMatrix(); this.bulbs.setMatrixAt(i,transform.matrix);
    }
    tree.add(this.bulbs);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(.18,0),new THREE.MeshStandardMaterial({color:0xe8c272,metalness:.65,roughness:.3,emissive:0x92601a,emissiveIntensity:.5}));
    star.position.y = 3.2; tree.add(star);
    tree.position.set(3.4,0,-2.4); scene.add(tree);
    this.treeLight = new THREE.PointLight(0xffbd66, 4, 4); this.treeLight.position.set(3.4,2,-1.8); scene.add(this.treeLight);
    box(.65,.55,.65,2.3,.28,-1.6,mat(0x873936));
    box(.5,.4,.5,4.2,.2,-1.3,mat(0xd0b27a));
    const ribbon = mat(0xd9b66e,.5);
    box(.08,.57,.67,2.3,.28,-1.6,ribbon);
    box(.67,.57,.08,2.3,.28,-1.6,ribbon);
    this.createSnow();
  }

  buildForest() {
    this.forest = createForestScene(this.scene);
    this.moon = this.forest.moonlight;
    this.createSnow();
  }

  buildSelectedScene(settings) {
    if (this.sceneId === 'forest') this.buildForest();
    else if (this.sceneId === 'photo') this.createSnow();
    else if (this.sceneId === 'night') {
      this.forest = createWinterNightScene(this.scene);
      this.moon = this.forest.moonlight;
      this.createSnow();
    }
    else if (this.sceneId === 'tree') {
      this.treeScene = createChristmasTreeScene(this.scene, settings.treeQuality);
      this.moon = this.treeScene.keyLight;
      this.createSnow();
    } else this.buildScene(this.sceneId === 'cabin');
  }

  createSnow() {
    this.snowGeometry = new THREE.BufferGeometry();
    this.snowPositions = new Float32Array();
    this.snowSpeeds = new Float32Array();
    this.snowSizes = new Float32Array();
    this.snowPhases = new Float32Array();
    this.snowGeometry.setAttribute('position', new THREE.BufferAttribute(this.snowPositions,3));
    this.snowGeometry.setAttribute('flakeSize', new THREE.BufferAttribute(this.snowSizes,1));
    this.snow = new THREE.Points(this.snowGeometry, new THREE.ShaderMaterial({
      uniforms: { viewportHeight: { value: 1 } }, vertexShader: snowVertex, fragmentShader: snowFragment,
      transparent:true, depthWrite:false
    }));
    this.snow.frustumCulled = false;
    this.scene.add(this.snow);
  }

  apply(settings) {
    const resetAdaptive = !this.settings || ['scene', 'scale', 'particles', 'fps', 'automatic'].some(key => settings[key] !== this.settings[key]);
    if (settings.scene !== this.sceneId) {
      this.disposeScene();
      this.scene = new THREE.Scene();
      this.sceneId = settings.scene;
      this.buildSelectedScene(settings);
    }
    if (this.settings?.shadows && !settings.shadows && this.moon?.shadow.map) {
      this.moon.shadow.map.dispose();
      this.moon.shadow.map = null;
    }
    this.settings = settings;
    if (resetAdaptive || !this.adaptive) {
      this.adaptive = { scale: settings.scale, particles: settings.particles, slowSamples: 0, fastSamples: 0 };
      this.sampleStart = 0; this.sampleFrames = 0;
      this.measuredFps = null;
    }
    this.renderer.shadowMap.enabled = settings.shadows;
    if (this.sceneId === 'fireplace' || this.sceneId === 'cabin') {
      this.applyFireplace(settings);
      const cabin = this.sceneId === 'cabin';
      if (cabin) this.cabin.interiorLight.intensity = 7 * settings.cabinLight;
      const angle = (cabin ? 0 : Math.atan2(6.6, 9.5)) + THREE.MathUtils.degToRad(settings.cameraAngle);
      const radius = cabin ? 10.5 : 9.5;
      this.camera.position.set(Math.sin(angle) * radius, 3.8, -2.1 + Math.cos(angle) * radius);
      this.camera.lookAt(0, 1.9, -2.1);
    } else if (this.sceneId === 'forest' || this.sceneId === 'night') {
      this.forest.aurora.visible = settings.aurora;
      this.forest.stars.visible = settings.stars;
      if (this.forest.clouds) this.forest.clouds.visible = settings.clouds;
      this.forest.fog.density = settings.fogDensity;
      this.scene.fog = settings.fog ? this.forest.fog : null;
      this.forest.animateTrees(this.time, settings.treeMotion ? settings.wind : 0);
      const angle = THREE.MathUtils.degToRad(settings.cameraAngle);
      this.camera.position.set(Math.sin(angle)*8,3.8,Math.cos(angle)*8);
      this.camera.lookAt(0,2.7,-8);
    } else if (this.sceneId === 'photo') {
      this.loadPhoto(settings.photoIndex);
    } else {
      this.treeScene.setQuality(settings.treeQuality);
      this.treeScene.lights.visible = settings.lights;
      this.treeScene.ornaments.visible = settings.treeOrnaments;
      this.treeScene.snowBranches.visible = settings.treeSnow;
      this.treeScene.gifts.visible = settings.treeGifts;
      const angle = THREE.MathUtils.degToRad(settings.cameraAngle);
      this.camera.position.set(Math.sin(angle)*8, 3.2, Math.cos(angle)*8);
      this.camera.lookAt(0, 2, 0);
    }
    this.snow.visible = this.fallingSnowEnabled();
    this.resizeSnow(this.fallingSnowEnabled() ? this.adaptive.particles : 0);
    this.resize();
    this.reportStats();
    if (this.sceneId === 'photo') this.cancelScheduled();
    else this.schedule();
  }
  applyFireplace(settings) {
    this.fire.visible = settings.fire;
    if (settings.fire) {
      if (!this.fireSimulation) this.fireSimulation = new FireSimulation(this.renderer, settings.fireQuality);
      else this.fireSimulation.setQuality(settings.fireQuality);
      this.fireMaterial.uniforms.fluid.value = this.fireSimulation.texture;
    } else if (this.fireSimulation) {
      this.fireSimulation.dispose();
      this.fireSimulation = null;
      this.fireMaterial.uniforms.fluid.value = null;
    }
    if (settings.fire && settings.embers) {
      if (!this.embers || this.embers.quality !== settings.fireQuality) {
        this.embers?.dispose();
        this.embers = new EmberSystem(settings.fireQuality);
        this.scene.add(this.embers.points);
      }
    } else if (this.embers) {
      this.embers.dispose();
      this.embers = null;
    }
    this.fireMaterial.uniforms.steps.value = { low: 12, medium: 24, high: 48 }[settings.fireQuality];
    this.fireMaterial.uniforms.smokeEnabled.value = settings.smoke ? 1 : 0;
    this.fireMaterial.uniforms.strength.value = settings.fireStrength * this.combustion;
    this.fireMaterial.uniforms.wind.value = settings.wind;
    this.fireLight.visible = settings.fire;
    this.roomDetails.candles.visible = settings.candles;
    this.roomDetails.garland.visible = settings.lights;
    this.bulbs.visible = settings.lights;
    this.treeLight.visible = settings.lights;
    this.fireLight.intensity = this.fireIntensity() * settings.fireStrength;
    this.emberMaterial.emissiveIntensity = settings.fire ? settings.fireStrength*.75 : 0;
    this.burningLogs.glow.emissiveIntensity = settings.fire ? settings.fireStrength*this.combustion*1.5 : 0;
  }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * this.adaptive.scale;
    if (w !== this.renderWidth || h !== this.renderHeight || ratio !== this.renderRatio) {
      this.renderWidth = w; this.renderHeight = h; this.renderRatio = ratio;
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w,h,false);
      this.camera.aspect = w/h; this.camera.updateProjectionMatrix();
    }
    this.snow.material.uniforms.viewportHeight.value = this.canvas.height;
    if ((!this.running || this.sceneId === 'photo') && this.visible) this.render();
  }
  render() {
    if (this.fire) {
      this.fire.updateWorldMatrix(true, false);
      this.fireMaterial.uniforms.localCamera.value.copy(this.camera.position);
      this.fire.worldToLocal(this.fireMaterial.uniforms.localCamera.value);
    }
    this.renderer.render(this.scene,this.camera);
  }
  resizeSnow(count) {
    if (count === this.snowSpeeds.length) return;
    const buffers = createSnowBuffers(count, this.snowPositions, this.snowSpeeds, this.sceneId, this.snowSizes, this.snowPhases);
    this.snowPositions = buffers.positions;
    this.snowSpeeds = buffers.speeds;
    this.snowSizes = buffers.sizes;
    this.snowPhases = buffers.phases;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    geometry.setAttribute('flakeSize', new THREE.BufferAttribute(this.snowSizes, 1));
    const oldGeometry = this.snowGeometry;
    this.snowGeometry = geometry;
    this.snow.geometry = geometry;
    oldGeometry.dispose();
  }
  fireIntensity() { return 13 * this.combustion; }
  fallingSnowEnabled() { return this.sceneId !== 'tree' && this.sceneId !== 'photo' && this.settings.snow; }
  loadPhoto(index) {
    if (this.photoIndex === index) return;
    this.photoIndex = index;
    const token = this.photoToken = Symbol();
    new THREE.TextureLoader().load(photoUrls[index], texture => {
      if (this.photoToken !== token) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      this.photoTexture?.dispose();
      this.photoTexture = texture;
      this.scene.background = texture;
      if (this.visible) this.render();
    }, undefined, () => {
      if (this.photoToken === token) {
        this.photoIndex = null;
        this.onError('Impossible de charger cette image de fond.');
      }
    });
  }
  reportStats() {
    const snowBytes = this.snowPositions.byteLength + this.snowSpeeds.byteLength +
      this.snowSizes.byteLength + this.snowPhases.byteLength;
    const firePixelBytes = this.fireSimulation?.targets.reduce((sum, target) => sum + target.width*target.height*4, 0) || 0;
    this.onStats({
      fps: this.measuredFps, scale: this.adaptive.scale,
      particles: this.fallingSnowEnabled() ? this.adaptive.particles : 0, snowBytes, firePixelBytes,
      treeBytes: this.treeScene?.branchMatrixBytes || 0
    });
  }
  schedule() {
    if (!this.running || !this.visible || this.sceneId === 'photo' || this.frame || this.timer) return;
    const delay = this.last ? Math.max(0, 1000 / this.settings.fps - (performance.now() - this.last) - 4) : 0;
    if (delay > 0) this.timer = setTimeout(() => { this.timer = 0; this.schedule(); }, delay);
    else this.frame = requestAnimationFrame(t => this.tick(t));
  }
  cancelScheduled() {
    if (this.frame) cancelAnimationFrame(this.frame);
    if (this.timer) clearTimeout(this.timer);
    this.frame = 0; this.timer = 0;
  }
  tick(now) {
    this.frame = 0;
    if (!this.running || !this.visible) return;
    if (!this.last) this.last = now;
    const elapsed = now-this.last;
    const interval = 1000/this.settings.fps;
    if (elapsed >= interval) {
      const dt = Math.min((this.lastRendered ? now-this.lastRendered : elapsed)/1000,.1);
      this.lastRendered = now; this.last = now - (elapsed % interval); this.time += dt;
      if (this.sceneId === 'fireplace' || this.sceneId === 'cabin') {
        this.animateFireplace(dt);
      } else if (this.sceneId === 'forest' || this.sceneId === 'night') {
        this.forest.auroraMaterial.uniforms.time.value = this.time;
        this.forest.starMaterial.uniforms.time.value = this.time;
        if (this.forest.clouds?.visible) this.forest.cloudMaterial.uniforms.time.value = this.time;
        this.forest.animateTrees(this.time, this.settings.treeMotion ? this.settings.wind : 0);
      } else if (this.sceneId === 'tree' && this.settings.lights) {
        this.treeScene.animate(this.time);
      }
      if (this.fallingSnowEnabled()) {
        advanceSnow({ positions: this.snowPositions, speeds: this.snowSpeeds, phases: this.snowPhases },
          this.sceneId, dt, this.time, this.settings.snowSpeed, this.settings.wind, this.forest?.snowObstacles);
        this.snowGeometry.attributes.position.needsUpdate = true;
      }
      this.render();
      if (!this.sampleStart) this.sampleStart = now;
      this.sampleFrames++;
      if (now - this.sampleStart >= 5000) {
        const fps = this.sampleFrames * 1000 / (now - this.sampleStart);
        if (this.settings.automatic) {
          this.adaptive = adaptPerformance(this.adaptive, fps, this.settings.fps, { ...this.settings, snow: this.fallingSnowEnabled() });
          this.resizeSnow(this.fallingSnowEnabled() ? this.adaptive.particles : 0);
          this.resize();
        }
        this.measuredFps = fps;
        this.reportStats();
        this.sampleStart = now; this.sampleFrames = 0;
      }
    }
    this.schedule();
  }
  animateFireplace(dt) {
    this.combustionTimer -= dt;
    if (this.combustionTimer <= 0) {
      this.combustionTarget = .8 + Math.random()*.4;
      this.combustionTimer = .25 + Math.random()*.55;
    }
    this.combustion += (this.combustionTarget-this.combustion)*(1-Math.exp(-dt*4));
    this.fireMaterial.uniforms.time.value = this.time;
    this.fireMaterial.uniforms.strength.value = this.settings.fireStrength * this.combustion;
    if (this.fireSimulation) {
      this.fireSimulation.step(dt, this.time, this.settings.fireStrength * this.combustion, this.settings.wind);
      this.fireMaterial.uniforms.fluid.value = this.fireSimulation.texture;
    }
    this.embers?.update(dt, this.settings.fireStrength * this.combustion, this.settings.wind);
    this.fireLight.intensity = this.fireIntensity() * this.settings.fireStrength;
    this.emberMaterial.emissiveIntensity = this.settings.fire ? this.settings.fireStrength*this.combustion*.75 : 0;
    this.burningLogs.glow.emissiveIntensity = this.settings.fire ? this.settings.fireStrength*this.combustion*1.5 : 0;
    this.bulbMaterial.emissiveIntensity = 1.8 + .2*Math.sin(this.time*.7);
    this.roomDetails.garlandMaterial.emissiveIntensity = 1.5 + .15*Math.sin(this.time*.9);
    if (this.settings.candles) {
      this.roomDetails.candleFlames.forEach((flame, i) => {
        const flicker = .93 + .07*Math.sin(this.time*(1.3+i*.37)+i*2);
        flame.scale.set(.9+.1*flicker,flicker,.9+.1*flicker);
        this.roomDetails.candleLights[i].intensity = .5 + .12*flicker;
      });
    }
  }
  setRunning(value) {
    const wasRunning = this.running;
    this.running = value; this.last = 0; this.lastRendered = 0; this.sampleStart = 0; this.sampleFrames = 0;
    if (!value) {
      this.cancelScheduled();
      if (wasRunning && this.visible) this.render();
    }
    this.schedule();
  }
  stop() { this.setRunning(false); }
  disposeScene() {
    this.cabin?.dispose(); this.cabin = null;
    this.photoToken = null;
    this.photoTexture?.dispose(); this.photoTexture = null; this.photoIndex = null;
    this.embers?.dispose(); this.embers = null;
    this.fireSimulation?.dispose(); this.fireSimulation = null;
    const geometries = new Set(), materials = new Set();
    this.scene.traverse(obj => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => materials.add(m));
      if (obj.isInstancedMesh) obj.dispose();
      if (obj.isLight && obj.shadow) obj.shadow.dispose();
    });
    geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
    this.scene.clear();
    this.fire = null; this.fireMaterial = null; this.forest = null; this.treeScene = null; this.moon = null;
    this.roomDetails = null; this.bulbs = null; this.bulbMaterial = null;
    this.treeLight = null; this.fireLight = null; this.emberMaterial = null; this.burningLogs = null;
    this.snow = null; this.snowGeometry = null;
    this.snowPositions = null; this.snowSpeeds = null; this.snowSizes = null; this.snowPhases = null;
  }
  dispose() {
    this.running = false; this.cancelScheduled(); this.resizeObserver?.disconnect();
    if (this.onVisibility) document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.onContextLost) this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.disposeScene(); this.renderer.dispose();
  }
}
