import * as THREE from 'three';

// Aurore boréale dessinée sur une voûte, en azimut et élévation : voiles à bord inférieur net et
// sinueux, rayons verticaux de longueurs inégales séparés par du ciel noir, plages qui naissent et
// s'éteignent le long de l'horizon. Couleurs : liseré vert-jaune, corps émeraude (oxygène 557,7 nm),
// sommet turquoise puis pourpre (630 nm). Bruits 1D seulement : coût négligeable.
const vertexShader = `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;

const fragmentShader = `
  varying vec3 vDirection;
  uniform float time, intensity, auroraSpeed, reach;
  uniform int style;
  uniform vec3 primary, secondary;
  #define T (time * auroraSpeed)
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  float noise(float x) { float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(hash(i), hash(i+1.0), f); }
  float fbm(float x) { return .55*noise(x) + .3*noise(x*2.17 + 7.3) + .15*noise(x*4.71 + 19.1); }

  vec3 curtain(float az, float el, float seed, float level, float amp, float tall, float freq) {
    // Plis lents et larges, puis petites ondulations qui courent le long du voile.
    float x = az * freq + seed * 3.7 + T * .006;
    float base = level + amp * (fbm(x + T * .011) - .5) + amp * .28 * (noise(x * 4.3 - T * .07) - .5);
    float y = el - base;
    if (y < -.06) return vec3(0.0);
    float edge = smoothstep(-.012, .024, y);
    // Les rayons convergent légèrement vers le zénith magnétique.
    float ray = az + y * .16 * sin(az * 2.0 + seed);
    float broad = noise(ray * 34.0 + seed * 11.0 + T * .11);
    float fine = noise(ray * 120.0 - seed * 5.0 - T * .27);
    float hair = noise(ray * 340.0 + seed + T * .5);
    // Une pose de quelques secondes fond les rayons fins : il reste des piliers doux dans un voile continu.
    float rays = .34 + .95 * broad * broad * (.7 + .45 * fine) + .06 * hair * fine;
    float len = tall * (.3 + 1.5 * pow(noise(ray * 19.0 + seed * 2.0 + T * .05), 2.0) + .5 * broad);
    float height = max(y, 0.0) / len;
    float body = edge * exp(-height * 2.3) * (1.0 - smoothstep(1.1, 1.8, height));
    float under = (1.0 - edge) * exp(min(y, 0.0) * 75.0) * .22;
    // Le voile s'allume par plages et laisse de grands pans de ciel noir.
    float presence = smoothstep(.33, .7, fbm(x * .55 + seed * 9.0 + T * .008));
    float pulse = .78 + .22 * sin(T * .29 + az * 5.0 + seed * 2.0) * sin(T * .13 + az * 2.0);
    vec3 green = vec3(.08, 1.0, .40) * primary;
    vec3 teal = vec3(.04, .55, .52) * primary;
    vec3 crown = vec3(.55, .07, .50) * secondary;
    vec3 color = mix(green, teal, smoothstep(.15, .55, height));
    color = mix(color, crown, smoothstep(.42, 1.05, height));
    color *= body * rays + under;
    // Liseré inférieur, plus clair et continu que les rayons.
    float rim = edge * exp(-max(y, 0.0) * 120.0);
    color += vec3(.42, 1.0, .45) * primary * rim * (.1 + .3 * broad);
    // Frange rose sous le bord des voiles les plus actifs.
    color += vec3(.7, .08, .34) * secondary * exp(-pow((y + .007) * 230.0, 2.0)) * .06 * smoothstep(.55, .85, broad);
    return color * presence * pulse;
  }

  void main() {
    vec3 d = normalize(vDirection);
    float el = d.y / max(.35, reach);
    if (d.y < -.01) discard;
    float az = atan(d.x, -d.z);
    vec3 color;
    if (style == 1) {
      // Arc calme : un seul voile tendu d'un bord à l'autre du ciel.
      float arc = .17 - .10 * az * az;
      color = curtain(az, el - arc + .1, 1.3, .1, .03, .09, .8) * 1.25 + curtain(az, el - arc, 4.1, .14, .025, .05, .9) * .5;
    } else {
      float wave = style == 2 ? .035 * sin(az * 13.0 + T * .09) : 0.0;
      color = curtain(az, el + wave, 0.0, .175, .16, .17, 1.7)
        + curtain(az, el - wave, 2.7, .27, .14, .13, 2.3) * .65
        + curtain(az, el, 5.9, .11, .08, .09, 3.1) * .55;
      if (style == 2) color = color.g * vec3(.55, .12, .75) * secondary + color * vec3(.9, .25, .7) * primary;
    }
    // Lueur diffuse autour des voiles : la lumière baigne l'air sans aplatir le ciel.
    float wash = smoothstep(.3, .75, fbm(az * 1.4 + 3.0 + T * .004));
    color += vec3(.012, .05, .036) * primary * wash * exp(-pow((el - .13) / .12, 2.0));
    color *= smoothstep(.0, .075, d.y) * (1.0 - smoothstep(.42, .85, el));
    // Couleur retenue : l'œil et le capteur perçoivent un vert laiteux, jamais un néon.
    color = mix(vec3(dot(color, vec3(.25, .6, .15))), color, .68);
    gl_FragColor = vec4(color * intensity * 1.5, 1.0);
  }
`;

export function createAurora(radius = 65) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, intensity: { value: 1 }, style: { value: 0 }, auroraSpeed: { value: 1 }, reach: { value: 1 },
      primary: { value: new THREE.Color(1, 1, 1) }, secondary: { value: new THREE.Color(1, 1, 1) }
    },
    vertexShader, fragmentShader,
    // Dessinée avec le ciel, avant les objets opaques (le mélange additif reste actif) : les montagnes,
    // dessinées ensuite, la masquent.
    transparent: false, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, fog: false
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), material);
  mesh.renderOrder = -8; mesh.frustumCulled = false; mesh.userData.noAO = true; mesh.name = 'aurora';
  return { mesh, material };
}
