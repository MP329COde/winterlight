// Tailles habituelles en mètres [largeur, hauteur, profondeur] : elles donnent l'échelle de la scène et freinent
// les volumes absurdes. Une mesure nette sur la photo l'emporte toujours. Module pur.
export const TAILLES = {
  'canapé': [2.2, .85, .95], fauteuil: [.8, .85, .8], chaise: [.5, .85, .52], tabouret: [.4, .65, .4], banc: [1.2, .45, .4], 'table basse': [1.2, .42, .7], 'table d’appoint': [.5, .55, .5],
  'table à manger': [2, .75, .95], bureau: [1.3, .75, .65], lit: [1.6, .6, 2], 'bibliothèque': [1.2, 2, .35], 'étagère': [.9, .05, .25], buffet: [1.5, .8, .45], 'télévision': [1.2, .7, .08], 'fauteuil de jardin': [.75, .95, .85], 'table de jardin': [1.2, .72, .8], souche: [.45, .42, .45],
  'îlot de cuisine': [2.2, .92, .95], 'meuble de cuisine': [.9, .8, .5], 'réfrigérateur': [.9, 1.8, .7], four: [.6, .6, .55], hotte: [.8, .4, .5], 'plan de travail': [2, .06, .62], 'évier': [.6, .2, .45],
  'cheminée': [1.3, 1.1, .6], 'poêle': [.85, 1.3, .85], conduit: [.24, 3, .24], brasero: [.9, .45, .9], flammes: [.35, .35, .3],
  spot: [.1, .02, .1], suspension: [.35, .3, .35], lustre: [.8, .7, .8], 'lampe à poser': [.3, .5, .3], lampadaire: [.4, 1.6, .4], applique: [.14, .28, .14], lanterne: [.2, .36, .2], bougie: [.07, .13, .07], 'lampadaire extérieur': [.3, 2.8, .3],
  'sapin décoré': [1.5, 2.5, 1.5], 'conifère': [3.6, 9, 3.6], 'arbre nu': [4, 8, 4], bouleau: [3, 9, 3], feuillu: [5, 8, 5], buisson: [1.1, .8, 1.1], 'plante en pot': [.5, .8, .5],
  couronne: [.5, .5, .1], cadeau: [.32, .22, .28], chaussette: [.22, .4, .06], 'bonhomme de neige': [.8, 1.5, .8], coussin: [.48, .45, .16], plaid: [.7, .5, .5], rideau: [.8, 2.4, .12], cadre: [.5, .6, .04], miroir: [.7, .9, .04], horloge: [.4, .4, .05],
  livre: [.26, .04, .19], vase: [.18, .3, .18], bol: [.2, .1, .2], tasse: [.1, .09, .09], plateau: [.42, .05, .32], assiette: [.26, .03, .26], bouteille: [.08, .3, .08], panier: [.45, .4, .45], 'bûches': [1.1, .7, .45], rocher: [.7, .45, .6], 'bloc de glace': [.4, .15, .3], luge: [1, .35, .4], voiture: [4.4, 1.5, 1.8], bateau: [4, 1, 1.6],
  personne: [.5, 1.7, .35], chien: [.8, .6, .3], chat: [.45, .3, .2], porte: [.92, 2.08, .06], 'porte vitrée': [1.8, 2.15, .08], poteau: [.16, 2.6, .16]
};
// Objets ronds vus de dessus : largeur et profondeur sont égales, l'orientation ne compte pas.
export const RONDS = new Set(['tabouret', 'souche', 'poêle', 'conduit', 'brasero', 'flammes', 'spot', 'suspension', 'lustre', 'lampe à poser', 'lampadaire', 'lanterne', 'bougie', 'lampadaire extérieur', 'sapin décoré', 'conifère', 'arbre nu', 'bouleau', 'feuillu', 'buisson', 'plante en pot', 'bonhomme de neige', 'vase', 'bol', 'assiette', 'bouteille', 'panier', 'tasse']);
// Largeur du haut par rapport au bas, pour la silhouette.
export const EFFILES = { 'sapin décoré': .06, 'conifère': .06, 'poêle': .5 };
// Types dont la hauteur varie peu : eux seuls donnent l'échelle.
export const REPERES = { 'canapé': .84, fauteuil: .85, chaise: .84, 'table à manger': .75, 'îlot de cuisine': .92, 'réfrigérateur': 1.8, 'fauteuil de jardin': .95, banc: .45, porte: 2.08, souche: .42 };
// À quelle hauteur on tient un appareil : freine l'échelle quand les repères sont rares ou se contredisent.
export const OEIL = { m: 1.7, poids: 1.2 };
