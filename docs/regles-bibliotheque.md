# Bibliothèque partagée : règles et examen

La bibliothèque partagée (`MP329COde/winterlight-library` par défaut) réunit les créations
proposées par les personnes qui utilisent l’éditeur. **Rien n’y est publié automatiquement** :
chaque proposition est contrôlée par l’outil, puis examinée et acceptée à la main.

## Règles (version 2026-12)

En proposant une création, la personne coche et accepte chacune de ces règles :

1. La création est entièrement son œuvre, ou n’utilise que des éléments sous licence libre compatible dont elle cite la source.
2. Elle ne reprend aucune marque, logo, personnage, œuvre, musique ou modèle 3D protégé, ni l’apparence d’une personne réelle.
3. Elle ne contient aucune donnée personnelle (nom complet, adresse, téléphone, e-mail, photo d’une personne).
4. Elle ne contient rien de violent, haineux, sexuel, discriminatoire, illégal ou destiné à tromper.
5. Elle accepte la publication sous la licence choisie, l’examen avant publication, le refus ou le retrait à tout moment sans justification.
6. Le dépôt de la bibliothèque n’est pas responsable de la création : en cas de réclamation, elle est retirée et son auteur reste seul responsable de son contenu.

Licences proposées : **CC-BY-4.0** (réutilisation libre en citant l’auteur) ou **CC0-1.0** (domaine public).
La licence et la version des règles acceptées sont enregistrées dans l’inventaire de l’archive
(`winterlight-item.json`) et dans le ticket de proposition.

## Contrôles automatiques

À la proposition, puis de nouveau à l’acceptation (`tools/library-rules.mjs`) :

- règles acceptées (version courante) et licence choisie ;
- types de fichiers admis seulement (scène JSON, modèles glTF/GLB, images, vidéo de la boucle) ;
- tailles : archive ≤ 200 Mio, fichier ≤ 60 Mio, 120 fichiers au plus ;
- modèles glTF : aucune ressource externe (http, chemin absolu ou remontant), extensions connues seulement ;
- nom, auteur et notes : longueur, aucun lien, e-mail ou téléphone, ni terme ou marque refusés ;
- intégrité : empreinte sha256 de l’archive (celle du ticket) et de chaque fichier.

Ce qui ne peut pas être jugé par un programme (images, formes, ressemblance avec une œuvre)
fait l’objet d’une liste de vérification dans le ticket.

## Proposer (personne qui crée)

Dans l’application : **Bibliothèque → Mes créations → Proposer** (ou le bouton **Proposer** de l’éditeur),
pour une scène, un modèle de sapin ou un décor. L’application crée l’archive (25 Mo au plus) dans
Téléchargements et ouvre un ticket pré-rempli, auquel il faut la joindre. Pour signaler une création,
le bouton **Signaler** ouvre de même un ticket.

Dans l’éditeur : ouvrir le fond personnalisé, désélectionner (Échap), section **Partager** →
**Proposer à la bibliothèque…**, cocher les règles, choisir la licence. En ligne de commande :

```sh
node tools/library.mjs rules
node tools/library.mjs propose <scène> --license CC-BY-4.0 --accept-rules --notes "Quelques mots"
```

La création est publiée dans **votre** bibliothèque (`<vous>/winterlight-library`), puis un ticket
est ouvert dans la bibliothèque partagée. GitHub vous notifie de la décision.

## Examiner (personne qui gère la bibliothèque)

Une proposition envoyée **depuis l’application** (archive jointe au ticket) s’examine avec le workflow
décrit dans [bibliotheque.md](bibliotheque.md#validation-dune-proposition) : les commandes `accept` et `install`
ci-dessous ne concernent que les propositions faites avec les outils du code source. Sans le workflow,
l’archive téléchargée se contrôle avec `node tools/library-review.mjs check <archive>`.

```sh
node tools/library.mjs proposals                 # propositions en attente
node tools/library.mjs accept <n° de ticket>     # vérifie de nouveau tout, puis publie et ferme le ticket
node tools/library.mjs reject <n°> --reason "…"  # refuse et ferme le ticket
node tools/library.mjs remove <étiquette>        # retire une création publiée (réclamation)
```

Avant d’accepter : installer la proposition chez soi (`node tools/library.mjs install <étiquette>
--repo <auteur>/winterlight-library`), regarder la boucle en entier et chaque modèle importé.

Conseils pour le dépôt partagé : activer les tickets, n’autoriser que vous en écriture (les
propositions passent par les tickets, jamais par des envois directs), et ajouter un fichier
`LICENSE` et ce document dans le dépôt.

Autre dépôt partagé : option `--shared propriétaire/dépôt`, variable `WINTERLIGHT_SHARED_LIBRARY`
ou `.winterlight/library.json` → `{ "shared": "propriétaire/dépôt" }`.
