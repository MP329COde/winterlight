# Partager une création par fichier

Une création (scène, modèle de sapin ou décor) se transmet de la main à la main, dans un fichier.
Aucun compte n’est nécessaire et Winterlight ne met rien en ligne.

## Exporter

Dans l’application : **Bibliothèque → Mes créations → Exporter**. Le fichier
`<nom>.winterlight.tar.gz` est créé dans le dossier Téléchargements. Envoyez-le comme vous voulez
(message, e-mail, clé USB).

Il contient la scène, les modèles 3D, sapins et décors personnalisés qu’elle utilise, sa boucle
précalculée si elle existe, et un inventaire `winterlight-item.json` (nom, auteur, licence, date,
création d’origine le cas échéant, empreinte sha256 de chaque fichier).

## Importer

**Bibliothèque → Importer un fichier**. Chaque fichier est vérifié par son empreinte avant d’être
installé. N’importez que des fichiers de personnes de confiance.

Une création reçue ne remplace jamais une autre portant le même nom : elle est ajoutée à côté, sauf
s’il s’agit d’une nouvelle version de la même (même auteur). Une copie ainsi renommée s’affiche en
temps réel, sans sa boucle vidéo.

## Licence et réutilisation

À l’export, la personne choisit **CC-BY-4.0** (modification et rediffusion libres en citant
l’auteur) ou **CC0-1.0** (domaine public). Un remix garde le nom de la création d’origine.

## Bibliothèques de modèles

Les bibliothèques `.wlpack` de l’atelier 3D se partagent de la même façon : **Exporter**, puis
**Importer (.wlpack)**, ou `node tools/model-packs.mjs export <id>` et `import <fichier>`.
