# 🎹 Piano Rythme

[![Ouvrir l'application](https://img.shields.io/badge/%E2%96%B6%20Ouvrir%20l'application-Piano%20Rythme-6c7cff?style=for-the-badge)](https://guillaumejolystivers.github.io/Piano-app/)

Apprendre le piano comme dans un jeu de rythme : les notes tombent, on les joue sur le vrai piano branché en USB.

👉 **https://guillaumejolystivers.github.io/Piano-app/** (à ouvrir dans Google Chrome)

## Fonctionnalités

- **Piano USB (MIDI)** : détecté automatiquement dans Google Chrome.
- **Apprentissage** : 100 cartes en 5 niveaux de 20 (premiers pas, deux mains, se déplacer, accords et
  arpèges, avancé) avec un objectif et un conseil par carte, la progression par niveau et la carte à faire
  ensuite. Exercices avec les doigtés standards (positions à cinq doigts, touches noires, croches et silences,
  passage du pouce, gammes de Do, Sol, Ré, Fa et La mineur, gamme chromatique, renversements, accords mineurs,
  valse, blues, basse d'Alberti, octaves, Hanon) et œuvres du domaine public en versions simplifiées
  (comptines, Ode à la joie, Douce nuit, Amazing Grace, Grieg, Bach, Satie, Beethoven…).
- **Doigtés** : le doigt à utiliser (1 pouce … 5 auriculaire) s'affiche sur les notes et sur la touche à jouer.
- **Mode écoute** : l'app joue tout le morceau seule (notes qui tombent, touches qui s'allument),
  pour l'entendre et le voir avant de s'y mettre.
- **Faire jouer le piano** : le mode écoute et l'accompagnement peuvent être joués par le piano lui-même,
  en lui envoyant les notes en MIDI par le câble USB (avec ses propres sons). Les échos éventuels du
  piano sont ignorés, et toutes les notes sont coupées à la pause ou au retour au menu.
- **Mode attente** : la musique s'arrête jusqu'à ce que la bonne note soit jouée.
- **Main droite / main gauche / deux mains** : la main non travaillée est jouée par l'app (accompagnement).
- **Vitesse réglable** de 25 % à 150 %.
- **Noms des notes** (Do, Ré, Mi…) sur les notes et sur le clavier, Do central (Do 3) repéré.
- **Clavier 88 touches** : affichage du clavier complet, ou clavier ajusté au morceau avec une
  mini-carte des 88 touches qui montre où se trouve la zone jouée.
- **Repérage avant de jouer** : trouver la note la plus grave puis la plus aiguë du morceau,
  avec des indications « plus à gauche / plus à droite ».
- **99 sonorités**, rangées par familles : piano à queue (vrais enregistrements), piano
  électrique, clavecin, guitare acoustique et harpe (cordes pincées par l'algorithme de Karplus-Strong),
  boîte à musique, marimba, cordes d'orchestre, flûte, orgue, cuivres, basse, synthés lead et nappe.
  - **Synthwave & darkwave** : supersaw, cuivres synthé années 80, cordes synthé façon Juno (onde pulse
    qui ondule et chorus stéréo), nappe sombre, pluck d'arpégiateur avec écho, basse synthé analogique,
    cloches FM façon DX7.
  - **Ordinateurs et consoles 80-90** : Commodore 64 (SID), ZX Spectrum / PC speaker (1 bit), Atari ST
    (YM2149, volume par paliers), MSX (table d'onde SCC de Konami), console 8-bit (NES), piano 16-bit
    façon SNES (échantillons courts à 16 kHz, compression par blocs façon BRR, boucle et écho de
    console), Game Boy,
    Amiga (échantillons 8 bits), AdLib / Sound Blaster (FM OPL2 à onde demi-sinus), FM 4 opérateurs
    façon PC-98 (cartes 26K / YM2203 et 86 / YM2608 OPNA).
  - **Banque de sons** (67 sons construits avec le moteur de l'éditeur de sons, `src/factory-sounds.ts`),
    rangés dans les mêmes familles ou dans les leurs : piano électrique FM, Wurlitzer, clavinet, piano
    jouet, orgue jazz à tirettes, orgue d'église, accordéon ; vibraphone, glockenspiel, steel drum,
    kalimba, xylophone, cloches tubulaires ; flûte à bec, clarinette, hautbois, trompette, saxophone,
    violon, violoncelle, pizzicato ; chœurs « aah » et « ooh », voix talkbox ; basses acide, sub, FM,
    wobble, reese, hoover, reverse hardstyle, psytrance, neuro, leads trance, hardstyle (screech), chiptune et sync,
    plucks trance et future bass, stab rave ; kicks zaag (hardstyle), gabber, 808, techno, donk, clap, caisse claire,
    charleston, tom Simmons, montée de bruit blanc ; nappes cristal, chaude,
    glaciale, souffle, drone, balayage ; Atari 2600, Mega Drive, PC Engine, canal triangle NES, canal
    d'onde Game Boy, cordes SNES ; effets (gouttes, boing, ovni, pièce, sirène). Niveaux égalisés.
  Elles servent à l'accompagnement et, si on le souhaite, aux notes jouées (en baissant le volume du piano).
- **Éditeur de sons** (« 🎛 Créer un son », depuis l'accueil, le jeu ou l'éditeur de morceaux) : créer ses
  propres sonorités avec des réglages simples, rangés par familles — **table d'ondes** (morphing entre
  8 ondes, 14 tables : analogique, harmoniques, voix/voyelles, largeur d'impulsion, métallique, numérique,
  balayage, orgue à tirettes, harmoniques impaires, cloche, synchro, growl, résonance, ou
  une onde **dessinée à la souris** ; position, déformation synchro/pliage/courbure, glissement de la
  position à l'attaque et balancement par LFO ; ondes affichées en relief), ondes (forme, octave, épaisseur en
  voix superposées, deuxième onde, sous-octave, souffle), métal (FM), filtre (brillance, résonance,
  ouverture à l'attaque), enveloppe (attaque, déclin, maintien, relâchement), mouvement (vibrato,
  glissement façon laser), effets (chorus, écho, réverbération, son de puce, volume). Treize modèles pour
  démarrer, n'importe quel son de la **banque** comme point de départ, et un bouton « Surprise ! ».
  Le volume monte jusqu'à 400 % pour les sons discrets. On écoute en direct au piano ou sur le clavier à l'écran, avec
  l'onde dessinée en temps réel. Les sons enregistrés apparaissent dans « Mes sons », partout où l'on
  choisit un son (jeu, feuilles, export audio), et sont gardés dans le navigateur. **Export / import** :
  un son ou tous les sons dans un fichier, pour les retrouver sur un autre ordinateur ou les partager
  (réglages vérifiés à l'import, sans doublon).
- **Score, combos, étoiles**, meilleurs résultats sauvegardés.
- **Chansons de départ** du niveau 1 au niveau 4.
- **Éditeur de morceaux** (« piano roll ») : corriger un morceau converti ou en écrire un de zéro.
  Crayon pour ajouter, glisser pour déplacer ou allonger, sélection par cadre, copier/coller/dupliquer,
  annuler/rétablir, tempo et mesure réglables, écoute depuis la tête de lecture (avec métronome),
  saisie au piano note par note, et **enregistrement en jouant** (une mesure de décompte, puis ce qui
  est joué s'écrit en direct, calé sur la grille). **Notes entendues** : un morceau converti garde les
  notes transcrites, affichées en contour ; la touche H (Maj+H vers le bas) remplace la note sélectionnée
  par la note entendue suivante au même instant. **Feuilles** : chaque feuille a son propre son
  (piano à queue, ZX Spectrum, supersaw, batterie…) ; l'une est jouée au clavier dans le jeu (🎹, mains
  droite et gauche), les autres l'accompagnent (pistes du menu des pistes). Les pistes d'un MIDI importé
  deviennent des feuilles modifiables. Les autres feuilles apparaissent en transparence et les accords
  au-dessus, pour écrire dans le contexte ; chaque feuille peut être coupée à l'écoute.
  Outils de correction : octave ±, caler sur la grille, et mesures entières choisies dans la règle
  (insérer, dupliquer, supprimer : l'accompagnement et les accords suivent). Les chansons fournies sont
  modifiées en copie.
- **Accompagnement pour chanter** (depuis un MP3 ou un MIDI) : au lieu de la mélodie, l'app écrit une
  partie de piano à partir des accords détectés, dans l'un des 13 styles (accords tenus, blanches,
  ballade, arpèges main gauche ou droite, pop syncopée 3-3-2, croches rock, triolets soul, basse
  d'Alberti, valse, boum-tchac/stride, bossa nova, reggae). Les accords s'enchaînent en bougeant le moins
  possible ; leurs noms s'affichent en jeu ; la mélodie peut être jouée doucement comme guide.
  Accords reconnus : majeurs, mineurs, septièmes (7, m7, maj7) et sans tierce.
- **Piano libre** (« 🎹 Piano libre ») : jouer sans partition, sur le piano, à la souris ou au doigt sur le clavier
  affiché (88 touches), ou au clavier de l'ordinateur. Son au choix (toutes les sonorités, « Mes sons » compris),
  touches allumées et notes qui montent en couleur, nom des notes et de l'accord joué, pédale de sustain (celle du
  piano ou la barre d'espace), métronome, et **enregistrement** à ouvrir dans l'éditeur pour le retoucher et le garder.
- **Partitions libres** (« 🎼 Partitions libres ») : 742 pièces avec piano du [Mutopia Project](https://www.mutopiaproject.org/)
  (domaine public ou Creative Commons), avec recherche par titre ou compositeur (équivalences français ↔ titres
  d'origine : menuet/minuet, valse/waltz…), filtres de formation (piano seul, chant et piano, quatre mains…), de
  style et de niveau estimé. La pièce choisie s'ouvre dans l'import MIDI (simplification possible), et son crédit
  (compositeur, licence) reste avec le morceau. Les MIDI sont livrés avec l'app (`public/mutopia/`, préparés par
  `tools/mutopia/`).
- **Import de fichiers MIDI intelligent** : chaque piste est analysée (mélodie, basse, doublures,
  accompagnement, batterie) ; seules la mélodie et la basse vont sur le clavier, simplifiées selon la
  difficulté (ou toutes les notes en « Original »), et le reste est joué automatiquement en
  accompagnement. Rôles modifiables piste par piste, tempo exact du fichier, titres japonais décodés.
- **Téléchargement des morceaux** (bouton ⬇ de chaque morceau) : la **partition MIDI**, ou un
  **enregistrement audio** du morceau joué par l'app (son choisi, avec ou sans l'accompagnement et
  les instruments d'origine des pistes MIDI). Trois menus : **codec** (MP3, AAC, Opus, Vorbis, FLAC,
  PCM), **format de fichier** (.mp3, .m4a, .aac, .opus/.ogg, .webm, .flac, .wav, .mka) et **débit**
  (ou précision pour le PCM). Les listes s'adaptent au navigateur : seuls les codecs, formats et
  débits qu'il sait produire sont proposés, avec la taille estimée du fichier. L'enregistrement se
  fait hors ligne, plus vite que le temps réel, sans rien envoyer sur internet.
- **Conversion MP3 → pistes jouables**, dans le navigateur, avec l'IA *Basic Pitch* de Spotify,
  suivie d'une analyse musicale : nettoyage des harmoniques et des notes fragmentées,
  tonalité, tempo (affiné au centième et suivi temps par temps, même quand il varie), premier temps
  de la mesure, accords, mélodie suivie de façon continue.
  Avant d'enregistrer, on choisit la difficulté (facile / moyen / complet), la transposition
  dans une tonalité facile et la sensibilité, et on écoute le résultat.
- **Séparation des instruments** (option « qualité maximale ») : le modèle HTDemucs isole le chant,
  la basse et la batterie avant la détection des notes. La mélodie vient du chant, la main gauche
  de la basse. Le modèle (180 Mo) est téléchargé une fois depuis Hugging Face, vérifié par son
  empreinte SHA-256 puis gardé dans le cache du navigateur. Calcul sur la carte graphique (WebGPU)
  ou, à défaut, sur le processeur.

## Utilisation

Ouvrir [l'application](https://guillaumejolystivers.github.io/Piano-app/) dans **Google Chrome** (Safari ne gère pas le MIDI), brancher le piano en USB,
accepter la demande d'accès MIDI.

Sans piano, le clavier de l'ordinateur fonctionne pour tester (rangée Q S D F G H J K = Do → Do).

## Développement

```bash
npm install
npm run dev
```

## Feuille de route

- [x] Étape 1 : web app (jeu, MIDI, import MIDI, conversion audio dans le navigateur)
- [x] Séparation des instruments (Demucs) dans le navigateur
- [x] Piano 16-bit style console SNES
- [x] Mode écoute joué par le piano lui-même (sortie MIDI) — à confirmer sur le Startone FP-90
- [x] Accompagnement MIDI : menu des pistes, instruments d'origine, batterie
- [x] Conversion MP3 : accords par réseau ChordNet, temps par Beat This!, mélodie chantée par SwiftF0
- [x] Téléchargement des morceaux : MIDI, ou audio avec choix du codec, du format de fichier et du débit
- [ ] **En cours** : affiner la conversion MP3 → morceau jouable (banc d'essai avec les MIDI d'origine ;
  il manque des mélodies chantées de référence, par exemple des fichiers UltraStar)
- [ ] Arrangeur débutant : peu de déplacements de main, refrains arrangés une fois puis réutilisés
- [ ] Conversion en pistes séparées (chant, basse, batterie, autres) avec le menu des pistes, comme un import MIDI
- [x] Claviers avec moins de touches (61, 49, 37, 25…) : modèle reconnu, calibrage, morceaux ramenés sur le clavier
- [ ] Applications de bureau Mac, Windows et Linux (Tauri, MIDI natif) — à la fin, une fois la version web satisfaisante

## Crédits

- Échantillons de piano : paquet npm [`tonejs-instrument-piano-mp3`](https://www.npmjs.com/package/tonejs-instrument-piano-mp3) (licence MIT).
- Transcription audio → notes : [Basic Pitch](https://github.com/spotify/basic-pitch-ts) de Spotify (licence Apache 2.0).
- Séparation des instruments : [HTDemucs](https://github.com/facebookresearch/demucs) de Meta (licence MIT),
  version ONNX et code de pré/post-traitement de [demucs-web](https://github.com/timcsy/demucs-web) (licence MIT),
  exécutés avec [ONNX Runtime Web](https://onnxruntime.ai) (licence MIT).
- Accords : réseau ChordNet de [ChordMini](https://github.com/ptnghia-j/ChordMini) (licence MIT),
  export ONNX de [musetric/chordmini-onnx](https://huggingface.co/musetric/chordmini-onnx).
- Temps et mesures : [Beat This!](https://github.com/CPJKU/beat_this) de l'Institut de perception
  computationnelle de la JKU Linz (licence MIT), export ONNX de
  [openmirlab/beat-this-onnx](https://huggingface.co/openmirlab/beat-this-onnx) ; filtres mel de
  [musetric/beat-this-onnx](https://huggingface.co/musetric/beat-this-onnx).
- Encodage et mise en fichier audio : [Mediabunny](https://mediabunny.dev) (licence MPL-2.0), avec ses
  extensions [`@mediabunny/mp3-encoder`](https://www.npmjs.com/package/@mediabunny/mp3-encoder) (LAME)
  et [`@mediabunny/flac-encoder`](https://www.npmjs.com/package/@mediabunny/flac-encoder) (libFLAC),
  chargées seulement au moment d'un export audio. Les autres codecs (Opus, AAC…) sont ceux du
  navigateur (WebCodecs).
- Partitions libres : [Mutopia Project](https://www.mutopiaproject.org/) et ses contributeurs (domaine public,
  CC BY, CC BY-SA ; crédit de chaque pièce affiché avec le morceau).
- Isolation fine du chant (mode séparation, avec carte graphique) : Kim_Vocal_2 de KimberleyJensen, distribué avec
  [Ultimate Vocal Remover](https://github.com/Anjok07/ultimatevocalremovergui) (Anjok07, aufr33 ; licence MIT), copie
  ONNX [aaatmy/uvr-mdx-net-onnx](https://huggingface.co/aaatmy/uvr-mdx-net-onnx).
- Transcription du chant en notes (mode séparation) : [GAME](https://github.com/openvpi/GAME) d'OpenVPI
  (code MIT ; poids de la version 1.0.0 « small » sous licence CC BY-NC-SA 4.0, usage non commercial), copie
  ONNX [bdsqlsz/GAME-1.0-small-ONNX](https://huggingface.co/bdsqlsz/GAME-1.0-small-ONNX).
- Suivi de la voix chantée : [SwiftF0](https://pypi.org/project/swift-f0/) de Lars Nieradzik (licence MIT). Sert de repli si GAME est indisponible.
