# 🎹 Piano Rythme

Apprendre le piano comme dans un jeu de rythme : les notes tombent, on les joue sur le vrai piano branché en USB.

## Fonctionnalités

- **Piano USB (MIDI)** : détecté automatiquement dans Google Chrome.
- **Mode écoute** : l'app joue tout le morceau seule (notes qui tombent, touches qui s'allument),
  pour l'entendre et le voir avant de s'y mettre.
- **Mode attente** : la musique s'arrête jusqu'à ce que la bonne note soit jouée.
- **Main droite / main gauche / deux mains** : la main non travaillée est jouée par l'app (accompagnement).
- **Vitesse réglable** de 25 % à 150 %.
- **Noms des notes** (Do, Ré, Mi…) sur les notes et sur le clavier, Do central (Do 3) repéré.
- **Clavier 88 touches** : affichage du clavier complet, ou clavier ajusté au morceau avec une
  mini-carte des 88 touches qui montre où se trouve la zone jouée.
- **Repérage avant de jouer** : trouver la note la plus grave puis la plus aiguë du morceau,
  avec des indications « plus à gauche / plus à droite ».
- **Sonorités** : piano à queue (vrais enregistrements), piano électrique, synthé lead,
  synthé nappe, synthé rétro 8-bit et orgue, pour l'accompagnement et, si on le souhaite,
  pour les notes jouées (en baissant le volume du piano).
- **Score, combos, étoiles**, meilleurs résultats sauvegardés.
- **Chansons de départ** du niveau 1 au niveau 4.
- **Import de fichiers MIDI** (séparation automatique des deux mains).
- **Conversion MP3 → pistes jouables**, dans le navigateur, avec l'IA *Basic Pitch* de Spotify,
  suivie d'une analyse musicale : nettoyage des harmoniques et des notes fragmentées,
  tonalité, tempo, premier temps de la mesure, accords, mélodie suivie de façon continue.
  Avant d'enregistrer, on choisit la difficulté (facile / moyen / complet), la transposition
  dans une tonalité facile et la sensibilité, et on écoute le résultat.

## Utilisation

Ouvrir le lien GitHub Pages du projet dans **Google Chrome** (Safari ne gère pas le MIDI), brancher le piano en USB,
accepter la demande d'accès MIDI.

Sans piano, le clavier de l'ordinateur fonctionne pour tester (rangée Q S D F G H J K = Do → Do).

## Développement

```bash
npm install
npm run dev
```

## Feuille de route

- [x] Étape 1 : web app (jeu, MIDI, import MIDI, conversion audio dans le navigateur)
- [ ] Étape 2 : app Mac (Tauri) avec MIDI natif et conversion de qualité supérieure
  (séparation des instruments avec Demucs avant la transcription)

## Crédits

- Échantillons de piano : paquet npm [`tonejs-instrument-piano-mp3`](https://www.npmjs.com/package/tonejs-instrument-piano-mp3) (licence MIT).
- Transcription audio → notes : [Basic Pitch](https://github.com/spotify/basic-pitch-ts) de Spotify (licence Apache 2.0).
