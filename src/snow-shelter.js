// Abris de la neige qui tombe : hauteur des toits et objets ajoutés à la scène, vue du dessus. Une seule
// image orthographique, refaite quand les éléments changent, puis lue par le vertex shader des flocons :
// la neige se pose sur le toit d'un chalet importé et ne tombe plus dans la pièce, quel que soit le modèle.
import * as THREE from 'three';

export const SHELTER_SIZE = 256;
// Hauteur codée avec un décalage : le fond (0) signifie « rien au-dessus du sol ».
export const SHELTER_OFFSET = 50;
const CEILING = 40;

// Vitres, halos et particules ne retiennent pas la neige.
export function sheltersSnow(object) {
  if (object.isPoints || object.isLine || object.isSprite) return false;
  const material = Array.isArray(object.material) ? object.material[0] : object.material;
  if (!material) return true;
  return !(material.transparent || material.transmission > 0 || material.colorWrite === false || material.visible === false);
}

export function createSnowShelter() {
  const target = new THREE.WebGLRenderTarget(SHELTER_SIZE, SHELTER_SIZE, {
    type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, CEILING + 20);
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `varying float vHeight;
      #include <common>
      #include <skinning_pars_vertex>
      void main() {
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 world = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          world = instanceMatrix * world;
        #endif
        world = modelMatrix * world;
        vHeight = world.y;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `varying float vHeight; void main() { gl_FragColor = vec4(vHeight + ${SHELTER_OFFSET.toFixed(1)}, 0., 0., 1.); }`
  });
  const color = new THREE.Color();
  return {
    texture: target.texture,
    // root : seul objet de la scène pris en compte ; domain : volume de chute (snowDomain).
    update(renderer, scene, root, { minX, maxX, minZ, maxZ }) {
      Object.assign(camera, { left: (minX - maxX) / 2, right: (maxX - minX) / 2, top: (maxZ - minZ) / 2, bottom: (minZ - maxZ) / 2 });
      camera.position.set((minX + maxX) / 2, CEILING, (minZ + maxZ) / 2);
      camera.up.set(0, 0, -1); camera.lookAt(camera.position.x, 0, camera.position.z);
      camera.updateProjectionMatrix();
      const hidden = [], hide = object => { if (object.visible) { object.visible = false; hidden.push(object); } };
      for (const child of scene.children) if (child !== root) hide(child);
      root.traverse(object => { if (object.isLight || ((object.isMesh || object.isPoints || object.isLine || object.isSprite) && !sheltersSnow(object))) hide(object); });
      const { background, overrideMaterial, environment, fog } = scene, previous = renderer.getRenderTarget();
      const { needsUpdate, autoUpdate } = renderer.shadowMap, alpha = renderer.getClearAlpha(), autoClear = renderer.autoClear;
      renderer.getClearColor(color);
      try {
        scene.background = null; scene.environment = null; scene.fog = null; scene.overrideMaterial = material;
        renderer.shadowMap.needsUpdate = false; renderer.shadowMap.autoUpdate = false; renderer.autoClear = true;
        renderer.setClearColor(0x000000, 0);
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      } finally {
        hidden.forEach(object => { object.visible = true; });
        Object.assign(scene, { background, overrideMaterial, environment, fog });
        Object.assign(renderer.shadowMap, { needsUpdate, autoUpdate });
        renderer.autoClear = autoClear;
        renderer.setClearColor(color, alpha);
        renderer.setRenderTarget(previous);
      }
    },
    dispose() { target.dispose(); material.dispose(); }
  };
}
