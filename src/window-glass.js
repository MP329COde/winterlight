// Vitrages : reflets visibles même sur une vitre transparente (ciel de nuit, lune, horizon enneigé),
// renforcés en biais (Fresnel), doublés pour les vitrages isolants, déformés par le verre ancien.
// Aucune image : textures calculées, partagées entre toutes les fenêtres.
import * as THREE from 'three';
import { bump, mix, smooth, srgb } from './props-kit.js';

const texture = (width, height, pixel, { colour = false } = {}) => {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = pixel((x + .5) / width, (y + .5) / height);
    data.set([p[0], p[1], p[2], p[3] ?? 255], (y * width + x) * 4);
  }
  const out = new THREE.DataTexture(data, width, height);
  out.wrapS = out.wrapT = THREE.RepeatWrapping;
  out.magFilter = THREE.LinearFilter; out.minFilter = THREE.LinearMipmapLinearFilter; out.generateMipmaps = true;
  if (colour) out.colorSpace = THREE.SRGBColorSpace;
  out.needsUpdate = true;
  return out;
};

// Bruit lisse périodique (période en cases), pour des textures qui se raccordent.
function noise(x, y, period) {
  const cx = Math.floor(x), cy = Math.floor(y), sx = smooth(0, 1, x - cx), sy = smooth(0, 1, y - cy);
  const at = (i, j) => bump(((i % period) + period) % period, ((j % period) + period) % period + 7);
  const low = at(cx, cy) * (1 - sx) + at(cx + 1, cy) * sx, high = at(cx, cy + 1) * (1 - sx) + at(cx + 1, cy + 1) * sx;
  return low * (1 - sy) + high * sy;
}

// Environnement reflété : projection équirectangulaire d'une nuit d'hiver (v = 0 en bas).
let sky = null;
export function reflectionSky() {
  if (sky) return sky;
  sky = texture(512, 256, (u, v) => {
    const up = (v - .5) * 2;
    if (up < -.02) {
      // Neige au sol, éclairée par la lune, avec quelques flaques de lumière chaude.
      const warm = smooth(.72, .9, noise(u * 16, v * 16, 16));
      return mix(mix([150, 168, 196], [58, 70, 96], -up), [235, 176, 110], warm * .6);
    }
    let colour = mix([92, 122, 172], [10, 18, 44], Math.min(1, up * 1.6));
    const moon = Math.hypot((u - .62) * 2, (v - .74));
    colour = mix(colour, [150, 172, 214], Math.exp(-moon * moon * 90));
    colour = mix(colour, [255, 250, 236], smooth(.036, .026, moon));
    if (up > .15 && bump(Math.floor(u * 400), Math.floor(v * 200)) > .995) colour = [225, 232, 255];
    // Sapins et maisons en silhouette sur l'horizon, percés de fenêtres allumées.
    const tree = .05 + .13 * noise(u * 40, 0, 40) * (.55 + .45 * Math.abs(((u * 130) % 1) - .5) * 2);
    if (up < tree) {
      colour = [16, 24, 36];
      if (up < .07 && bump(Math.floor(u * 180), Math.floor(v * 180)) > .93) colour = [255, 190, 100];
    }
    return colour;
  }, { colour: true });
  sky.mapping = THREE.EquirectangularReflectionMapping;
  return sky;
}

// Relief d'une surface (hauteur 0..1) → carte de normales.
function normalsOf(size, height, strength) {
  const step = 1 / size;
  return texture(size, size, (u, v) => {
    const dx = (height(u - step, v) - height(u + step, v)) * strength, dy = (height(u, v - step) - height(u, v + step)) * strength;
    const length = Math.hypot(dx, dy, 1);
    return [(dx / length * .5 + .5) * 255, (dy / length * .5 + .5) * 255, (1 / length * .5 + .5) * 255];
  });
}

const RELIEF = {
  // Verre étiré : grandes ondes molles, plus serrées à l'horizontale.
  antique: () => normalsOf(128, (u, v) => noise(u * 3, v * 7, 1e4) + noise(u * 9, v * 14, 1e4) * .25, 1.1),
  hammered: () => normalsOf(128, (u, v) => noise(u * 16, v * 16, 16), 3.2),
  fluted: () => normalsOf(128, u => Math.abs(Math.sin(u * Math.PI * 12)), 2.6),
  frosted: () => normalsOf(128, (u, v) => bump(Math.floor(u * 128), Math.floor(v * 128)), .7)
};
const relief = new Map();
const reliefOf = key => { if (!relief.has(key)) relief.set(key, RELIEF[key]()); return relief.get(key); };

// Vitrail : éclats de verre colorés (cellules de Voronoï) sertis de plomb.
let stained = null;
export function stainedTexture() {
  const colours = [[168, 34, 44], [36, 92, 160], [214, 152, 38], [44, 122, 76], [110, 58, 134], [226, 204, 150]];
  const seed = (i, j) => [i + .15 + .7 * bump(((i % 6) + 6) % 6, ((j % 6) + 6) % 6), j + .15 + .7 * bump(((j % 6) + 6) % 6 + 3, ((i % 6) + 6) % 6)];
  stained ??= texture(256, 256, (u, v) => {
    const x = u * 6, y = v * 6, cx = Math.floor(x), cy = Math.floor(y);
    let first = 9, second = 9, cell = 0;
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cy - 1; j <= cy + 1; j++) {
      const [px, py] = seed(i, j), d = Math.hypot(x - px, y - py);
      if (d < first) { second = first; first = d; cell = Math.floor(bump(((i % 6) + 6) % 6 + 11, ((j % 6) + 6) % 6) * colours.length); } else if (d < second) second = d;
    }
    if (second - first < .075) return [28, 26, 26, 255];
    const grain = .82 + .36 * noise(u * 40, v * 40, 40);
    return [...colours[cell].map(c => Math.min(255, Math.round(c * grain))), 225];
  }, { colour: true });
  return stained;
}

// Verre : la lumière transmise s'atténue avec l'opacité, le reflet s'ajoute en entier. « ghost » est
// le second reflet, décalé, d'un vitrage à plusieurs lames ; « mirror » un reflet de miroir.
export function glassMaterial({ type = 'clear', colour = '#cfe2f2', tint = .08, lit = true, tintColor = '#7fa3b8', reflect = 1 } = {}) {
  const settings = {
    clear: { opacity: tint, roughness: .03 }, double: { opacity: tint + .03, roughness: .025, ghost: .55 },
    triple: { opacity: tint + .06, roughness: .025, ghost: .9 }, antique: { opacity: tint + .05, roughness: .06, relief: 'antique', scale: .7, repeat: 1.2 },
    hammered: { opacity: Math.max(.5, tint), roughness: .22, relief: 'hammered', scale: .9, repeat: 2.5, milk: true },
    fluted: { opacity: Math.max(.34, tint), roughness: .14, relief: 'fluted', scale: 1, repeat: 1.6, milk: true },
    frosted: { opacity: Math.max(.82, tint), roughness: .55, relief: 'frosted', scale: .35, repeat: 4, milk: true },
    tinted: { opacity: Math.max(.38, tint), roughness: .04, colour: tintColor },
    stained: { opacity: 1, roughness: .16, map: stainedTexture(), colour: '#ffffff' },
    mirror: { opacity: Math.max(.82, tint), roughness: .015, mirror: true, colour: '#1b2532' }
  }[type] ?? { opacity: tint, roughness: .03 };
  const base = settings.colour ?? (settings.milk ? '#e4eef6' : colour);
  const out = new THREE.MeshStandardMaterial({ color: srgb(lit ? base : '#16202e'), roughness: settings.roughness, metalness: 0,
    envMap: reflectionSky(), envMapIntensity: reflect * (settings.mirror ? 1.15 : 1.5), transparent: true, depthWrite: false,
    side: THREE.DoubleSide, opacity: lit || settings.map ? Math.min(1, settings.opacity) : Math.max(.6, settings.opacity),
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  if (settings.map) {
    out.map = settings.map;
    // Un vitrail éclairé de l'intérieur rayonne ses propres couleurs.
    if (lit) { out.emissive.set(0xffffff); out.emissiveMap = settings.map; out.emissiveIntensity = .55; }
  }
  if (settings.relief) {
    out.normalMap = reliefOf(settings.relief).clone();
    out.normalMap.repeat.setScalar(settings.repeat); out.normalMap.needsUpdate = true;
    out.normalScale.setScalar(settings.scale);
  }
  // f0 : part réfléchie de face (4 % par face de verre).
  const f0 = settings.mirror ? .5 : .085 + (settings.ghost ?? 0) * .045, ghost = settings.ghost ?? 0;
  out.onBeforeCompile = shader => {
    shader.uniforms.paneF0 = { value: f0 };
    shader.uniforms.paneGhost = { value: ghost };
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float paneF0;\nuniform float paneGhost;\nvoid main() {')
      .replace('#include <opaque_fragment>', GLASS_OUTPUT);
  };
  out.customProgramCacheKey = () => 'wl-pane';
  out.userData.glass = true;
  return out;
}

export const GLASS_OUTPUT = `
  float paneFacing = saturate( abs( dot( normal, geometryViewDir ) ) );
  float paneFresnel = paneF0 + ( 1.0 - paneF0 ) * pow( 1.0 - paneFacing, 5.0 );
  vec3 paneReflection = totalSpecular;
  #ifdef USE_ENVMAP
    // Reflet du ciel vu directement dans l'environnement, plus franc que le seul spéculaire.
    paneReflection += getIBLRadiance( geometryViewDir, normal, roughness ) * paneFresnel;
    if ( paneGhost > 0.0 ) {
      vec3 shifted = normalize( normal + vec3( 0.012, 0.008, 0.0 ) );
      paneReflection += getIBLRadiance( geometryViewDir, shifted, roughness ) * paneFresnel * paneGhost;
    }
  #endif
  gl_FragColor = vec4( totalDiffuse * diffuseColor.a + totalEmissiveRadiance * diffuseColor.a + paneReflection,
    saturate( diffuseColor.a + paneFresnel * 0.6 ) );
`;
