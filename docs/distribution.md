# Distribution et mises à jour

Winterlight se met à jour tout seul : au plus une fois par jour, l'application lit `latest.json`, vérifie la signature de la nouvelle version avec la clé publique de `src-tauri/tauri.conf.json`, puis propose l'installation. Le bouton « Rechercher une mise à jour » force la vérification.

## Où sont les fichiers

- **Code** : `MP329COde/winterlight`, public (minutes GitHub Actions gratuites).
- **Installateurs et `latest.json`** : `MP329COde/winterlight-releases`, public. Dépôt séparé du code : les pages des versions et le site y restent lisibles même si le code redevient privé.
- **Boucles précalculées par la CI** : Release `baked-loops` du dépôt du code. Elles sont embarquées dans les installateurs et ne sont jamais téléchargées par les utilisateurs.

`tauri.conf.json` liste deux adresses, essayées dans cet ordre : le dépôt de distribution, puis le dépôt du code. Si un jour le dépôt du code devient public, il suffit de retirer le secret `RELEASES_TOKEN` : la publication s'y fera directement.

## Mise en place, une seule fois

```sh
# 1. dépôt public de distribution
gh repo create MP329COde/winterlight-releases --public --description "Téléchargements de Winterlight"
# 2. jeton fine-grained : github.com → Settings → Developer settings → Fine-grained tokens
#    dépôt : winterlight-releases seulement ; permission Contents : Read and write
gh secret set RELEASES_TOKEN --repo MP329COde/winterlight
# 3. clé de signature (sans mot de passe)
gh secret set TAURI_SIGNING_PRIVATE_KEY --repo MP329COde/winterlight < ~/.tauri/winterlight.key
```

Option : `gh variable set RELEASES_REPO --body autre/depot` pour publier ailleurs.

## Publier une version

1. Si le rendu a changé, lancer **`npm run bake:local`** (GPU de la machine : ~3 min par boucle ; les boucles sont publiées automatiquement dans la Release `baked-loops`) ou, à défaut, **Actions → Précalcul → Run workflow** et attendre la fin. La publication n'est plus bloquée par un rendu modifié : elle embarque les dernières boucles précalculées et signale celles qui sont périmées (elles seront remplacées à la prochaine mise à jour du précalcul). Les boucles absentes (nouveaux fonds) sont signalées de la même façon ; elle ne refuse que si aucune boucle n'existe ; l'option `strict_baked` du déclenchement manuel exige des boucles à jour.
2. Sur `main`, lancer `npm run release -- 0.3.0`. Avec `--no-push`, la commande prépare le commit et l'étiquette sans pousser.
3. Le workflow **Publication** :
   1. vérifie la version partout, l'étiquette, la clé de signature et les boucles ;
   2. construit les installateurs (macOS universel `.dmg`, Windows `-setup.exe`, Linux `.AppImage`/`.deb`/`.rpm`) ;
   3. signe les archives de mise à jour ;
   4. publie la Release avec `latest.json`.

Les installations existantes voient la nouvelle version dans les 24 heures.

## Limites connues

- **macOS** : sans certificat *Developer ID* ni notarisation Apple, Gatekeeper bloque l'application au premier lancement (clic droit → Ouvrir). Pour l'éviter, ajouter un compte Apple Developer et les secrets `APPLE_CERTIFICATE`, `APPLE_ID`, etc., pris en charge par tauri-action.
- **Windows** : sans certificat de signature de code, SmartScreen affiche un avertissement au premier téléchargement.
- **Linux** : seule l'AppImage se met à jour elle-même. Les `.deb` et `.rpm` passent par le gestionnaire de paquets.

## Suivre un précalcul local

`npm run bake:detached` lance le précalcul en arrière-plan. `npm run bake:watch` ouvre un tableau de bord dans le terminal : progression globale et par boucle, durée moyenne, temps restant estimé, échecs avec la commande pour les relancer. Il ne fait que lire `bake-detached.log` et `bake-detached.status` : `q` ou Ctrl+C le ferme sans toucher au précalcul, et on peut le rouvrir plus tard. `npm run bake:watch -- --once` affiche une seule image (utile dans un script).
