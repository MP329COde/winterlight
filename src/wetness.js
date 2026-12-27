// Surfaces mouillées par la pluie (extérieurs) : plus sombres et plus lisses, donc plus brillantes. Seules
// des valeurs de matériau changent (aucun programme recompilé) ; l'état sec est mémorisé et restauré.
const DRY = new WeakMap();

/** level : 0 (sec) à 1 (détrempé). Ne touche que les matériaux PBR opaques ; la neige boit l'eau et le verre reste tel quel. */
export function setWetness(scene, level) {
  const wet = Math.max(0, Math.min(1, level || 0));
  scene.traverse(object => {
    for (const material of [object.material].flat()) {
      if (!material?.isMeshStandardMaterial || material.transparent) continue;
      let dry = DRY.get(material);
      if (!dry) {
        if (!wet) continue;
        dry = { roughness: material.roughness, color: material.color.clone() };
        DRY.set(material, dry);
      }
      material.roughness = dry.roughness * (1 - .6 * wet);
      material.color.copy(dry.color).multiplyScalar(1 - .22 * wet);
      if (!wet) DRY.delete(material);
    }
  });
}
