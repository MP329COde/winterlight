import * as THREE from 'three';

// Matériaux opt-in : seuls les sapins les utilisent pour cette première passe.
export function createDecorMaterials(textures) {
  const surface = textures.pbr('ornament', { size: 256 });
  const normalScale = new THREE.Vector2(.12, .12);
  return {
    lacquer: new THREE.MeshPhysicalMaterial({ ...surface, normalScale, metalness: .82, roughness: .19, clearcoat: 1, clearcoatRoughness: .09 }),
    satin: new THREE.MeshPhysicalMaterial({ ...surface, normalScale, metalness: .38, roughness: .48, sheen: .65, sheenRoughness: .45 }),
    glass: setGlassTransmission(new THREE.MeshPhysicalMaterial({ metalness: 0, roughness: .075, thickness: .012, ior: 1.46,
      clearcoat: 1, clearcoatRoughness: .04, attenuationColor: 0xfff4db, attenuationDistance: .8 }), false),
    metal: new THREE.MeshPhysicalMaterial({ ...surface, normalScale, color: 0xd4ae63, metalness: 1, roughness: .28, clearcoat: .35 }),
    ribbon: new THREE.MeshPhysicalMaterial({ ...textures.pbr('fabric', { tone: [.8, .8, .8], size: 256 }, [1, 12]),
      color: 0x97282e, roughness: .48, metalness: .08, sheen: 1, sheenColor: 0xffd5b0, sheenRoughness: .38,
      side: THREE.DoubleSide }),
    cable: new THREE.MeshStandardMaterial({ color: 0x18251b, roughness: .78 }),
    socket: new THREE.MeshStandardMaterial({ color: 0x303b27, roughness: .48, metalness: .35 })
  };
}

// La transmission ajoute une passe qui redessine toute la scène opaque à chaque image : elle est
// réservée au précalcul photographique. En temps réel, le verre devient une coque transparente vernie.
export function setGlassTransmission(glass, enabled) {
  glass.transmission = enabled ? .9 : 0;
  glass.transparent = !enabled;
  glass.opacity = enabled ? 1 : .72;
  glass.metalness = enabled ? 0 : .3;
  glass.depthWrite = enabled;
  return glass;
}

// Ruban plat, non tube : le roulis et les plis prennent des reflets différents.
export function ribbonGeometry(curve, width, segments = 160) {
  const positions = [], uvs = [], indices = [];
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, p = curve.getPoint(t), tangent = curve.getTangent(t);
    side.crossVectors(tangent, up).normalize().applyAxisAngle(tangent, .45 * Math.sin(t * Math.PI * 14));
    for (const sign of [-1, 1]) {
      positions.push(p.x + side.x * width * sign / 2, p.y + side.y * width * sign / 2, p.z + side.z * width * sign / 2);
      uvs.push((sign + 1) / 2, t);
    }
    if (i < segments) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}
