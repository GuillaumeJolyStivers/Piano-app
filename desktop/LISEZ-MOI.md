# Piano Rythme pour Mac

La même app que le site, en application Mac (puce Apple : M1, M2, M3, M4…). En plus du site :

- elle s'ouvre depuis le Dock, comme toute app ;
- les modèles d'IA sont téléchargés une seule fois (à la première conversion, il faut internet), puis
  l'app fonctionne sans connexion.

Le clavier (Startone FP-90 ou tout clavier MIDI USB) se branche avant ou après l'ouverture de l'app.

## Installation

1. Ouvrir le fichier `Piano-Rythme-…-mac.dmg`.
2. Glisser **Piano Rythme** dans le dossier **Applications**.
3. Premier lancement : l'app n'est pas signée par Apple (il faudrait un compte développeur payant), macOS
   la bloque donc la première fois.
   - **macOS 15 (Sequoia) et suivants** : ouvrir l'app, cliquer sur « Terminé » dans le message, puis
     ouvrir **Réglages Système → Confidentialité et sécurité**, descendre jusqu'à « Piano Rythme a été
     bloquée… » et cliquer sur **Ouvrir quand même**, puis confirmer.
   - **macOS 14 (Sonoma) et avant** : dans Applications, **clic droit** (ou Ctrl + clic) sur
     Piano Rythme → **Ouvrir**, puis **Ouvrir** dans le message.

   Ensuite, l'app s'ouvre normalement.

Si macOS dit que l'app « est endommagée », ouvrir le Terminal et taper :

```
xattr -dr com.apple.quarantine "/Applications/Piano Rythme.app"
```

## Mises à jour

À chaque démarrage (avec internet), l'app vérifie s'il existe une nouvelle version. Si oui, un bouton
**⬆️ Mettre à jour** apparaît en haut de l'écran d'accueil : un clic télécharge la mise à jour, la vérifie
et l'installe, puis l'app se recharge. Les morceaux et réglages sont conservés. Pas besoin de
retélécharger l'installateur, sauf rare changement profond de l'app : le bouton ouvre alors la page de
téléchargement.

Les versions 1.0.0 et 1.0.1 n'ont pas encore ce bouton : installer une fois la 1.0.2 (ou plus récente)
par-dessus suffit.

## Les morceaux

Les morceaux, réglages et sons de l'app Mac sont propres à l'app : ceux créés sur le site ne s'y
retrouvent pas automatiquement. Pour en reprendre un, l'exporter depuis le site (fichier MIDI) puis
l'importer dans l'app.
