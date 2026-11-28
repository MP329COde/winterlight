Choix d'une couleur de lumière (guirlande, bougie, éclairage) : pastilles prédéfinies issues des `glow-*` et champ hexadécimal.

**Props** : `label`, `swatches` (`[{name,value}]`, défaut : les six `glow-*`), `value` / `defaultValue`, `onChange(hex)`, `disabled`. Chaque pastille a un nom accessible ; la sélection est signalée par un double anneau, pas par la seule teinte.

**À éviter** : proposer des couleurs d'interface ; ce composant ne règle que des couleurs de scène.
