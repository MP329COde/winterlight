import * as THREE from 'three';
import { decorParams } from './decor-models.js';

// Couche de nuages partagée : scène de nuit, et toute scène d'extérieur quand l'utilisateur l'ajoute.
// Couverture, vitesse, sens, boucle et couloir de passage viennent des réglages météo (src/weather.js).
// Nuages : couche de bruit fractal à plusieurs octaves, densité épaisse au centre,
// bords éclairés par la lune (diffusion avant) et dérive lente.
const cloudVertex = `
  varying vec2 uv0;
  void main() {
    uv0 = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const cloudFragment = `
  varying vec2 uv0;
  uniform float time;
  uniform vec3 moonUv;
  uniform vec3 litColor, shadeColor;
  uniform int cloudStyle;
  // Modèle de nuages : couverture (décale le seuil de densité), opacité et vitesse de dérive.
  uniform float coverage, cloudOpacity, cloudSpeed;
  // Boucle (s, 0 = sans fin) et couloir de passage : quatre hauteurs de gauche à droite, largeur band.
  uniform float loopSeconds, band;
  uniform float flash; // éclair d'orage, 0..1
  uniform vec4 path;
  float T;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = .5; for (int i = 0; i < 6; i++) { s += a*noise(p); p = p*2.03 + vec2(1.7, 9.2); a *= .5; } return s; }
  float densityNow(vec2 uv) {
    vec2 p = uv * vec2(7.0, 2.6) + vec2(T*.010, 0.0);
    if (cloudStyle == 1) p = vec2(p.x*.62 + p.y*.9, p.y*3.4);
    if (cloudStyle == 2) p = vec2(p.x*1.55, p.y*1.4 + .25*sin(p.x*3.0));
    // Le modèle photo utilise des masses larges, déformées par plusieurs échelles de turbulence.
    // Le relief de densité et son éclairage sont calculés dans le fragment pour éviter l'aspect
    // « dessin posé sur une plaque » des simples nuages alpha.
    if (cloudStyle == 3) p = uv * vec2(4.6, 2.25) + vec2(T*.008, 0.0);
    vec2 warp = vec2(fbm(p + T*.004), fbm(p + 5.2));
    float shift = (coverage - 1.0) * .2;
    float field = fbm(p + warp*.9);
    if (cloudStyle == 3) {
      float erosion = fbm(p * 2.8 + warp * 1.6 + vec2(-T*.012, T*.004));
      field = field * .82 + erosion * .18;
      float body = smoothstep(.43 - shift, .73 - shift, field);
      float edges = smoothstep(.30, .68, erosion);
      return body * (.76 + .24 * edges);
    }
    float d = smoothstep(.42 - shift, .78 - shift, field);
    return cloudStyle == 1 ? .57*d : d;
  }
  float density(vec2 uv) {
    float d;
    if (loopSeconds > 0.) {
      // Raccord sans saut : la fin de la boucle se fond dans son début.
      float phase = mod(time, loopSeconds);
      T = phase * cloudSpeed; float a = densityNow(uv);
      T = (phase - loopSeconds) * cloudSpeed; float b = densityNow(uv);
      d = mix(a, b, phase / loopSeconds);
    } else { T = time * cloudSpeed; d = densityNow(uv); }
    if (band > 0.) {
      float x = clamp(uv.x, 0., 1.) * 3.;
      float center = x < 1. ? mix(path.x, path.y, smoothstep(0., 1., x)) : x < 2. ? mix(path.y, path.z, smoothstep(0., 1., x - 1.)) : mix(path.z, path.w, smoothstep(0., 1., x - 2.));
      // Dans le couloir, des nuages quoi qu'il arrive ; hors du couloir, le ciel s'éclaircit.
      // 0..1 couvre la part du ciel que la caméra voit vraiment (au-dessus des crêtes).
      float inside = 1. - smoothstep(band * .12, band * .3 + .02, abs(uv.y - mix(.24, .68, center)));
      d = mix(d * .12, clamp(d * 1.4 + .3, 0., 1.), inside);
    }
    return d;
  }
  void main() {
    float fade = smoothstep(0., .25, uv0.y) * (1.-smoothstep(.7, 1., uv0.y)) *
      smoothstep(0., .12, uv0.x) * (1.-smoothstep(.88, 1., uv0.x));
    // Pixels transparents écartés avant le bruit fractal (le plus coûteux) : image identique.
    if (fade <= 0.0) discard;
    float d = density(uv0);
    if (d <= 0.0) discard;
    // Ombrage approximatif : échantillon décalé vers la lune.
    vec2 toMoon = normalize(moonUv.xy - uv0) * .025;
    float occlusion = density(uv0 + toMoon);
    float lit = clamp(1.0 - occlusion*.85, 0.0, 1.0);
    if (cloudStyle == 3) {
      // Ombres douces dans le sens de la lumière et diffusion aux bords des masses.
      float shadow = 0.0;
      shadow += density(uv0 + toMoon * 1.5) * .42;
      shadow += density(uv0 + toMoon * 3.0) * .30;
      shadow += density(uv0 + toMoon * 5.0) * .18;
      lit = clamp(1.12 - shadow - d * .48, .12, 1.0);
      float rim = smoothstep(.18, .52, d) * (1.0 - smoothstep(.56, .92, d));
      lit += rim * .22;
    }
    float silver = exp(-length((uv0 - moonUv.xy) * vec2(2.5, 1.2)) * 3.5) * (1.0 - d) * 2.5;
    vec3 color = mix(shadeColor, litColor, lit) + litColor * silver * d + flash * vec3(.75, .8, 1.0) * (.25 + d);
    float alpha = cloudStyle == 3 ? d * fade * .78 * cloudOpacity : d * fade * .65 * cloudOpacity;
    gl_FragColor = vec4(color, min(1.0, alpha));
  }
`;

const STYLES = { bank: 0, cirrus: 1, billows: 2, photo: 3 };

export function createCloudLayer() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, moonUv: { value: new THREE.Vector3(.3, .6, 0) }, cloudStyle: { value: 0 },
      coverage: { value: 1 }, cloudOpacity: { value: 1 }, cloudSpeed: { value: 1 },
      flash: { value: 0 }, loopSeconds: { value: 0 }, band: { value: 0 }, path: { value: new THREE.Vector4(.5, .5, .5, .5) },
      litColor: { value: new THREE.Color(.34, .4, .52) }, shadeColor: { value: new THREE.Color(.035, .045, .07) }
    },
    vertexShader: cloudVertex, fragmentShader: cloudFragment,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(130, 34), material);
  mesh.position.set(0, 22, -58);
  mesh.rotation.x = .3;
  mesh.renderOrder = -7; mesh.userData.noAO = true; mesh.name = 'clouds';
  const baseY = mesh.position.y, tint = new THREE.Color();
  // values : réglages effectifs (le programme météo peut les faire varier en cours de route).
  function weather(params, values) {
    material.uniforms.coverage.value = params.coverage + (values.cloudCover - 1) * 1.5;
    // Au-delà de 1, les nuages deviennent aussi plus denses, pas seulement plus étendus.
    material.uniforms.cloudOpacity.value = params.opacity * Math.min(1, values.cloudCover * 2) * (1 + Math.max(0, values.cloudCover - 1) * .5);
    material.uniforms.cloudSpeed.value = params.speed * values.cloudDrift;
  }
  return {
    mesh, material, weather,
    apply(settings) {
      const params = decorParams(settings, 'cloudModel');
      weather(params, settings);
      material.uniforms.loopSeconds.value = settings.cloudLoop;
      material.uniforms.band.value = settings.cloudBand;
      material.uniforms.path.value.set(settings.cloudPath1, settings.cloudPath2, settings.cloudPath3, settings.cloudPath4);
      material.uniforms.cloudStyle.value = STYLES[settings.cloudModel] ?? 0;
      mesh.position.y = baseY + (params.altitude - 1) * 16;
      tint.set(params.tint);
      const mood = settings.skyMood;
      const lit = mood === 'day' ? [1, 1.02, 1.05] : mood === 'dawn' ? [.95, .62, .52] : mood === 'dusk' ? [.9, .5, .35] : mood === 'blueHour' ? [.45, .52, .7] : [.3, .36, .48];
      material.uniforms.litColor.value.setRGB(...lit).multiplyScalar(.6 + .4 * settings.moonLight).multiply(tint);
      material.uniforms.shadeColor.value.setRGB(...(mood === 'night' ? [.03, .04, .065] : [.12, .12, .18])).multiply(tint);
    }
  };
}
