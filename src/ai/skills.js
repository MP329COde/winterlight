// Savoir-faire donné au modèle avec une photo : la méthode, pas la solution.
export const PHOTO_SKILL = `
MÉTHODE POUR REPRODUIRE UNE PHOTO (à suivre dans l’ordre)
1. measure : photo quadrillée de 0 à 1000. Lis les coordonnées sur le quadrillage, ne les devine pas.
2. Intérieur (la caméra est DANS une pièce) : analyze → build_room → place_from_photo (un cadre par objet) → garland → compare_elements.
3. Extérieur (on voit un bâtiment de dehors) : PAS de build_room, furnish, compose_scene ni build_exterior. Tu DESSINES d'abord, le code construit.
 Pour une photo d’extérieur, commence TOUJOURS par survey (un seul appel) ; ce qui suit ne sert qu’à retoucher.
 A. measure, puis draw : le plan complet, tracé point par point sur les bords réels. Dans cet ordre :
  1) horizon (y), ciel, montagnes.
  2) Combien de CORPS de bâtiment, où sont les séparations ? Un volume par corps, outline = contour de sa façade avant : pied gauche (là où le mur touche le plancher ou le sol, JAMAIS à hauteur de fenêtre), bord du toit gauche, faîte (s'il y en a un), bord du toit droit, pied droit. Une seule pente = les deux bords à des hauteurs différentes, sans faîte. depth = profondeur estimée (l'échelle exacte importe peu, les proportions oui).
  3) Vitres et portes : box, ou 4 points si elle suit la pente ; panes [colonnes, rangées].
  4) roofs : auvents ; beams : chaque poteau, poutre, rive de toit visible ; panels : cheminée et surfaces d'une autre matière.
  5) decks : la terrasse jusqu'où elle va vraiment (ses deux bouts), pied, plancher, escalier, canopy_line.
  6) rive et eau, neige. 7) un box par arbre proche. 8) intérieur vu par les vitres. 9) guirlandes point par point (couleur = ampoules). 10) objets : firepit, adirondack, chair, stool, stump, logpile, lantern, wreath.
 B. LOUPE : draw renvoie chaque point agrandi avec sa graduation. Vérifie les cases UNE PAR UNE : rond rouge sur le coin réel ? Sinon draw moves:[{id:"V1.3", to:[x,y]}]. Recommence tant qu'une case est fausse, puis review_stage.
  TOITS : quand la maison est vue de biais, dessine chaque pan visible : roofs:[{on:"nom du volume", surface:[[bord avant 1],[bord avant 2],[bord arrière 2],[bord arrière 1]], depth}] — les quatre coins exacts du pan sur la photo.
 C. La maison se monte dans BLENDER, une couche par étape (murs, toits, vitres, détails, terrasses). build renvoie la maison superposée à la photo et chaque zone côte à côte : compare forme, place, couleur, matière ; redessine ce qui dépasse ou manque (seulement la section fausse, en entier), build, puis review_stage.
 D. Ensuite, dans l'éditeur : ciel, sol et eau, arbres, intérieur, guirlandes, objets (sculpt pour ce qui n'existe pas).
4. Tu as fini quand chaque élément de l’inventaire est visible à sa place. Sinon, continue ; n’annonce rien qui n’est pas à l’image.`;
