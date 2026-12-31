# Vagues de versions

Une nouveauté n'est visible des utilisateurs que dans la version indiquée ici. La table lue par le code est
[`src/release-gate.js`](../src/release-gate.js) ; en développement (`RELEASE = null`), tout est visible.

| Version | Éléments | Fonds | Reste |
|---|---|---|---|
| 0.6 Confort et cheminée | stocking, wreath, nutcracker, stringlights, lightstar, candycane, timber, fence, streetlamp, bench, mailbox, brazier, campfire | salon-casse-noisettes, christmas-chalet ; cabin, tree, night, fireplace enrichis ; cabane-veillee et chalet-bucher corrigés | installateur léger, adaptation à la machine, raccourcis, cycle du jour, moments, sons enregistrés |
| 0.7 Lumière, matières, intérieurs | furniture, tabletop, present, toy, fixture, window, door, frontdoor | salon-de-lecture, salon-de-musique, table-du-reveillon, grand-chalet-de-noel | page Éclairage, parquets et papiers peints, chat et animaux, 12 sapins, décors du sapin |
| 0.8 Village et extérieurs | house, garden, yarddecor, lightdecor, reindeer, santasleigh, marketstall, deciduous, cobblepath, drystonewall, icicles | attelage-de-rennes, village-de-noel, rue-des-maisons, marche-de-noel, ferme-sous-la-neige, jardin-illumine, camp-des-lutins, facade-aux-fenetres, terrasse-du-chalet, atelier-des-jouets, chalet | page Décor, préréglages de guirlandes, 8 sapins |
| 0.9 Création | wall, roof, slab, stairs, railing, glazing | chalet-noel-salon-panoramique, salon-panoramique-noel, chalet-de-noel-photo, chalet-de-noel-final (licence et rendu à valider) | éditeur intégré, Atelier 3D, import, assistant IA, « Tracé photo » expérimental |
| 1.0 La grande version | river, icelake, icepond, icesculpture, frozenfountain, horizon, carousel, bandstand, woodbridge, lightarch ; garden : igloo, snowfort, birdbath, pump | place-du-manege, allee-de-glace, etang-des-patineurs, lac-gele-chalet-en-exterieur, chalet-verriere-lac, riviere-aux-lanternes | moteur photo → 3D, nouvelle neige et fonte, aurore et montagnes refaites, lac et reflets, 10 sapins |

## Fiche d'entrée d'une nouveauté

1. Version cible inscrite dans `src/release-gate.js` (un test échoue sinon).
2. Rendu regardé de jour, le soir et la nuit ; posée sans flotter.
3. Réglages utiles : couleur ou matière, style, taille, lumière, neige.
4. Libellés et aides dans les 7 langues.
5. Coût mesuré, licence connue, test, et un fond ou le catalogue qui la montre.

Fiche incomplète au gel : la nouveauté passe à la version suivante, la version n'attend pas.
