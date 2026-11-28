import * as THREE from 'three';

const vertexShader = `
  attribute float heat;
  varying float vHeat;
  void main() {
    vHeat = heat;
    vec4 viewPosition = modelViewMatrix * vec4(position,1.0);
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = clamp(35.0 / -viewPosition.z, 1.0, 4.0);
  }
`;
const fragmentShader = `
  varying float vHeat;
  void main() {
    float falloff = 1.0-smoothstep(.15,.5,length(gl_PointCoord-.5));
    vec3 color = mix(vec3(.8,.08,.005),vec3(1.0,.76,.22),vHeat);
    gl_FragColor = vec4(color*(1.0+5.0*vHeat),falloff*vHeat*.8);
  }
`;

const budgets = { low: 5, medium: 12, high: 24 };

export class EmberSystem {
  constructor(quality) {
    this.quality = quality;
    this.capacity = budgets[quality];
    this.positions = new Float32Array(this.capacity*3);
    this.heat = new Float32Array(this.capacity);
    this.life = new Float32Array(this.capacity);
    this.maxLife = new Float32Array(this.capacity);
    this.velocity = new Float32Array(this.capacity*3);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position',new THREE.BufferAttribute(this.positions,3));
    this.geometry.setAttribute('heat',new THREE.BufferAttribute(this.heat,1));
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent:true, depthWrite:false,
      blending:THREE.AdditiveBlending
    });
    this.points = new THREE.Points(this.geometry,this.material);
    this.points.frustumCulled = false;
  }

  update(dt, strength, wind) {
    if (strength > 0 && Math.random() < dt*.8*strength) {
      const i = this.life.findIndex(value => value <= 0);
      if (i !== -1) {
        this.positions[i*3] = (Math.random()-.5)*1.1;
        this.positions[i*3+1] = .45;
        this.positions[i*3+2] = -2.85+(Math.random()-.5)*.24;
        this.velocity[i*3] = (Math.random()-.5)*.18;
        this.velocity[i*3+1] = .35+Math.random()*.38;
        this.velocity[i*3+2] = (Math.random()-.5)*.1;
        this.life[i] = this.maxLife[i] = 1+Math.random()*1.1;
      }
    }
    for (let i=0;i<this.capacity;i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] = Math.max(0,this.life[i]-dt);
      this.positions[i*3] += (this.velocity[i*3]+wind*.03)*dt;
      this.positions[i*3+1] += this.velocity[i*3+1]*dt;
      this.positions[i*3+2] += this.velocity[i*3+2]*dt;
      this.heat[i] = this.life[i]/this.maxLife[i];
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.heat.needsUpdate = true;
  }

  dispose() {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
