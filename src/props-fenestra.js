// Pièces photo derrière une vitre : three-fenestra (MIT, Edgar Perez). Atlas 2×2 tiré de son jeu de départ
// (salon, chambre, lecture, cuisine), licence jointe dans src/assets/rooms-fenestra.LICENSE.txt.
import * as THREE from 'three';
import { InteriorMappingMaterial } from 'three-fenestra';
// new URL plutôt qu'un import d'image : Node (tests, serveur d'édition) charge aussi ce module.
const atlasUrl = new URL('./assets/rooms-fenestra.webp', import.meta.url).href;

let atlas;
export function fenestraMaterial({ left, bottom, width, height }, { glow = 1.3, variant = 0 } = {}) {
  if (!atlas) { atlas = new THREE.TextureLoader().load(atlasUrl); atlas.colorSpace = THREE.SRGBColorSpace; }
  return new InteriorMappingMaterial({
    backAtlas: atlas, backAtlasCols: 2, backAtlasRows: 2, depth: Math.max(1, Math.min(width, height)), backScale: .66,
    planeSize: new THREE.Vector2(width, height), windowId: new THREE.Vector3(variant * 7.3 + left, bottom * 3.1, width),
    // Les vues d'origine sont sombres : réchauffées et poussées pour une soirée allumée.
    interiorEmissive: new THREE.Color(3.4, 2.5, 1.6).multiplyScalar(glow * 1.35), color: 0x07080b, roughness: .1, metalness: .2
  });
}
