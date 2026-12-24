// Pendant la lecture d'une boucle, la scène 3D n'est pas dessinée : ses géométries, textures et
// cartes d'ombre sont retirées de la mémoire vidéo. Les objets JavaScript restent en place et
// three.js renvoie tout au GPU au premier rendu suivant (retour au temps réel).
export function releaseSceneGpu(scene) {
  const seen = new Set();
  const free = resource => {
    if (!resource || seen.has(resource)) return;
    seen.add(resource);
    resource.dispose();
  };
  // Ne sont libérées que les textures qui peuvent être renvoyées : ni le contenu d'une cible de rendu
  // (environnement, reflets), ni les textures de données qui ont abandonné leur copie après l'envoi
  // (textures.js) : les libérer donnerait des surfaces noires au retour.
  const texture = value => {
    if (!value?.isTexture || value.isRenderTargetTexture || value.isVideoTexture) return;
    if (value.isDataTexture && !value.image?.data) return;
    free(value);
  };
  scene.traverse(object => {
    free(object.geometry);
    for (const material of [object.material].flat()) {
      if (!material) continue;
      Object.values(material).forEach(texture);
      for (const uniform of Object.values(material.uniforms ?? {})) texture(uniform?.value);
    }
    if (object.isLight && object.shadow?.map) { object.shadow.map.dispose(); object.shadow.map = null; }
  });
  return seen.size;
}
