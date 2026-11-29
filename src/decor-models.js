const hearths = ['fireplace', 'cabin'];
const interiors = ['fireplace', 'cabin', 'tree'];
const outdoors = ['forest', 'night'];

// Le premier choix est aussi la valeur à utiliser pour une ancienne sauvegarde.
export const decorModels = {
  hearthModel: { label: 'Cheminée', scenes: hearths, choices: {
    granite: 'Moellons de granit', brick: 'Brique rouge', limestone: 'Calcaire crème',
    carved: 'Pierre sculptée', oak: 'Chêne à caissons', iron: 'Marbre et fonte',
    walnut: 'Noyer ouvragé', marble: 'Marbre veiné', none: 'Sans cheminée'
  } },
  flameModel: { label: 'Allure du feu', scenes: hearths, choices: {
    wood: 'Flambée de bois', low: 'Feu couvant', lively: 'Flammes élancées'
  } },
  flakeModel: { label: 'Neige tombante', scenes: [...hearths, ...outdoors], choices: {
    flakes: 'Flocons duveteux', powder: 'Poudre fine', crystals: 'Cristaux étoilés'
  } },
  cloudModel: { label: 'Nuages', scenes: ['night'], choices: {
    bank: 'Bancs de nuages', cirrus: 'Filaments d’altitude', billows: 'Nuages en rouleaux'
  } },
  auroraModel: { label: 'Aurore boréale', scenes: outdoors, choices: {
    curtains: 'Rideaux verts', arc: 'Arc diffus', ribbons: 'Rubans pourpres'
  } },
  candleModel: { label: 'Bougies', scenes: hearths, choices: {
    pillars: 'Piliers de cire', tapers: 'Chandelles en laiton', votives: 'Photophores ambrés'
  } },
  garlandModel: { label: 'Guirlande du manteau', scenes: hearths, choices: {
    fir: 'Branches de sapin', berries: 'Feuillage et baies de houx', wire: 'Fil de cuivre lumineux', none: 'Sans guirlande'
  } },
  logModel: { label: 'Bois dans le foyer', scenes: hearths, choices: {
    stack: 'Bûches empilées', crossed: 'Rondins croisés', kindling: 'Petit bois', none: 'Sans bûches'
  } },
  basketModel: { label: 'Réserve de bois', scenes: hearths, choices: {
    wicker: 'Panier en osier', iron: 'Porte-bûches en acier', crate: 'Caisse à lattes', none: 'Sans réserve'
  } },
  giftModel: { label: 'Emballage des cadeaux', scenes: interiors, choices: {
    parcel: 'Paquets enrubannés', hatbox: 'Boîtes à chapeau', pouch: 'Sachets de fête'
  } },
  rugModel: { label: 'Tapis', scenes: ['tree', 'cabin'], choices: {
    woven: 'Laine à médaillon', oval: 'Ovale tressé', runner: 'Chemin de sol à franges', none: 'Sans tapis'
  } },
  seatModel: { label: 'Assise du chalet', scenes: ['cabin'], choices: {
    sofa: 'Canapé en laine', armchair: 'Fauteuil en velours', bench: 'Banc de chêne', none: 'Sans assise'
  } },
  lampModel: { label: 'Suspension du chalet', scenes: ['cabin'], choices: {
    frosted: 'Vasque en verre dépoli', brass: 'Cloche en laiton', lantern: 'Lanterne à montants', none: 'Sans suspension'
  } },
  rockModel: { label: 'Rochers', scenes: outdoors, choices: {
    granite: 'Blocs de granit', slate: 'Dalles de schiste', moraine: 'Galets de moraine', none: 'Sans rochers'
  } },
  ridgeModel: { label: 'Montagnes', scenes: ['night'], choices: {
    alpine: 'Sommets alpins', foothills: 'Collines ondulées', needles: 'Aiguilles rocheuses', none: 'Sans montagnes'
  } }
};

// Les géométries partagent leurs matériaux et restent attachées à la scène :
// son parcours de libération couvre aussi les variantes masquées.
export function selectVariant(group, id) {
  group.visible = id !== 'none';
  for (const child of group.children) child.visible = child.name === id;
}
