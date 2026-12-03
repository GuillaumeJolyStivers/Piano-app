# Banc d'essai de Piano Rythme

Outils pour mesurer la conversion audio → morceau jouable et vérifier l'interface. Ils ne font pas
partie de l'app publiée.

**Les morceaux de test (MP3, MIDI, UltraStar) et tout ce qui en est tiré restent en local** dans
`tools/bench/data/`, que git ignore. Ne jamais les ajouter au dépôt.

## Dossier de données (`tools/bench/data/`, local)

```
data/
  audio/<nom>.wav                 enregistrement (WAV 16 bits stéréo 44,1 kHz, par ex. les 150 premières secondes)
  audio/<nom>.bp.json             notes de Basic Pitch (data-prep/dump.cjs)
  audio/<nom>.sep.json            notes après séparation des instruments (data-prep/sepdump.cjs)
  audio/<nom>.{vocals,bass,other}.f32   pistes séparées (data-prep/stemdump.cjs)
  audio/<nom>.voicetrack.f32      hauteur de la voix, SwiftF0 (data-prep/voicetrack.py)
  audio/<nom>.chordnet.f32        sorties du réseau d'accords (data-prep/chordnet.py)
  audio/<nom>.beatthis.json       sorties du réseau de temps (data-prep/beats.py)
  th06/, sky/, ymca/, funky/      MIDI d'origine des morceaux (références)
  ultrastar/<nom>.txt             mélodie chantée de référence (fichiers UltraStar)
  models/                         modèles pour les scripts Python et la séparation (HTDemucs, ChordNet, Beat This!)
```

La liste des morceaux et de leurs pistes de référence est en tête de `conversion/bench.mjs`.

## Mesurer la conversion

```bash
npm run bench                       # tous les morceaux, avec et sans séparation (modes A et B)
npm run bench -- tea,sky B          # morceaux et mode choisis
PLAY=1 npm run bench -- tea,sky B   # + jouabilité et fidélité de la mélodie par niveau (facile, moyen, complet)
```

Mesures : tempo, temps et premiers temps (F-mesure), accords (majeur/mineur et fondamentale),
mélodie (part du temps où la main droite joue la bonne note ; débuts de notes), basse, et avec
`PLAY=1` : attaques par seconde, changements de position de main et sauts par minute, étendue,
rythmes hors croches, syncopes, touches noires.

Réglages à essayer sans toucher au code (variables d'environnement, `clé=valeur;clé=valeur`) :
`ASET` (arrangeur), `RSET` (passages répétés), `CNSET` (accords ChordNet), `CHSET` (ancien détecteur d'accords), `BEATSET`,
`TSET` (tempo), `BSET` (basse), `VSET` (découpage de la voix), `CLSET` (nettoyage des notes brutes),
`MSET` (choix de la mélodie). Désactiver un modèle : `NOBT=1`, `NOCN=1`, `NOVOICE=1`.

Diagnostics : `MELDBG=1` (pertes de mélodie à chaque étape du nettoyage, causes des notes manquées),
`PITCHDBG=1`, `MISSDBG=1` (avec `PLAY=1`), `INSTDBG=1` (mode M). Mode `M` : transcription par
MuScriptor au lieu de Basic Pitch (`data-prep/muscriptor.py`, `MSC=small|medium`).

Balayer plusieurs réglages (banc déjà construit par `npm run -s bench:build`) :

```bash
node tools/bench/conversion/sweep.mjs tea:A,sky:B,ymca:B '' 'MSET=top=0.3' 'MSET=ampW=0.6;top=0.5'
```

## Préparer les données d'un morceau

Serveur de développement sur le port 4175 (`npx vite --port 4175`). Si un fichier source de l'app est
modifié pendant un calcul, Vite recharge la page : les scripts le détectent et relancent le calcul
(`data-prep/run-page.cjs`, 3 essais). Puis :

```bash
node tools/bench/data-prep/dump.cjs tools/bench/data <nom>        # Basic Pitch
python3 tools/bench/data-prep/cors_server.py tools/bench/data/model &   # sert le modèle HTDemucs (port 4176)
node tools/bench/data-prep/sepdump.cjs tools/bench/data <nom>     # séparation + Basic Pitch
node tools/bench/data-prep/stemdump.cjs tools/bench/data <nom>    # pistes séparées
python3 tools/bench/data-prep/voicetrack.py tools/bench/data <nom>
python3 tools/bench/data-prep/chordnet.py tools/bench/data <nom>
python3 tools/bench/data-prep/beats.py tools/bench/data <nom>
```

Les scripts Python demandent `numpy`, `librosa`, `onnxruntime` et `swift-f0`.

## Tests de l'interface

Version construite servie sur le port 4174 (`npm run build && npx vite preview --port 4174`), puis
par exemple :

```bash
node tools/bench/ui/demo.cjs tools/bench/data
```

Les tests de l'interface utilisent Playwright (`NODE_PATH=$(npm root -g)` s'il est installé globalement).

`demo`, `editor`, `lessons-ui`, `kb`, `kb3`, `fullkb`, `controls`, `export-all`, `sounds` (chaque sonorité exportée : niveau, saturation, timbre), `sound-editor` (éditeur de sons : modèles, Mes sons, jeu, feuilles, export), `wavetable` (table d'ondes : timbre qui bouge, onde dessinée, export), `sound-files` (export et import de sons, fichiers invalides), `live-level` (niveau en direct pendant l'écoute, sonorité par sonorité) n'utilisent que les
morceaux fournis avec l'app ; `midi-ui`, `tracks`, `conv2`, `accomp-ui`, `midi-acc-ui` ont besoin des
fichiers du dossier de données.
