import * as THREE from 'three';

// Feu volumétrique : langues de flammes procédurales parcourues par lancer de rayons dans
// une boîte, déformées par le champ GPU de vitesse/chaleur. Sortie HDR pour le bloom ;
// `temperature` décale le spectre du rouge sombre (bois humide) au jaune-blanc (feu vif).
export const fireVertex = `
  varying vec3 localPosition;
  void main() {
    localPosition = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const fireFragment = `
  varying vec3 localPosition;
  uniform float time;
  uniform vec3 localCamera;
  uniform int steps;
  uniform float smokeEnabled;
  uniform float strength;
  uniform float wind;
  uniform sampler2D fluid;
  uniform float brightness;
  uniform float temperature;
  uniform vec3 flameShape; // hauteur, largeur et rapidité des langues de feu
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(
      mix(mix(hash(i),hash(i+vec3(1.,0.,0.)),f.x),mix(hash(i+vec3(0.,1.,0.)),hash(i+vec3(1.,1.,0.)),f.x),f.y),
      mix(mix(hash(i+vec3(0.,0.,1.)),hash(i+vec3(1.,0.,1.)),f.x),mix(hash(i+vec3(0.,1.,1.)),hash(i+vec3(1.,1.,1.)),f.x),f.y),f.z);
  }
  vec3 blackbody(float kelvin) {
    // Approximation de Planck dans trois bandes visibles, en radiance linéaire.
    vec3 spectrum = exp(-vec3(23587.0, 26160.0, 31278.0) / kelvin) / pow(vec3(.61, .55, .46), vec3(5.0));
    return spectrum / max(spectrum.r, 1e-9);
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
      float height = (p.y + .5) / flameShape.x;
      vec4 field = texture2D(fluid,vec2(clamp(p.x+.5,0.0,1.0),height));
      vec3 flow = vec3(p.x*3.5, height*3.2-time*1.35*flameShape.z, p.z*4.0);
      float turbulence = noise(flow) + .5*noise(flow*2.1+vec3(3.1,-time*.35,1.7));
      vec2 bend = vec2(noise(vec3(height*2.5,time*.28,1.0))-.5,noise(vec3(2.0,height*2.0,time*.25))-.5)*height*.22;
      bend.x -= wind * height * .16;
      float radius = length((p.xz+bend)*vec2(1.0,1.4));
      vec3 centers = vec3(-.24,0.0,.24) - bend.x +
        .09*height*sin(vec3(1.0,3.1,5.2)+height*8.0-time*1.2) + (turbulence-.7)*height*.08;
      vec3 distances = sqrt((vec3(p.x)-centers)*(vec3(p.x)-centers) + pow((p.z+bend.y)*1.4,2.0));
      float width = .15*flameShape.y*(1.0-.65*height) + (turbulence-.7)*.15 + (field.b-.35)*.07;
      vec3 tongues = smoothstep(vec3(-.025),vec3(.04),vec3(width)-distances);
      tongues *= 1.0-smoothstep(tips-vec3(.22),tips,vec3(height));
      // Langues secondaires, plus courtes et décalées, pour un front de flammes irrégulier.
      vec2 centers2 = vec2(-.12,.13) - bend.x + .07*height*sin(vec2(2.3,4.4)+height*9.0-time*1.6);
      vec2 distances2 = sqrt((vec2(p.x)-centers2)*(vec2(p.x)-centers2) + pow((p.z+bend.y+.08)*1.4,2.0));
      vec2 tips2 = vec2(.3 + .22*noise(vec3(time*.31,7.0,1.0)), .34 + .2*noise(vec3(time*.27,9.0,2.0)));
      vec2 tongues2 = smoothstep(vec2(-.02),vec2(.035),vec2(width*.8)-distances2) * (1.0-smoothstep(tips2-.15,tips2,vec2(height)));
      float density = strength * max(max(max(tongues.x,tongues.y),tongues.z), max(tongues2.x,tongues2.y));
      density *= smoothstep(.01,.12,height);
      float heat = clamp(density * (1.25-height),0.0,1.0);
      float kelvin = 1150.0 + 850.0 * heat + 180.0 * temperature;
      vec3 flame = blackbody(kelvin) * brightness * (.25 + 1.65 * heat);
      float smoke = smokeEnabled * (1.0-smoothstep(.05,.35,abs(radius-.08))) *
        smoothstep(.47,.7,height) * (1.0-smoothstep(.82,1.0,height)) *
        smoothstep(.55,1.1,turbulence) * (.04 + field.a*.08);
      float opacity = 1.0-exp(-(density*3.8+smoke)*stepSize);
      vec3 sampleColor = mix(flame,vec3(.05,.045,.04),smoke/(density*3.8+smoke+.001));
      color += (1.0-alpha)*sampleColor*opacity;
      alpha += (1.0-alpha)*opacity;
    }
    if (alpha < .001) discard;
    gl_FragColor = vec4(color/alpha, alpha);
  }
`;


export function createFireMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, localCamera: { value: new THREE.Vector3() }, steps: { value: 24 }, smokeEnabled: { value: 1 },
      strength: { value: 1 }, wind: { value: 0 }, fluid: { value: null }, brightness: { value: 2.3 }, temperature: { value: 0 },
      flameShape: { value: new THREE.Vector3(1,1,1) }
    },
    vertexShader: fireVertex, fragmentShader: fireFragment,
    transparent: true, depthWrite: false, fog: false
  });
}
