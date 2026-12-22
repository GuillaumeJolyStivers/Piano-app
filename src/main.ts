import './style.css';
import { Game, type GameResult, type HudState } from './game';
import { InputManager } from './input';
import { buildMidiSong, guessRoles, parseMidiFile, type MidiDifficulty, type ParsedMidi, type TrackRole } from './midi-import';
import { BUILTIN_SONGS } from './songs';
import { LESSONS, LEVELS, type Lesson } from './lessons';
import { loadBest, loadCustomSounds, loadMuted, loadSettings, loadUserSongs, saveBest, saveMuted, saveSettings, saveUserSongs } from './storage';
import { allSounds, setCustomSounds, soundExists, Synth, type SoundId } from './synth';
import { SoundEditor } from './sound-editor';
import { AppOutput } from './output';
import { ACCOMP_STYLES, type AccompStyle } from './accomp';
import { conversionEnded, conversionStarted, releaseModels } from './models';
import { Editor } from './editor';
import { downloadMidi } from './midi-export';
import { guessKeys, pickDevice, KEY_COUNTS, lowestFor } from './keyboards';
import type { Settings, Song } from './types';
import type { Difficulty } from './arrange';
import { initMutopia, mutopiaCredit } from './mutopia';
import { FreePlay } from './free';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const input = new InputManager();
const synth = new Synth();
let settings: Settings = loadSettings();
// sons créés dans l'éditeur de sons : connus du synthé dès le départ
setCustomSounds(loadCustomSounds());
if (!soundExists(settings.sound)) settings.sound = 'grand';
synth.setSound(settings.sound);
const appOut = new AppOutput(synth, input);
appOut.usePiano = settings.pianoOut;
window.addEventListener('pagehide', () => appOut.allOff());
synth.onLoadState = (state, pct) => {
  const el = $('sound-state');
  el.textContent =
    state === 'loading' ? `chargement ${Math.round(pct * 100)} %` : state === 'error' ? 'échec du chargement' : '';
};
let userSongs: Song[] = loadUserSongs();
let game: Game | null = null;
let current: Song | null = null;

// ---------------- Statut MIDI ----------------

input.onStatus((s) => {
  const el = $('midi-status');
  el.classList.remove('ok', 'warn');
  if (!s.supported) {
    el.textContent = '⚠️ Ouvre cette page dans Google Chrome pour connecter le piano';
    el.classList.add('warn');
  } else if (s.error) {
    el.textContent = '⚠️ ' + s.error;
    el.classList.add('warn');
  } else if (s.devices.length) {
    el.textContent = '🟢 Piano connecté : ' + s.devices.join(', ');
    el.classList.add('ok');
  } else {
    el.textContent = '🔌 Aucun piano détecté : branche le câble USB';
    el.classList.add('warn');
  }
});
input.onStatus((s) => {
  const box = document.getElementById('opt-pianoout') as HTMLInputElement | null;
  if (!box) return;
  box.disabled = !s.outputs.length;
  box.parentElement!.title = s.outputs.length
    ? `Le mode écoute et l'accompagnement sont joués par le piano (${s.outputs[0]}) avec ses propres sons`
    : 'Branche le piano en USB pour pouvoir le faire jouer';
});
// piano branché pendant le piano libre (ou reconnu après son ouverture) : c'est lui qui fait le son,
// celui de l'app (en retard sur le sien) est coupé
{
  let had = 0;
  input.onStatus((s) => {
    if (s.devices.length && !had && screenNow === 'free') $<HTMLInputElement>('free-appsound').checked = false;
    had = s.devices.length;
  });
}
// clavier branché ou débranché : la liste « Clavier » indique le modèle reconnu
input.onStatus(() => queueMicrotask(() => {
  renderKeysSelect();
}));
void input.init();

// ---------------- Mises à jour (app Mac et Windows) ----------------

interface UpdateState {
  status: 'idle' | 'checking' | 'uptodate' | 'available' | 'manual' | 'downloading' | 'installing' | 'installed' | 'failed' | 'error';
  version: string;
  latest?: string;
  progress?: number;
  error?: string;
}
interface PianoApp {
  updateState(): Promise<UpdateState>;
  onUpdate(fn: (s: UpdateState) => void): () => void;
  checkUpdate(): Promise<UpdateState>;
  installUpdate(): Promise<boolean>;
}
// l'app Mac ou Windows expose ce pont ; le site ne l'a pas (il est toujours à jour)
const pianoApp = (window as unknown as { pianoApp?: PianoApp }).pianoApp;
if (pianoApp) {
  const btn = $<HTMLButtonElement>('app-update');
  const show = (s: UpdateState) => {
    btn.title = `Version installée : ${s.version}`;
    let text = '';
    if (s.status === 'available') text = `⬆️ Mettre à jour (version ${s.latest})`;
    else if (s.status === 'manual') text = `⬆️ Nouvelle version ${s.latest} : télécharger`;
    else if (s.status === 'downloading') text = `Téléchargement de la mise à jour… ${Math.round((s.progress ?? 0) * 100)} %`;
    else if (s.status === 'installing') text = 'Installation de la mise à jour…';
    else if (s.status === 'failed') text = '⚠️ Mise à jour impossible : réessayer';
    btn.textContent = text;
    btn.classList.toggle('hidden', !text);
    btn.disabled = s.status === 'downloading' || s.status === 'installing';
    if (s.status === 'failed') btn.title = `La mise à jour a échoué (${s.error ?? 'erreur inconnue'}). Clique pour réessayer.`;
  };
  pianoApp.onUpdate(show);
  void pianoApp.updateState().then(show);
  btn.addEventListener('click', async () => {
    const s = await pianoApp.updateState();
    if (s.status === 'failed') {
      show(await pianoApp.checkUpdate());
      return;
    }
    // la fenêtre se recharge sur la nouvelle version une fois installée
    await pianoApp.installUpdate();
  });
}

// ---------------- Bibliothèque ----------------

function bestKey(song: Song) {
  return `${song.id}:${settings.hands}`;
}

function songCard(song: Song, removable: boolean): HTMLElement {
  const best = loadBest();
  const stars = Math.max(
    best[`${song.id}:R`]?.stars ?? 0,
    best[`${song.id}:L`]?.stars ?? 0,
    best[`${song.id}:both`]?.stars ?? 0,
  );
  const hands = new Set(song.notes.map((n) => n.hand));
  const handsLabel = hands.size === 2 ? 'Deux mains' : hands.has('L') ? 'Main gauche' : 'Main droite';
  const duration = song.notes.length ? song.notes[song.notes.length - 1].time : 0;

  const card = document.createElement('button');
  card.className = 'song-card';
  card.innerHTML = `
    <div class="lvl lvl-${song.level}">Niveau ${song.level}</div>
    <div class="song-title"></div>
    <div class="song-sub"></div>
    <div class="song-meta">${handsLabel} · ${fmtTime(duration)} · ${song.notes.length} notes</div>
    <div class="song-stars">${'★'.repeat(stars)}<span>${'★'.repeat(3 - stars)}</span></div>`;
  card.querySelector('.song-title')!.textContent = song.title;
  card.querySelector('.song-sub')!.textContent = song.subtitle ?? '';
  card.addEventListener('click', () => openGame(song));

  const edit = document.createElement('span');
  edit.className = 'edit' + (removable ? '' : ' alone');
  edit.title = removable ? 'Modifier' : 'Modifier (une copie sera créée)';
  edit.textContent = '✏️';
  edit.addEventListener('click', (e) => {
    e.stopPropagation();
    openEditor(song);
  });
  card.appendChild(edit);

  const dl = document.createElement('span');
  dl.className = 'dl' + (removable ? '' : ' alone');
  dl.title = 'Télécharger (partition MIDI ou enregistrement audio)';
  dl.textContent = '⬇';
  dl.addEventListener('click', (e) => {
    e.stopPropagation();
    openExport(song);
  });
  card.appendChild(dl);

  if (removable) {
    const del = document.createElement('span');
    del.className = 'del';
    del.title = 'Supprimer';
    del.textContent = '✕';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!confirm(`Supprimer « ${song.title} » ?`)) return;
      userSongs = userSongs.filter((s) => s.id !== song.id);
      saveUserSongs(userSongs);
      renderLibrary();
    });
    card.appendChild(del);
  }
  return card;
}

/** Meilleures étoiles obtenues sur un morceau, toutes mains confondues */
function bestStars(song: Song): number {
  const best = loadBest();
  return Math.max(best[`${song.id}:R`]?.stars ?? 0, best[`${song.id}:L`]?.stars ?? 0, best[`${song.id}:both`]?.stars ?? 0);
}

function lessonCard(l: Lesson, isNext: boolean): HTMLElement {
  const stars = bestStars(l);
  const hands = new Set(l.notes.map((n) => n.hand));
  const handsLabel = hands.size === 2 ? 'Deux mains' : hands.has('L') ? 'Main gauche' : 'Main droite';
  const card = document.createElement('button');
  card.className = 'song-card lesson-card' + (isNext ? ' next' : '');
  card.innerHTML = `
    <div class="lnum"></div>
    ${isNext ? '<div class="next-badge">À faire ensuite</div>' : ''}
    <div class="song-title"></div>
    <div class="song-sub"></div>
    <div class="song-meta"></div>
    <div class="song-stars">${'★'.repeat(stars)}<span>${'★'.repeat(3 - stars)}</span></div>`;
  card.querySelector('.lnum')!.textContent = `${l.lesson.level}.${l.lesson.order}`;
  card.querySelector('.song-title')!.textContent = l.title;
  card.querySelector('.song-sub')!.textContent = l.lesson.goal;
  card.querySelector('.song-meta')!.textContent = handsLabel;
  card.addEventListener('click', () => openGame(l));
  return card;
}

function renderLessons() {
  const root = $('lessons');
  root.replaceChildren();
  let openDone = false;
  for (const lv of LEVELS) {
    const list = LESSONS.filter((l) => l.lesson.level === lv.id).sort((a, b) => a.lesson.order - b.lesson.order);
    const done = list.filter((l) => bestStars(l) > 0).length;
    const next = list.find((l) => bestStars(l) === 0);
    const det = document.createElement('details');
    det.className = 'level';
    // on ouvre le premier niveau pas encore terminé
    if (!openDone && done < list.length) {
      det.open = true;
      openDone = true;
    }
    const sum = document.createElement('summary');
    sum.innerHTML = `
      <div class="level-title"><span>Niveau ${lv.id}</span></div>
      <div class="level-desc"></div>
      <div class="level-progress"><div class="lp-txt"></div><div class="progress"><div></div></div></div>`;
    sum.querySelector('.level-title')!.append(lv.title);
    sum.querySelector('.level-desc')!.textContent = lv.desc;
    sum.querySelector('.lp-txt')!.textContent = done === list.length ? '✓ Niveau terminé' : `${done} / ${list.length} réussies`;
    (sum.querySelector('.progress > div') as HTMLElement).style.width = `${(done / list.length) * 100}%`;
    const grid = document.createElement('div');
    grid.className = 'grid';
    grid.append(...list.map((l) => lessonCard(l, l === next)));
    det.append(sum, grid);
    root.append(det);
  }
}

function renderLibrary() {
  renderLessons();
  const b = $('builtin-list');
  b.replaceChildren(...BUILTIN_SONGS.map((s) => songCard(s, false)));
  const u = $('user-list');
  // première tuile : créer un morceau (ouvre directement l'éditeur)
  const create = document.createElement('button');
  create.className = 'song-card create-card';
  create.innerHTML = '<div class="create-icon">✏️</div><div class="song-title">Créer un morceau</div><div class="song-sub">Ouvre directement l\'éditeur, partition vide</div>';
  create.addEventListener('click', () => openEditor(null));
  u.replaceChildren(create, ...userSongs.map((s) => songCard(s, true)));
  $('user-empty').classList.toggle('hidden', userSongs.length > 0);
}

function addUserSong(song: Song) {
  userSongs = [song, ...userSongs];
  if (!saveUserSongs(userSongs)) toast("Le morceau est chargé mais n'a pas pu être sauvegardé (espace plein ?)");
  renderLibrary();
}

function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.round(s % 60)).padStart(2, '0')}`;
}

function toast(msg: string) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout((t as any)._h);
  (t as any)._h = setTimeout(() => t.classList.add('hidden'), 4000);
}

// ---------------- Import MIDI ----------------

// ---------------- Import MIDI ----------------

const midiDialog = $<HTMLDialogElement>('midi-dialog');
let midiParsed: ParsedMidi | null = null;
let midiRoles = new Map<number, TrackRole>();
let midiSong: Song | null = null;
const ROLE_LABELS: [TrackRole, string][] = [
  ['R', 'Main droite (mélodie)'],
  ['L', 'Main gauche (basse)'],
  ['both', 'Deux mains (selon la hauteur)'],
  ['acc', 'Accompagnement automatique'],
  ['off', 'Ignorer'],
];
const FR_NOTES = ['Do', 'Do#', 'Ré', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
const noteLabel = (m: number) => `${FR_NOTES[m % 12]}${Math.floor(m / 12) - 2}`;

function renderMidiTracks() {
  const p = midiParsed!;
  const root = $('midi-tracks');
  root.replaceChildren(
    ...p.tracks.map((t) => {
      const row = document.createElement('div');
      const role = midiRoles.get(t.id) ?? 'acc';
      row.className = `midi-track ${role === 'R' ? 'r' : role === 'L' ? 'l' : role}`;
      const name = document.createElement('div');
      name.className = 'mt-name';
      name.textContent = t.label;
      const meta = document.createElement('div');
      meta.className = 'mt-meta';
      meta.textContent = t.percussion
        ? `${t.notes.length} coups (jouée par l'app avec l'accompagnement)`
        : `${t.notes.length} notes · ${noteLabel(t.lo)} à ${noteLabel(t.hi)}` + (t.doubleOf !== undefined ? ' · double une autre piste' : '');
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', `Rôle de ${t.label}`);
      for (const [v, l] of ROLE_LABELS) {
        if (t.percussion && v !== 'off' && v !== 'acc') continue;
        const o = document.createElement('option');
        o.value = v;
        o.textContent = l;
        sel.append(o);
      }
      sel.value = role;
      sel.addEventListener('change', () => {
        midiRoles.set(t.id, sel.value as TrackRole);
        renderMidiTracks();
        refreshMidi();
      });
      row.append(name, meta, sel);
      return row;
    }),
  );
}

let midiKind: 'melody' | 'accomp' = 'melody';
{
  const sel = $<HTMLSelectElement>('midi-accomp-style');
  sel.innerHTML = ACCOMP_STYLES.map((s) => `<option value="${s.id}">${s.label} — ${s.level}</option>`).join('');
  sel.value = 'ballad';
  const desc = () => { $('midi-accomp-desc').textContent = ACCOMP_STYLES.find((s) => s.id === sel.value)?.desc ?? ''; };
  desc();
  sel.addEventListener('change', () => { desc(); refreshMidi(); });
  $('midi-accomp-guide').addEventListener('change', () => refreshMidi());
  document.querySelectorAll<HTMLButtonElement>('#midi-kind button').forEach((b) =>
    b.addEventListener('click', () => {
      midiKind = b.dataset.kind as 'melody' | 'accomp';
      document.querySelectorAll('#midi-kind button').forEach((x) => x.classList.toggle('on', x === b));
      $('midi-accomp-options').classList.toggle('hidden', midiKind !== 'accomp');
      $('midi-diff').classList.toggle('hidden', midiKind === 'accomp');
      $('midi-tracks-help').textContent =
        midiKind === 'accomp'
          ? "Les accords sont lus dans tous les instruments gardés. La ou les pistes « main droite » servent de mélodie guide."
          : "Choisis ce que joue chaque instrument. Seules les mains apparaissent sur le clavier : l'accompagnement est joué automatiquement par l'app, pour que le morceau sonne complet.";
      refreshMidi();
    }),
  );
}

function refreshMidi() {
  if (!midiParsed) return;
  stopPreview();
  const diff = (document.querySelector('input[name="mdiff"]:checked') as HTMLInputElement).value as MidiDifficulty;
  const title = $<HTMLInputElement>('midi-title').value.trim() || midiParsed.title;
  const accomp =
    midiKind === 'accomp'
      ? { style: $<HTMLSelectElement>('midi-accomp-style').value as AccompStyle, guide: $<HTMLInputElement>('midi-accomp-guide').checked }
      : undefined;
  try {
    const r = buildMidiSong(midiParsed, midiRoles, diff, $<HTMLInputElement>('midi-easykey').checked, title, accomp);
    midiSong = r.song;
    const rh = r.song.notes.filter((n) => n.hand === 'R').length;
    const lh = r.playable - rh;
    $('midi-info').textContent =
      `Sur le clavier : ${r.playable} notes (main droite ${rh}, main gauche ${lh}) · niveau ${r.song.level}` +
      (r.song.chords?.length ? ` · ${r.song.chords.length} accords affichés` : '') +
      (r.backing ? (midiKind === 'accomp' ? ` · mélodie guide : ${r.backing} notes` : ` · accompagnement joué automatiquement : ${r.backing} notes`) : '');
    $('midi-error').classList.add('hidden');
  } catch (err) {
    midiSong = null;
    $('midi-info').textContent = '';
    $('midi-error').textContent = (err as Error).message;
    $('midi-error').classList.remove('hidden');
  }
}

/** Crédit de la pièce importée (catalogue Mutopia : auteur et licence, à garder avec le morceau) */
let midiCredit: string | null = null;

$<HTMLInputElement>('midi-file').addEventListener('change', async (e) => {
  const inp = e.target as HTMLInputElement;
  const file = inp.files?.[0];
  inp.value = '';
  if (!file) return;
  midiCredit = null;
  await openMidiImport(file);
});

initMutopia((file, piece) => {
  midiCredit = mutopiaCredit(piece);
  void openMidiImport(file, piece.t);
}, toast);

/** Fenêtre d'import d'un fichier MIDI (choisi sur l'ordinateur ou dans le catalogue) */
async function openMidiImport(file: File, title?: string) {
  try {
    midiParsed = await parseMidiFile(file);
  } catch (err) {
    toast((err as Error).message || 'Fichier MIDI illisible.');
    return;
  }
  const p = midiParsed;
  midiRoles = guessRoles(p);
  $('midi-file-name').textContent = midiCredit ?? file.name;
  $<HTMLInputElement>('midi-title').value = title ?? p.title;
  const sum = $('midi-summary');
  sum.replaceChildren();
  const pitched = p.tracks.filter((t) => !t.percussion).length;
  for (const [label, value] of [
    ['Tempo', `${p.bpm} BPM`],
    ['Mesure', `${p.beatsPerBar} temps`],
    ['Durée', fmtTime(p.duration)],
    ['Instruments', `${pitched}${p.tracks.length > pitched ? ' + batterie' : ''}`],
  ]) {
    const d = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = value;
    const sp = document.createElement('span');
    sp.textContent = label;
    d.append(b, sp);
    sum.append(d);
  }
  (document.querySelector(`input[name="mdiff"][value="${p.pianoScore ? 'original' : 'medium'}"]`) as HTMLInputElement).checked = true;
  $<HTMLInputElement>('midi-easykey').checked = !p.pianoScore;
  renderMidiTracks();
  refreshMidi();
  midiDialog.showModal();
}
document.querySelectorAll<HTMLInputElement>('input[name="mdiff"]').forEach((r) => r.addEventListener('change', refreshMidi));
$('midi-easykey').addEventListener('change', refreshMidi);
$('midi-cancel').addEventListener('click', () => {
  stopPreview();
  midiDialog.close();
});
midiDialog.addEventListener('close', () => {
  stopPreview();
  midiParsed = null;
  midiSong = null;
});
$('midi-listen').addEventListener('click', () => {
  if (previewTimers.length) return stopPreview();
  if (!midiSong) return;
  playPreview(midiSong, 'midi-listen');
});
$('midi-form').addEventListener('submit', (e) => {
  e.preventDefault();
  refreshMidi();
  if (!midiSong) return;
  addUserSong({
    ...midiSong,
    title: $<HTMLInputElement>('midi-title').value.trim() || midiSong.title,
    ...(midiCredit ? { subtitle: `${midiCredit} · ${midiSong.subtitle}` } : {}),
  });
  toast(`« ${midiSong.title} » ajouté !`);
  midiDialog.close();
});

// ---------------- Conversion audio ----------------

const dialog = $<HTMLDialogElement>('convert-dialog');
let pendingAudio: File | null = null;
let converting = false;
let analysisResult: import('./convert').AudioAnalysis | null = null;
let previewSong: Song | null = null;
const previewTimers: number[] = [];

function loadSeparatePref(): boolean {
  // cochée par défaut : pour une chanson, la séparation divise les corrections par 2 à 3 (banc de test) ;
  // on garde le choix de l'utilisateur s'il l'a décochée
  try { return localStorage.getItem('pr.separate.v2') !== '0'; } catch { return true; }
}
function saveSeparatePref(v: boolean) {
  try { localStorage.setItem('pr.separate.v2', v ? '1' : '0'); } catch { /* sans importance */ }
}

function stopPreview() {
  previewTimers.splice(0).forEach((t) => clearTimeout(t));
  appOut.allOff();
  $('convert-listen').textContent = '▶ Écouter le résultat';
  $('midi-listen').textContent = '▶ Écouter le résultat';
}

/** Écoute des 40 premières secondes d'un morceau (mains + accompagnement). */
function playPreview(song: Song, buttonId: string) {
  synth.unlock();
  $(buttonId).textContent = '■ Arrêter';
  const notes = song.notes.filter((n) => n.time < 40);
  for (const n of notes) {
    previewTimers.push(window.setTimeout(() => appOut.noteOn(n.midi, n.hand === 'R' ? 90 : 70, n.dur), n.time * 1000 + 150));
  }
  for (const b of (song.backing ?? []).filter((n) => n.time < 40)) {
    const t = b.tr !== undefined ? song.tracks?.[b.tr] : undefined;
    const sound = t && (settings.midiSounds || t.sound === 'drums') ? t.sound : undefined;
    previewTimers.push(window.setTimeout(() => appOut.noteOn(b.midi, Math.round((b.vel ?? 70) * 0.6), b.dur, true, sound), b.time * 1000 + 150));
  }
  const end = Math.max(...notes.map((n) => n.time + n.dur), 0);
  previewTimers.push(window.setTimeout(stopPreview, Math.min(40, end) * 1000 + 600));
}

let convertKind: 'melody' | 'accomp' = 'melody';

function convertChoice() {
  return {
    diff: (document.querySelector('input[name="diff"]:checked') as HTMLInputElement).value as Difficulty,
    easyKey: $<HTMLInputElement>('convert-easykey').checked,
    offbeat: $<HTMLInputElement>('convert-offbeat').checked,
    title: $<HTMLInputElement>('convert-title').value.trim() || 'Mon morceau',
    accomp:
      convertKind === 'accomp'
        ? { style: $<HTMLSelectElement>('accomp-style').value as AccompStyle, guide: $<HTMLInputElement>('accomp-guide').checked }
        : undefined,
  };
}

// type de partition : mélodie ou accompagnement
{
  const sel = $<HTMLSelectElement>('accomp-style');
  sel.innerHTML = ACCOMP_STYLES.map((s) => `<option value="${s.id}">${s.label} — ${s.level}</option>`).join('');
  const desc = () => {
    $('accomp-desc').textContent = ACCOMP_STYLES.find((s) => s.id === sel.value)?.desc ?? '';
  };
  desc();
  sel.addEventListener('change', () => { desc(); void refreshArrangement(); });
  $('accomp-guide').addEventListener('change', () => void refreshArrangement());
  document.querySelectorAll<HTMLButtonElement>('#convert-kind button').forEach((b) =>
    b.addEventListener('click', () => {
      convertKind = b.dataset.kind as 'melody' | 'accomp';
      document.querySelectorAll('#convert-kind button').forEach((x) => x.classList.toggle('on', x === b));
      $('accomp-options').classList.toggle('hidden', convertKind !== 'accomp');
      $('melody-options').classList.toggle('hidden', convertKind === 'accomp');
      void refreshArrangement();
    }),
  );
}

/** Recalcule l'arrangement (instantané) à partir de l'analyse et affiche le résumé. */
async function refreshArrangement() {
  if (!analysisResult) return;
  stopPreview();
  const { songFromAnalysis } = await import('./convert');
  const { keyName, chordName, easyShift } = await import('./analysis');
  const a = analysisResult.analysis;
  const { diff, easyKey, offbeat, title, accomp } = convertChoice();
  try {
    previewSong = songFromAnalysis(a, title, diff, easyKey, accomp, offbeat);
    $('convert-error').classList.add('hidden');
  } catch (err) {
    previewSong = null;
    $('convert-error').textContent = (err as Error).message;
    $('convert-error').classList.remove('hidden');
  }
  const shift = easyShift(a.key);
  const seq: string[] = [];
  for (const c of a.chords) {
    const n = chordName({ root: (c.root + (easyKey ? shift : 0) + 12) % 12, minor: c.minor });
    if (seq[seq.length - 1] !== n) seq.push(n);
  }
  const summary = $('analysis-summary');
  summary.innerHTML = '';
  const tile = (label: string, value: string, cls = '') => {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    const b = document.createElement('b');
    b.textContent = value;
    const sp = document.createElement('span');
    sp.textContent = label;
    d.append(b, sp);
    summary.append(d);
  };
  tile('Tonalité', easyKey && shift ? keyName(a.key, shift) : keyName(a.key));
  // mesures composées (6/8, 9/8) : le tempo annoncé est celui de la pulsation (3 croches)
  const compound = a.beatsPerBar === 6 || a.beatsPerBar === 9 || a.beatsPerBar === 12;
  tile('Tempo', compound ? `${Math.round(a.bpm / 3)} BPM` : `${a.bpm} BPM`);
  tile('Mesure', compound ? `${a.beatsPerBar}/8` : `${a.beatsPerBar}/4`);
  tile('Durée', fmtTime(a.duration));
  tile('Accords', seq.slice(0, 16).join(' · ') + (seq.length > 16 ? ' …' : ''), 'chords');
  if (analysisResult.stems) {
    tile(
      'Instruments séparés',
      `Mélodie : ${a.melodySrc ? 'chant' : 'instruments (pas de chant détecté)'} · Main gauche : ${a.bassSrc ? 'basse' : 'accords'}`,
      'chords',
    );
  }
  $('easykey-info').textContent = shift
    ? `(${keyName(a.key)} → ${keyName(a.key, shift)})`
    : '(déjà dans une tonalité facile)';
  if (previewSong) {
    const hands = new Set(previewSong.notes.map((n) => n.hand));
    $('arrangement-info').textContent =
      `${previewSong.notes.length} notes · ${hands.size === 2 ? 'deux mains' : 'main droite'} · niveau ${previewSong.level}` +
      (previewSong.chords?.length ? ` · ${previewSong.chords.length} accords affichés` : '') +
      (previewSong.backing?.length ? ' · mélodie guide jouée par l\'app' : '');
  }
}

$<HTMLInputElement>('audio-file').addEventListener('change', (e) => {
  const inp = e.target as HTMLInputElement;
  const file = inp.files?.[0];
  inp.value = '';
  if (!file) return;
  pendingAudio = file;
  analysisResult = null;
  previewSong = null;
  $('convert-file').textContent = file.name;
  $<HTMLInputElement>('convert-title').value = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  ['convert-progress', 'convert-error', 'convert-step2'].forEach((id) => $(id).classList.add('hidden'));
  $('convert-step1').classList.remove('hidden');
  $<HTMLInputElement>('convert-sens').value = '0.5';
  $('convert-go').textContent = 'Analyser';
  $<HTMLInputElement>('convert-separate').checked = loadSeparatePref();
  void import('./separate').then(async ({ isModelCached }) => {
    const hasGpu = 'gpu' in navigator;
    $('separate-info').textContent = (await isModelCached())
      ? `Modèle déjà téléchargé.${hasGpu ? '' : ' Sans carte graphique compatible, cela peut prendre plusieurs minutes.'}`
      : 'La première fois, le navigateur télécharge le modèle (180 Mo), puis le garde. Compte 1 à 3 minutes par chanson.';
  });
  $<HTMLButtonElement>('convert-go').disabled = false;
  dialog.showModal();
});

$('convert-cancel').addEventListener('click', () => {
  if (converting) return;
  stopPreview();
  dialog.close();
});
// fenêtre fermée : les données d'analyse (sorties de l'IA pour chaque piste) ne servent plus
dialog.addEventListener('close', () => {
  analysisResult = null;
  previewSong = null;
});
dialog.addEventListener('cancel', (e) => {
  if (converting) e.preventDefault();
  else stopPreview();
});

// basse à contretemps : option du niveau complet
const showOffbeat = () => $('offbeat-row').classList.toggle('hidden', convertChoice().diff !== 'full');
document.querySelectorAll<HTMLInputElement>('input[name="diff"]').forEach((r) =>
  r.addEventListener('change', () => {
    showOffbeat();
    void refreshArrangement();
  }),
);
$('convert-offbeat').addEventListener('change', () => void refreshArrangement());
$('convert-easykey').addEventListener('change', () => void refreshArrangement());
$('convert-sens').addEventListener('change', async (e) => {
  if (!analysisResult) return;
  const { reanalyze } = await import('./convert');
  try {
    analysisResult = reanalyze(analysisResult, Number((e.target as HTMLInputElement).value));
  } catch (err) {
    $('convert-error').textContent = (err as Error).message;
    $('convert-error').classList.remove('hidden');
    return;
  }
  void refreshArrangement();
});

$('convert-listen').addEventListener('click', () => {
  if (previewTimers.length) return stopPreview();
  if (!previewSong) return;
  playPreview(previewSong, 'convert-listen');
});

$('convert-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!pendingAudio || converting) return;

  // Étape 2 : enregistrer le morceau arrangé
  if (analysisResult) {
    await refreshArrangement();
    if (!previewSong) return;
    stopPreview();
    addUserSong({ ...previewSong, id: `audio-${Date.now()}` });
    dialog.close();
    toast(`« ${previewSong.title} » est prêt à être joué !`);
    return;
  }

  // Étape 1 : analyse par l'IA
  converting = true;
  $<HTMLButtonElement>('convert-go').disabled = true;
  $<HTMLButtonElement>('convert-cancel').disabled = true;
  $('convert-progress').classList.remove('hidden');
  $('convert-error').classList.add('hidden');
  try {
    conversionStarted();
    const { analyzeAudio } = await import('./convert');
    const sep = $<HTMLInputElement>('convert-separate').checked;
    saveSeparatePref(sep);
    analysisResult = await analyzeAudio(
      pendingAudio,
      (stage, pct) => {
        $('convert-stage').textContent = `${stage} ${Math.round(pct * 100)}%`;
        $('convert-fill').style.width = `${pct * 100}%`;
      },
      sep,
    );
    $('convert-progress').classList.add('hidden');
    $('convert-step1').classList.add('hidden');
    $('convert-step2').classList.remove('hidden');
    $('convert-go').textContent = 'Enregistrer';
    await refreshArrangement();
  } catch (err) {
    console.error(err);
    const el = $('convert-error');
    el.textContent = (err as Error).message || 'La conversion a échoué.';
    el.classList.remove('hidden');
  } finally {
    conversionEnded();
    converting = false;
    $<HTMLButtonElement>('convert-go').disabled = false;
    $<HTMLButtonElement>('convert-cancel').disabled = false;
  }
});

// ---------------- Jeu ----------------

type Screen = 'library' | 'game' | 'editor' | 'sounds' | 'free';
let screenNow: Screen = 'library';
function show(screen: Screen) {
  screenNow = screen;
  for (const id of ['library', 'game', 'editor', 'sounds', 'free'] as const) $(id).classList.toggle('active', screen === id);
}

// ---------------- Piano libre ----------------

const freePlay = new FreePlay({
  synth,
  input,
  out: appOut,
  soundOptions: () => soundOptions(),
  defaultSound: () => settings.sound,
  restoreSound: () => synth.setSound(settings.sound),
  openInEditor: (song) => {
    freePlay.close();
    openEditor(song);
  },
  onClose: () => {
    freePlay.close();
    show('library');
  },
  toast,
});
$('open-free').addEventListener('click', () => {
  game?.destroy();
  game = null;
  void releaseModels();
  show('free');
  // avec un piano branché, c'est lui qui fait le son : celui de l'app est coupé au départ
  $<HTMLInputElement>('free-appsound').checked = !input.status.devices.length;
  freePlay.open();
});

// ---------------- Éditeur de sons ----------------

let soundsFrom: Screen = 'library';
const soundEditor = new SoundEditor({
  synth,
  input,
  toast,
  onChange: () => refreshSoundSelects(),
  currentSound: () => (screenNow === 'game' || soundsFrom === 'game') && current?.sound && soundExists(current.sound) ? current.sound : settings.sound,
  onClose: () => {
    soundEditor.close();
    show(soundsFrom);
    if (soundsFrom === 'library') renderLibrary();
    if (soundsFrom === 'game') startGame();
  },
});

/** Ouvre l'éditeur de sons depuis l'écran actuel (on y revient ensuite) */
function openSounds(id?: string) {
  // depuis le jeu : la partie s'arrête (elle reprend du début au retour, avec le nouveau son)
  if (screenNow === 'game') {
    game?.destroy();
    game = null;
  }
  soundsFrom = screenNow;
  show('sounds');
  soundEditor.open(id);
}
$('open-sounds').addEventListener('click', () => openSounds());
$('game-sounds').addEventListener('click', () => {
  const v = $<HTMLSelectElement>('opt-sound').value;
  openSounds(v.startsWith('c:') ? v : undefined);
});
$('ed-sheet-newsound').addEventListener('click', () => openSounds(editor.currentSheetSound()));

// ---------------- Éditeur ----------------

const editor = new Editor({
  input,
  out: appOut,
  toast,
  onSave: (song, play) => {
    const i = userSongs.findIndex((s) => s.id === song.id);
    if (i >= 0) userSongs[i] = song;
    else userSongs = [song, ...userSongs];
    if (!saveUserSongs(userSongs)) toast("Le morceau n'a pas pu être sauvegardé (espace plein ?)");
    else toast(`« ${song.title} » est enregistré.`);
    renderLibrary();
    if (play) {
      editor.close();
      openGame(song);
    }
  },
  onClose: () => {},
});

function openEditor(song: Song | null) {
  game?.destroy();
  game = null;
  void releaseModels();
  show('editor');
  editor.open(song);
}

$('create-song').addEventListener('click', () => openEditor(null));
$('edit-current').addEventListener('click', () => current && openEditor(current));
$('ed-back').addEventListener('click', () => {
  if (!editor.canLeave()) return;
  editor.close();
  show('library');
  renderLibrary();
});

let demo = false; // mode écoute (lecture automatique)

function openGame(song: Song) {
  // on joue : les modèles d'IA n'ont plus besoin d'occuper la mémoire
  void releaseModels();
  current = song;
  demo = false;
  // Si le morceau n'a qu'une main, on la sélectionne automatiquement
  const hands = new Set(song.notes.map((n) => n.hand));
  if (hands.size === 1) settings.hands = hands.has('L') ? 'L' : 'R';
  else if ('lesson' in song || song.chords?.length) settings.hands = 'both'; // carte d'apprentissage ou accompagnement : deux mains
  else if (settings.hands !== 'both' && !hands.has(settings.hands)) settings.hands = 'both';
  saveSettings(settings);
  $('game-title').textContent = song.title;
  // conseil de la carte d'apprentissage, affiché avant de commencer
  const tip = $('lesson-tip');
  const info = (song as Partial<Lesson>).lesson;
  tip.classList.toggle('hidden', !info);
  tip.innerHTML = '';
  if (info) {
    const goal = document.createElement('b');
    goal.textContent = info.goal;
    tip.append(goal, document.createElement('br'), info.tip);
    if (song.notes.some((n) => n.finger)) {
      const legend = document.createElement('div');
      legend.className = 'muted';
      legend.style.marginTop = '6px';
      legend.textContent = 'Doigts : 1 pouce · 2 index · 3 majeur · 4 annulaire · 5 auriculaire';
      tip.append(legend);
    }
  }
  syncControls();
  show('game');
  startGame();
}

function startGame() {
  if (!current) return;
  game?.destroy();
  ['overlay-end', 'overlay-pause'].forEach((id) => $(id).classList.add('hidden'));
  // son propre au morceau (feuille jouée au clavier dans l'éditeur), sinon le son choisi
  const songSound = current.sound && soundExists(current.sound) ? current.sound : settings.sound;
  synth.setSound(songSound);
  $<HTMLSelectElement>('opt-sound').value = songSound;
  game = new Game($<HTMLCanvasElement>('canvas'), current, { ...settings }, input, synth, appOut, onHud, onEnd, demo);
  game.mutedTracks = new Set(loadMuted(current.id));
  // clavier MIDI de moins de 88 touches : morceau adapté à ses touches
  const kb = keyboardInfo();
  if (kb.keys < 88) {
    game.onKeyboardShift = (lo) => {
      kbLowest.set(kb.id, lo);
      kbCalibrated.add(kb.id);
      try {
        localStorage.setItem('pr.kblo.v1', JSON.stringify(Object.fromEntries(kbLowest)));
      } catch {
        // mémoire du navigateur indisponible : sans conséquence
      }
    };
    game.setKeyboard({ keys: kb.keys, lo: kbLowest.get(kb.id) ?? lowestFor(kb.keys), calibrate: !kbCalibrated.has(kb.id) });
  }
  renderTracksMenu();
  $('listen-btn').textContent = demo ? '🎹 Jouer moi-même' : '▶ Écouter le morceau';
  $('listen-btn').classList.toggle('primary', demo);
  // en écoute, pas d'écran « Prête ? » : la lecture démarre tout de suite
  if (demo) game.start();
}

function setDemo(on: boolean) {
  demo = on;
  startGame();
}

function onHud(h: HudState) {
  $('hud-score').textContent = h.score.toLocaleString('fr-FR');
  $('hud-combo').textContent = String(h.combo);
  $('hud-acc').textContent = `${Math.round(h.accuracy * 100)}%`;
  $('progress-fill').style.width = `${h.progress * 100}%`;
  $('overlay-start').classList.toggle('hidden', h.phase !== 'ready');
  $('demo-banner').classList.toggle('hidden', !demo || !h.started || h.paused);
  $('locate-banner').classList.toggle('hidden', h.phase !== 'locate');
  if (h.locate) {
    const l = h.locate;
    $('locate-cal').classList.toggle('hidden', l.which !== 'calibrate');
    $('locate-normal').classList.toggle('hidden', l.which === 'calibrate');
    $('locate-step').textContent = l.which === 'calibrate' ? 'Clavier' : l.total > 1 ? `Repérage ${l.step}/${l.total}` : 'Repérage';
    $('locate-which').textContent = l.which === 'unique' ? 'utilisée' : l.which;
    $('locate-name').textContent = l.name;
    $('locate-where').textContent = `(${l.where})`;
    const hint = $('locate-hint');
    hint.textContent = l.hint ?? 'Elle clignote en jaune sur le clavier.';
    hint.className = 'locate-hint' + (l.hintKind ? ' ' + l.hintKind : '');
  }
  $('overlay-pause').classList.toggle('hidden', !h.paused);
  $('waiting-tip').classList.toggle('hidden', !h.waiting);
}

function onEnd(r: GameResult) {
  if (!current) return;
  $('demo-banner').classList.add('hidden');
  $('end-stars').classList.toggle('hidden', r.demo);
  $('end-stats').classList.toggle('hidden', r.demo);
  $('end-retry').textContent = r.demo ? 'Jouer ce morceau' : 'Rejouer';
  $('end-listen').textContent = r.demo ? 'Réécouter' : 'Écouter le morceau';
  if (r.demo) {
    $('end-title').textContent = "Fin de l'écoute. À toi de jouer !";
    $('overlay-end').classList.remove('hidden');
    return;
  }
  saveBest(bestKey(current), { stars: r.stars, score: r.score, accuracy: r.accuracy });
  $('end-stars').innerHTML = '★'.repeat(r.stars) + `<span>${'★'.repeat(3 - r.stars)}</span>`;
  $('end-title').textContent =
    r.stars === 3 ? 'Parfait, bravo !' : r.stars === 2 ? 'Très bien !' : r.stars === 1 ? 'Bien joué !' : 'Continue, tu progresses !';
  $('end-stats').innerHTML = `
    <div><b>${r.score.toLocaleString('fr-FR')}</b><span>Score</span></div>
    <div><b>${Math.round(r.accuracy * 100)}%</b><span>Précision</span></div>
    <div><b>${r.perfect}</b><span>Parfaits</span></div>
    <div><b>${r.good}</b><span>Bien</span></div>
    <div><b>${r.missed}</b><span>Ratées</span></div>
    <div><b>${r.wrong}</b><span>Fausses notes</span></div>
    <div><b>${r.maxCombo}</b><span>Meilleur combo</span></div>`;
  $('overlay-end').classList.remove('hidden');
  $('waiting-tip').classList.add('hidden');
}

// ---------------- Réglages ----------------

// ---------- Menu des pistes d'accompagnement (MIDI) ----------
const soundLabel = (s?: string) => (!s ? 'Son du jeu' : s === 'drums' ? 'Batterie' : allSounds().find((x) => x.id === s)?.label ?? 'son supprimé');

function renderTracksMenu() {
  const tracks = current?.tracks ?? [];
  $('tracks-menu').classList.toggle('hidden', !tracks.length);
  if (!tracks.length) {
    showTracksPop(false);
    return;
  }
  const muted = game?.mutedTracks ?? new Set<number>();
  const counts = new Map<number, number>();
  for (const b of current?.backing ?? []) if (b.tr !== undefined) counts.set(b.tr, (counts.get(b.tr) ?? 0) + 1);
  $('tracks-list').replaceChildren(
    ...tracks.map((t, i) => {
      const row = document.createElement('label');
      row.className = 'tp-row';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !muted.has(i);
      cb.addEventListener('change', () => setTrackMuted(i, !cb.checked));
      const name = document.createElement('span');
      name.className = 'tp-name';
      name.textContent = t.name;
      name.title = `${t.name} · ${counts.get(i) ?? 0} notes`;
      const inst = document.createElement('span');
      inst.className = 'tp-inst';
      inst.textContent = soundLabel(t.sound);
      row.append(cb, name, inst);
      return row;
    }),
  );
  const on = tracks.length - [...muted].filter((i) => i < tracks.length).length;
  $('tracks-btn').textContent = `🎚 Pistes ${on}/${tracks.length} ▾`;
  $<HTMLInputElement>('opt-midisounds').checked = settings.midiSounds;
}

function setTrackMuted(i: number, mute: boolean) {
  if (!game || !current) return;
  if (mute) game.mutedTracks.add(i);
  else game.mutedTracks.delete(i);
  saveMuted(current.id, [...game.mutedTracks].sort((a, b) => a - b));
  renderTracksMenu();
}

function showTracksPop(open: boolean) {
  const pop = $('tracks-pop');
  pop.classList.toggle('hidden', !open);
  if (open) {
    // ouvert vers la gauche si le bouton est près du bord droit de l'écran
    pop.style.left = '0';
    const r = pop.getBoundingClientRect();
    const over = r.right - (window.innerWidth - 16);
    if (over > 0) pop.style.left = `${-over}px`;
  }
  $('tracks-btn').setAttribute('aria-expanded', String(open));
}

$('tracks-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  showTracksPop($('tracks-pop').classList.contains('hidden'));
});
$('tracks-pop').addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => showTracksPop(false));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') showTracksPop(false);
});
$('tracks-all').addEventListener('click', () => (current?.tracks ?? []).forEach((_, i) => setTrackMuted(i, false)));
$('tracks-none').addEventListener('click', () => (current?.tracks ?? []).forEach((_, i) => setTrackMuted(i, true)));
$<HTMLInputElement>('opt-midisounds').addEventListener('change', (e) => updateSettings({ midiSounds: (e.target as HTMLInputElement).checked }));

// ---------- Clavier MIDI : nombre de touches ----------
/** Note la plus grave envoyée par chaque clavier (apprise), et claviers vérifiés pendant cette visite */
const kbLowest = new Map<string, number>(
  (() => {
    try {
      return Object.entries(JSON.parse(localStorage.getItem('pr.kblo.v1') ?? '{}') as Record<string, number>);
    } catch {
      return [];
    }
  })(),
);
const kbCalibrated = new Set<string>();

function keyboardInfo(): { id: string; keys: number; name: string; detected: boolean } {
  const name = pickDevice(input.status.devices);
  const guessed = name ? guessKeys(name) : null;
  const keys = settings.keys === 'auto' ? guessed ?? 88 : settings.keys;
  return { id: `${name}|${keys}`, keys, name, detected: guessed !== null };
}

function renderKeysSelect() {
  const sel = $<HTMLSelectElement>('opt-keys');
  const kb = keyboardInfo();
  const auto = settings.keys === 'auto' ? kb.keys : guessKeys(kb.name) ?? 88;
  const autoLabel = kb.name
    ? `Automatique (${kb.name} · ${auto} touches)`
    : 'Automatique (88 touches)';
  sel.replaceChildren(
    ...[['auto', autoLabel] as [string, string], ...KEY_COUNTS.map((k) => [String(k), `${k} touches`] as [string, string])].map(([v, l]) => {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = l;
      return o;
    }),
  );
  sel.value = String(settings.keys);
}

function syncControls() {
  const hands = new Set(current?.notes.map((n) => n.hand) ?? []);
  // barre des réglages repliable : on la masque une fois réglé, pour mieux voir les notes
$('controls-toggle').addEventListener('click', (e) => {
  (e.currentTarget as HTMLElement).blur(); // la barre d'espace reste pour la pause, pas pour ce bouton
  updateSettings({ controls: !settings.controls });
});
document.querySelectorAll<HTMLButtonElement>('#hands-seg button').forEach((b) => {
    const h = b.dataset.hands;
    b.classList.toggle('on', h === settings.hands);
    b.disabled = h === 'both' ? hands.size < 2 : !hands.has(h as 'L' | 'R');
  });
  $<HTMLInputElement>('opt-wait').checked = settings.wait;
  $<HTMLInputElement>('opt-labels').checked = settings.labels;
  $<HTMLInputElement>('opt-accomp').checked = settings.accompaniment;
  $<HTMLInputElement>('opt-mysound').checked = settings.mySound;
  $<HTMLSelectElement>('opt-sound').value = settings.sound;
  $<HTMLInputElement>('opt-pianoout').checked = settings.pianoOut;
  $<HTMLInputElement>('opt-fingers').checked = settings.fingers;
  $<HTMLInputElement>('opt-full').checked = settings.keyboard === 'full';
  $('game-controls').classList.toggle('hidden', !settings.controls);
  const ct = $('controls-toggle');
  ct.textContent = settings.controls ? '⚙️ Réglages ▴' : '⚙️ Réglages ▾';
  ct.setAttribute('aria-expanded', String(settings.controls));
  $<HTMLInputElement>('opt-locate').checked = settings.locate;
  renderKeysSelect();
  $<HTMLInputElement>('opt-speed').value = String(settings.speed);
  $('speed-val').textContent = `${Math.round(settings.speed * 100)}%`;
}

function updateSettings(patch: Partial<Settings>, restart = false) {
  settings = { ...settings, ...patch };
  saveSettings(settings);
  syncControls();
  if (restart) startGame();
  else game?.updateSettings({ ...settings });
}

document.querySelectorAll<HTMLButtonElement>('#hands-seg button').forEach((b) =>
  b.addEventListener('click', () => updateSettings({ hands: b.dataset.hands as Settings['hands'] }, true)),
);
$<HTMLInputElement>('opt-wait').addEventListener('change', (e) => updateSettings({ wait: (e.target as HTMLInputElement).checked }, true));
$<HTMLInputElement>('opt-labels').addEventListener('change', (e) => updateSettings({ labels: (e.target as HTMLInputElement).checked }));
$<HTMLInputElement>('opt-accomp').addEventListener('change', (e) => updateSettings({ accompaniment: (e.target as HTMLInputElement).checked }));
$<HTMLInputElement>('opt-mysound').addEventListener('change', (e) => {
  synth.unlock();
  updateSettings({ mySound: (e.target as HTMLInputElement).checked });
});
// ---------- Téléchargement d'un morceau (partition MIDI ou enregistrement audio) ----------

let exportSong: Song | null = null;
let exporting = false;
type ExportCaps = import('./audio-encode').CodecChoice[];
let exportCaps: ExportCaps | null = null;
const EXPORT_KEY = 'pr.export.v1';
interface ExportPrefs {
  type: 'mid' | 'audio';
  codec?: string;
  container?: string;
  quality?: string;
}
function loadExportPrefs(): ExportPrefs {
  try {
    return { type: 'mid', ...JSON.parse(localStorage.getItem(EXPORT_KEY) ?? '{}') };
  } catch {
    return { type: 'mid' };
  }
}
function saveExportPrefs(p: ExportPrefs) {
  try {
    localStorage.setItem(EXPORT_KEY, JSON.stringify(p));
  } catch {
    /* stockage indisponible : tant pis */
  }
}
const exportType = () => (document.querySelector<HTMLInputElement>('input[name="etype"]:checked')?.value ?? 'mid') as 'mid' | 'audio';
const codecSel = () => $<HTMLSelectElement>('export-codec');
const containerSel = () => $<HTMLSelectElement>('export-container');
const qualitySel = () => $<HTMLSelectElement>('export-quality');

/** Durée approximative de l'enregistrement (s) */
function songSeconds(song: Song, withBacking: boolean): number {
  let end = 0;
  for (const n of song.notes) end = Math.max(end, n.time + n.dur);
  if (withBacking) for (const b of song.backing ?? []) end = Math.max(end, b.time + b.dur);
  return end + 2.7;
}

function openExport(song: Song) {
  exportSong = song;
  $('export-title').textContent = song.title;
  $('export-status').textContent = '';
  $('export-error').classList.add('hidden');
  $<HTMLSelectElement>('export-sound').value = song.sound ?? settings.sound;
  const hasBacking = !!song.backing?.length;
  $('export-accomp-row').classList.toggle('hidden', !hasBacking);
  $<HTMLInputElement>('export-accomp').checked = hasBacking && settings.accompaniment;
  $('export-midisounds-row').classList.toggle('hidden', !song.tracks?.length);
  $<HTMLInputElement>('export-midisounds').checked = settings.midiSounds;
  const prefs = loadExportPrefs();
  const radio = document.querySelector<HTMLInputElement>(`input[name="etype"][value="${prefs.type}"]`);
  if (radio) radio.checked = true;
  syncExportType();
  $<HTMLDialogElement>('export-dialog').showModal();
}

function syncExportType() {
  const audio = exportType() === 'audio';
  $('export-audio-options').classList.toggle('hidden', !audio);
  if (audio) void fillCodecs();
}

/** Remplit les menus d'après ce que le navigateur sait encoder (cherché une fois) */
async function fillCodecs() {
  if (exportCaps) return;
  const go = $<HTMLButtonElement>('export-go');
  const info = $('export-codec-info');
  go.disabled = true;
  info.textContent = 'Recherche des formats que ce navigateur sait produire…';
  try {
    const { exportCapabilities } = await import('./audio-encode');
    exportCaps = await exportCapabilities();
  } catch (err) {
    console.error(err);
    info.textContent = "Ce navigateur ne sait pas produire de fichier audio. Essaie avec Google Chrome.";
    return;
  } finally {
    go.disabled = exporting;
  }
  const prefs = loadExportPrefs();
  codecSel().innerHTML = exportCaps.map((c) => `<option value="${c.id}">${c.label}</option>`).join('');
  codecSel().value = exportCaps.some((c) => c.id === prefs.codec) ? prefs.codec! : exportCaps[0]?.id ?? '';
  fillCodecOptions(prefs);
}

/** Débits et formats de fichier du codec choisi */
function fillCodecOptions(prefs: ExportPrefs = {} as ExportPrefs) {
  const c = exportCaps?.find((x) => x.id === codecSel().value);
  if (!c) return;
  $('export-quality-name').textContent = c.qualityName;
  qualitySel().innerHTML = c.qualities.map((q) => `<option value="${q.value}">${q.label}</option>`).join('');
  qualitySel().value = c.qualities.some((q) => q.value === prefs.quality) ? prefs.quality! : c.defaultQuality;
  qualitySel().disabled = c.qualities.length < 2;
  fillContainers(prefs.container);
}

async function fillContainers(wanted?: string) {
  const c = exportCaps?.find((x) => x.id === codecSel().value);
  if (!c) return;
  const { containerAccepts } = await import('./audio-encode');
  const ok = c.containers.filter((f) => containerAccepts(f.id, c.id, qualitySel().value));
  const cur = wanted ?? containerSel().value;
  containerSel().innerHTML = ok.map((f) => `<option value="${f.id}">${f.label}</option>`).join('');
  containerSel().value = ok.some((f) => f.id === cur) ? cur : ok[0]?.id ?? '';
  containerSel().disabled = ok.length < 2;
  updateExportInfo();
}

async function updateExportInfo() {
  const c = exportCaps?.find((x) => x.id === codecSel().value);
  if (!c || !exportSong) return;
  const { estimateSize } = await import('./audio-encode');
  const secs = songSeconds(exportSong, $<HTMLInputElement>('export-accomp').checked);
  const size = estimateSize(exportCaps!, { codec: c.id, container: containerSel().value, quality: qualitySel().value }, secs);
  const mo = size / 1e6;
  const detail = c.qualities.find((q) => q.value === qualitySel().value)?.detail;
  $('export-codec-info').textContent = `${c.label} : ${c.note}.${detail ? ` Débit : ${detail}.` : ''} Taille estimée : ≈ ${mo.toLocaleString('fr-FR', { maximumFractionDigits: mo < 10 ? 1 : 0 })} Mo.`;
}

document.querySelectorAll<HTMLInputElement>('input[name="etype"]').forEach((r) => r.addEventListener('change', syncExportType));
codecSel().addEventListener('change', () => fillCodecOptions());
qualitySel().addEventListener('change', () => void fillContainers());
containerSel().addEventListener('change', () => void updateExportInfo());
$('export-accomp').addEventListener('change', () => void updateExportInfo());
/** Liste des sons rangée par familles (« Mes sons » à la fin) */
function soundOptions(): string {
  const list = allSounds();
  const groups = [...new Set(list.map((s) => s.group))];
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return groups.map((g) => `<optgroup label="${esc(g)}">` + list.filter((s) => s.group === g).map((s) => `<option value="${s.id}">${esc(s.label)}</option>`).join('') + '</optgroup>').join('');
}

/** Menus de sons à jour (après la création ou la suppression d'un son) */
function refreshSoundSelects() {
  for (const id of ['opt-sound', 'export-sound']) {
    const sel = $<HTMLSelectElement>(id);
    const v = sel.value;
    sel.innerHTML = soundOptions();
    sel.value = soundExists(v) ? v : settings.sound;
  }
  editor.refreshSounds();
}
$<HTMLSelectElement>('export-sound').innerHTML = soundOptions();
$('export-cancel').addEventListener('click', () => {
  if (!exporting) $<HTMLDialogElement>('export-dialog').close();
});
$<HTMLDialogElement>('export-dialog').addEventListener('cancel', (e) => {
  if (exporting) e.preventDefault();
});
$('export-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const song = exportSong;
  if (!song || exporting) return;
  if (exportType() === 'mid') {
    saveExportPrefs({ ...loadExportPrefs(), type: 'mid' });
    downloadMidi(song);
    $<HTMLDialogElement>('export-dialog').close();
    return;
  }
  const codec = exportCaps?.find((x) => x.id === codecSel().value);
  if (!codec) return;
  const choice = { codec: codec.id, container: containerSel().value, quality: qualitySel().value };
  saveExportPrefs({ type: 'audio', ...choice });
  exporting = true;
  const go = $<HTMLButtonElement>('export-go');
  go.disabled = true;
  $('export-error').classList.add('hidden');
  const status = (t: string) => ($('export-status').textContent = t);
  try {
    synth.unlock();
    const [{ renderSong, fileName, saveBlob }, { encodeAudio }] = await Promise.all([import('./audio-export'), import('./audio-encode')]);
    status('Préparation des sons…');
    const buf = await renderSong(
      song,
      synth,
      {
        sound: $<HTMLSelectElement>('export-sound').value as SoundId,
        accompaniment: $<HTMLInputElement>('export-accomp').checked,
        midiSounds: $<HTMLInputElement>('export-midisounds').checked,
        muted: new Set(loadMuted(song.id)),
        rate: codec.rate,
      },
      (p) => status(`Enregistrement du morceau… ${Math.round(p * 100)} %`),
    );
    const { blob, ext } = await encodeAudio(buf, choice, song.title, (p) => status(`Encodage ${codec.label}… ${Math.round(p * 100)} %`));
    saveBlob(blob, fileName(song.title, ext));
    status(`Fichier prêt : .${ext}, ${(blob.size / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo, ${Math.floor(buf.duration / 60)} min ${String(Math.round(buf.duration % 60)).padStart(2, '0')} s.`);
  } catch (err) {
    console.error(err);
    $('export-error').textContent = `Le téléchargement a échoué : ${(err as Error).message}`;
    $('export-error').classList.remove('hidden');
    status('');
  } finally {
    exporting = false;
    go.disabled = false;
  }
});

{
  const sel = $<HTMLSelectElement>('opt-sound');
  // liste rangée par familles
  sel.innerHTML = soundOptions();
  sel.addEventListener('change', () => {
    const id = sel.value as SoundId;
    updateSettings({ sound: id });
    synth.setSound(id);
    synth.preview();
    sel.blur();
  });
}
$<HTMLInputElement>('opt-pianoout').addEventListener('change', (e) => {
  appOut.allOff();
  appOut.usePiano = (e.target as HTMLInputElement).checked;
  updateSettings({ pianoOut: appOut.usePiano });
});
$<HTMLInputElement>('opt-fingers').addEventListener('change', (e) => updateSettings({ fingers: (e.target as HTMLInputElement).checked }));
$<HTMLInputElement>('opt-full').addEventListener('change', (e) =>
  updateSettings({ keyboard: (e.target as HTMLInputElement).checked ? 'full' : 'fit' }, true),
);
$<HTMLInputElement>('opt-locate').addEventListener('change', (e) => updateSettings({ locate: (e.target as HTMLInputElement).checked }, true));
$<HTMLSelectElement>('opt-keys').addEventListener('change', (e) => {
  const v = (e.target as HTMLSelectElement).value;
  updateSettings({ keys: v === 'auto' ? 'auto' : Number(v) }, true);
});
$('locate-skip').addEventListener('click', () => game?.skipLocate());
$<HTMLInputElement>('opt-speed').addEventListener('input', (e) => updateSettings({ speed: Number((e.target as HTMLInputElement).value) }));

// Ne pas laisser les contrôles garder le focus (sinon Espace les déclenche)
document.querySelectorAll<HTMLElement>('.controls input, .controls button').forEach((el) =>
  el.addEventListener('mouseup', () => el.blur()),
);

$('start-btn').addEventListener('click', () => game?.start());
$('start-listen').addEventListener('click', () => setDemo(true));
$('listen-btn').addEventListener('click', () => setDemo(!demo));
$('demo-play').addEventListener('click', () => setDemo(false));
$('restart').addEventListener('click', () => startGame());
$('end-retry').addEventListener('click', () => setDemo(false));
$('end-listen').addEventListener('click', () => setDemo(true));
const back = () => {
  game?.destroy();
  game = null;
  // un morceau avait son propre son : on revient au son choisi
  synth.setSound(settings.sound);
  $<HTMLSelectElement>('opt-sound').value = settings.sound;
  show('library');
  renderLibrary();
};
$('back').addEventListener('click', back);
$('end-back').addEventListener('click', back);

window.addEventListener('keydown', (e) => {
  if (!$('game').classList.contains('active')) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!$('locate-banner').classList.contains('hidden')) return;
    if ($('overlay-start').classList.contains('hidden')) game?.togglePause();
    else game?.start();
  }
  if (e.code === 'Escape') back();
});

renderLibrary();
