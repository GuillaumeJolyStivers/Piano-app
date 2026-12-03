/**
 * Éditeur de sons : créer ses propres sonorités (ondes, filtre, enveloppe, mouvement, effets),
 * les écouter en direct au piano ou sur le clavier à l'écran, et les enregistrer dans « Mes sons ».
 * Les sons enregistrés sont proposés partout où l'on choisit un son (jeu, feuilles, export).
 */
import type { InputManager } from './input';
import { frName, isBlack, octave } from './notes';
import { loadCustomSounds, saveCustomSounds, type CustomSound } from './storage';
import { DEFAULT_PATCH, factorySounds, PATCH_PRESETS, setCustomSounds, setEditingPatch, WAVETABLES, wavetableFrames, WT_FRAMES, type Patch, type SoundId, type Synth } from './synth';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Identifiant des fichiers de sons exportés */
const SOUND_FILE_FORMAT = 'piano-rythme-sons';

type Param =
  | { key: keyof Patch; label: string; type: 'range'; min: number; max: number; step: number; fmt: (v: number) => string; hint?: string }
  | { key: keyof Patch; label: string; type: 'select'; options: [string, string][]; num?: boolean; hint?: string };

const WAVES: [string, string][] = [
  ['sine', 'Sinus (doux)'],
  ['triangle', 'Triangle (flûté)'],
  ['sawtooth', 'Dent de scie (brillant)'],
  ['square', 'Carré (creux, 8-bit)'],
  ['pulse25', 'Pulse 25 % (nasal)'],
  ['pulse12', 'Pulse 12,5 % (fin)'],
  ['halfsine', 'Demi-sinus (AdLib)'],
];
const pct = (v: number) => `${Math.round(v * 100)} %`;
const sec = (v: number) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2).replace('.', ',')} s`);
const semi = (v: number) => `${v > 0 ? '+' : ''}${v} demi-ton${Math.abs(v) > 1 ? 's' : ''}`;
const oct = (v: number) => (v ? `${v > 0 ? '+' : ''}${v} octave${Math.abs(v) > 1 ? 's' : ''}` : 'normale');

/** Réglages présentés, par familles */
const GROUPS: { title: string; params: Param[]; wavetable?: boolean }[] = [
  {
    title: 'Table d’ondes (morphing)',
    wavetable: true,
    params: [
      { key: 'wt', label: 'Table', type: 'select', options: [['none', 'Aucune (ondes classiques)'], ...WAVETABLES.map((w) => [w.id, w.label] as [string, string])], hint: 'Une suite de 8 ondes : la position glisse de l’une à l’autre, le son se transforme' },
      { key: 'wtPos', label: 'Position', type: 'range', min: 0, max: 1, step: 0.01, fmt: (v) => `onde ${(1 + v * (WT_FRAMES - 1)).toFixed(1).replace('.', ',')}` },
      { key: 'wtLevel', label: 'Volume', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
      { key: 'wtOct', label: 'Octave', type: 'range', min: -2, max: 2, step: 1, fmt: oct },
      { key: 'wtWarp', label: 'Déformation', type: 'select', options: [['none', 'Aucune'], ['sync', 'Synchro (plus aigu, mordant)'], ['fold', 'Pliage (grésillant)'], ['bend', 'Courbure (asymétrique)']] },
      { key: 'wtWarpAmt', label: 'Intensité de la déformation', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
      { key: 'wtEnv', label: 'Glissement à l’attaque', type: 'range', min: -1, max: 1, step: 0.05, fmt: (v) => (v ? `${v > 0 ? '+' : ''}${Math.round(v * 100)} %` : 'aucun'), hint: 'La position avance (ou recule) pendant que la note commence : le son se transforme' },
      { key: 'wtEnvTime', label: 'Durée du glissement', type: 'range', min: 0.02, max: 4, step: 0.02, fmt: sec },
      { key: 'wtLfo', label: 'Balancement (LFO)', type: 'range', min: 0, max: 1, step: 0.05, fmt: (v) => (v ? pct(v) : 'aucun'), hint: 'La position va et vient sans cesse : le son respire ou grogne' },
      { key: 'wtLfoRate', label: 'Vitesse du balancement', type: 'range', min: 0.05, max: 12, step: 0.05, fmt: (v) => `${v.toFixed(2).replace('.', ',')} Hz` },
    ],
  },
  {
    title: 'Ondes',
    params: [
      { key: 'wave1', label: 'Forme de l’onde', type: 'select', options: WAVES },
      { key: 'oct1', label: 'Octave', type: 'range', min: -2, max: 2, step: 1, fmt: oct },
      { key: 'level1', label: 'Volume de l’onde', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
      { key: 'unison', label: 'Épaisseur (voix superposées)', type: 'range', min: 1, max: 7, step: 1, fmt: (v) => `${v} voix`, hint: 'Plusieurs copies légèrement désaccordées : son large, façon supersaw' },
      { key: 'spread', label: 'Écart entre les voix', type: 'range', min: 0, max: 50, step: 1, fmt: (v) => `${v} cents` },
      { key: 'wave2', label: 'Deuxième onde', type: 'select', options: [['none', 'Aucune'], ...WAVES] },
      { key: 'oct2', label: 'Octave de la 2e onde', type: 'range', min: -2, max: 2, step: 1, fmt: oct },
      { key: 'detune2', label: 'Désaccord de la 2e onde', type: 'range', min: -50, max: 50, step: 1, fmt: (v) => `${v} cents` },
      { key: 'mix2', label: 'Volume de la 2e onde', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
      { key: 'sub', label: 'Sous-octave (grave en plus)', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
      { key: 'noise', label: 'Souffle (bruit)', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
    ],
  },
  {
    title: 'Métal (FM)',
    params: [
      { key: 'fm', label: 'Intensité', type: 'range', min: 0, max: 12, step: 0.1, fmt: (v) => (v ? v.toFixed(1).replace('.', ',') : 'aucune'), hint: 'Une onde en fait vibrer une autre très vite : cloches, sons métalliques, pianos électriques' },
      { key: 'fmRatio', label: 'Rapport', type: 'select', num: true, options: [['0.5', '½ (grave)'], ['1', '1 (doux)'], ['1.5', '1,5'], ['2', '2 (creux)'], ['3', '3'], ['3.5', '3,5 (cloche)'], ['4', '4'], ['5', '5'], ['7', '7 (métallique)']] },
    ],
  },
  {
    title: 'Filtre',
    params: [
      { key: 'filter', label: 'Type', type: 'select', options: [['lowpass', 'Passe-bas (adoucit)'], ['highpass', 'Passe-haut (amincit)'], ['bandpass', 'Passe-bande (nasal)']] },
      { key: 'cutoff', label: 'Brillance', type: 'range', min: 0, max: 1, step: 0.01, fmt: (v) => `${Math.round(80 * Math.pow(200, v))} Hz` },
      { key: 'reso', label: 'Résonance', type: 'range', min: 0, max: 20, step: 0.5, fmt: (v) => v.toFixed(1).replace('.', ','), hint: 'Accentue la note autour de la brillance : son « wah », typique des basses synthé' },
      { key: 'fenv', label: 'Ouverture à l’attaque', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
      { key: 'fdecay', label: 'Durée de l’ouverture', type: 'range', min: 0.02, max: 2, step: 0.01, fmt: sec },
    ],
  },
  {
    title: 'Enveloppe',
    params: [
      { key: 'attack', label: 'Attaque', type: 'range', min: 0, max: 3, step: 0.005, fmt: sec, hint: 'Temps pour atteindre le volume maximal' },
      { key: 'decay', label: 'Déclin', type: 'range', min: 0.02, max: 3, step: 0.01, fmt: sec },
      { key: 'sustain', label: 'Maintien', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct, hint: 'Volume tant que la touche est enfoncée (0 : le son s’éteint seul)' },
      { key: 'release', label: 'Relâchement', type: 'range', min: 0.02, max: 5, step: 0.01, fmt: sec },
    ],
  },
  {
    title: 'Mouvement',
    params: [
      { key: 'vibDepth', label: 'Vibrato', type: 'range', min: 0, max: 1, step: 0.05, fmt: (v) => (v ? `${v.toFixed(2).replace('.', ',')} demi-ton` : 'aucun') },
      { key: 'vibRate', label: 'Vitesse du vibrato', type: 'range', min: 1, max: 12, step: 0.5, fmt: (v) => `${v.toString().replace('.', ',')} Hz` },
      { key: 'vibDelay', label: 'Vibrato après', type: 'range', min: 0, max: 2, step: 0.05, fmt: sec },
      { key: 'drop', label: 'Glissement à l’attaque', type: 'range', min: -24, max: 24, step: 1, fmt: (v) => (v ? semi(v) : 'aucun'), hint: 'La note part plus haut (ou plus bas) puis glisse : laser, tambour électronique' },
      { key: 'dropTime', label: 'Durée du glissement', type: 'range', min: 0.01, max: 1, step: 0.01, fmt: sec },
    ],
  },
  {
    title: 'Effets',
    params: [
      { key: 'chorus', label: 'Chorus (son large)', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
      { key: 'echo', label: 'Écho', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
      { key: 'reverb', label: 'Réverbération (salle)', type: 'range', min: 0, max: 1.5, step: 0.05, fmt: pct },
      { key: 'bits', label: 'Son de puce', type: 'select', num: true, options: [['16', 'Propre'], ['10', '10 bits (léger grain)'], ['8', '8 bits'], ['6', '6 bits'], ['5', '5 bits (Game Boy)'], ['4', '4 bits'], ['3', '3 bits (très granuleux)']] },
      { key: 'volume', label: 'Volume', type: 'range', min: 0.1, max: 4, step: 0.05, fmt: pct, hint: 'Au-delà de 100 % : renforce un son discret (nappe filtrée, percussion courte)' },
    ],
  },
];

/**
 * Réglages lus dans un fichier : seuls les réglages connus sont gardés, nombres ramenés dans leurs
 * limites, choix parmi les valeurs possibles ; le reste prend la valeur par défaut. null si illisible.
 */
function cleanPatch(raw: unknown): Patch | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Record<string, unknown>;
  const out: Patch = { ...DEFAULT_PATCH, wtDraw: [...DEFAULT_PATCH.wtDraw] };
  const o = out as unknown as Record<string, unknown>;
  for (const g of GROUPS) {
    for (const p of g.params) {
      const v = src[p.key];
      if (p.type === 'range') {
        if (typeof v === 'number' && Number.isFinite(v)) o[p.key] = Math.min(p.max, Math.max(p.min, v));
      } else if (p.options.some(([val]) => (p.num ? Number(val) === v : val === v))) o[p.key] = v;
    }
  }
  const d = src.wtDraw;
  if (Array.isArray(d) && d.length === 64 && d.every((x) => typeof x === 'number' && Number.isFinite(x))) out.wtDraw = d.map((x) => Math.max(-1, Math.min(1, x)));
  return out;
}

export interface SoundEditorDeps {
  synth: Synth;
  input: InputManager;
  toast: (msg: string) => void;
  /** liste des sons modifiée (rafraîchir les menus de sons) */
  onChange: () => void;
  onClose: () => void;
  /** son actuellement choisi dans le jeu (rétabli en quittant) */
  currentSound: () => SoundId;
}

export class SoundEditor {
  private patch: Patch = { ...DEFAULT_PATCH };
  /** son de « Mes sons » en cours de modification (null : nouveau son) */
  private editing: string | null = null;
  private dirty = false;
  private active = false;
  private raf = 0;
  private unsub: (() => void) | null = null;
  private inputs = new Map<keyof Patch, { el: HTMLInputElement | HTMLSelectElement; out?: HTMLElement }>();
  private held = new Set<number>();

  constructor(private deps: SoundEditorDeps) {
    setCustomSounds(loadCustomSounds());
    this.buildPanels();
    this.buildKeys();
    this.bind();
    this.bindDraw();
    window.addEventListener('resize', () => this.active && (this.drawWavetable(), this.drawPad()));
  }

  /** Les sons enregistrés (pour les menus) */
  list(): CustomSound[] {
    return loadCustomSounds();
  }

  open(id?: string) {
    this.active = true;
    const mine = loadCustomSounds();
    const x = id ? mine.find((m) => m.id === id) : undefined;
    if (x) this.load({ ...DEFAULT_PATCH, ...x.patch }, x.id, x.name);
    else if (!this.editing && !this.dirty) this.load({ ...DEFAULT_PATCH, ...PATCH_PRESETS[1].patch }, null, 'Mon son');
    this.renderList();
    this.deps.synth.unlock();
    this.deps.synth.setSound('c:__edit');
    this.unsub = this.deps.input.onNote((m, on, vel) => this.play(m, on, vel));
    this.loop();
  }

  close() {
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.unsub?.();
    this.unsub = null;
    this.deps.synth.allOff();
    this.deps.synth.setSound(this.deps.currentSound());
  }

  canLeave(): boolean {
    return !this.dirty || confirm('Quitter sans enregistrer ce son ?');
  }

  // ------------------------------------------------------------------ réglages

  private load(p: Patch, id: string | null, name: string) {
    this.patch = { ...p };
    this.editing = id;
    this.dirty = false;
    $<HTMLInputElement>('snd-name').value = name;
    setEditingPatch(this.patch);
    this.syncInputs();
    this.syncStatus();
  }

  private set(key: keyof Patch, value: number | string | number[]) {
    // première table choisie : l'onde classique est coupée, pour bien entendre la table
    if (key === 'wt' && value !== 'none' && this.patch.wt === 'none' && this.patch.level1 > 0) {
      this.patch.level1 = 0;
      this.deps.toast('L’onde classique est coupée pour bien entendre la table (réglage « Volume de l’onde »).');
    }
    (this.patch as unknown as Record<string, number | string | number[]>)[key] = value;
    setEditingPatch({ ...this.patch });
    this.dirty = true;
    this.syncInputs();
    this.syncStatus();
  }

  private buildPanels() {
    const root = $('snd-panels');
    root.replaceChildren(
      ...GROUPS.map((g) => {
        const fs = document.createElement('fieldset');
        fs.className = 'snd-group';
        const lg = document.createElement('legend');
        lg.textContent = g.title;
        fs.append(lg);
        for (const p of g.params) {
          const row = document.createElement('label');
          row.className = 'snd-row';
          if (p.hint) row.title = p.hint;
          const name = document.createElement('span');
          name.textContent = p.label;
          row.append(name);
          if (p.type === 'range') {
            const el = document.createElement('input');
            el.type = 'range';
            el.min = String(p.min);
            el.max = String(p.max);
            el.step = String(p.step);
            el.dataset.key = p.key;
            const out = document.createElement('output');
            el.addEventListener('input', () => this.set(p.key, Number(el.value)));
            row.append(el, out);
            this.inputs.set(p.key, { el, out });
          } else {
            const el = document.createElement('select');
            el.dataset.key = p.key;
            el.innerHTML = p.options.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
            el.addEventListener('change', () => {
              this.set(p.key, p.num ? Number(el.value) : el.value);
              el.blur();
            });
            row.append(el);
            this.inputs.set(p.key, { el });
          }
          fs.append(row);
        }
        if (g.wavetable) {
          // table d'ondes : réglages à gauche, ondes en relief et pavé de dessin à droite
          fs.classList.add('wide');
          const left = document.createElement('div');
          left.className = 'snd-wt-params';
          left.append(...[...fs.querySelectorAll('.snd-row')]);
          const right = document.createElement('div');
          right.className = 'snd-wt-visual';
          right.innerHTML = `<canvas id="snd-wt-view" title="Les 8 ondes de la table ; en couleur, l'onde jouée à la position choisie"></canvas>
            <div id="snd-wt-drawbox" class="hidden">
              <canvas id="snd-wt-draw" title="Dessine une période de l'onde à la souris (ou au doigt)"></canvas>
              <div class="snd-wt-tools">
                <button type="button" class="btn small" data-draw="sine">Sinus</button>
                <button type="button" class="btn small" data-draw="saw">Dent de scie</button>
                <button type="button" class="btn small" data-draw="smooth">Lisser</button>
                <button type="button" class="btn small" data-draw="random">Au hasard</button>
              </div>
            </div>`;
          fs.append(left, right);
        }
        return fs;
      }),
    );
  }

  private syncInputs() {
    for (const g of GROUPS) {
      for (const p of g.params) {
        const x = this.inputs.get(p.key)!;
        const v = this.patch[p.key];
        x.el.value = String(v);
        if (p.type === 'range' && x.out) x.out.textContent = p.fmt(Number(v));
      }
    }
    // réglages sans effet grisés (2e onde absente, FM nulle, vibrato nul…)
    const dim = (keys: (keyof Patch)[], off: boolean) => keys.forEach((k) => this.inputs.get(k)!.el.closest('.snd-row')!.classList.toggle('dim', off));
    dim(['oct2', 'detune2', 'mix2'], this.patch.wave2 === 'none');
    dim(['spread'], this.patch.unison < 2);
    dim(['fmRatio'], this.patch.fm <= 0);
    dim(['fdecay'], this.patch.fenv <= 0);
    dim(['vibRate', 'vibDelay'], this.patch.vibDepth <= 0);
    dim(['dropTime'], !this.patch.drop);
    const noWt = this.patch.wt === 'none';
    dim(['wtPos', 'wtLevel', 'wtOct', 'wtWarp', 'wtWarpAmt', 'wtEnv', 'wtEnvTime', 'wtLfo', 'wtLfoRate'], noWt);
    if (!noWt) {
      dim(['wtWarpAmt'], this.patch.wtWarp === 'none');
      dim(['wtEnvTime'], !this.patch.wtEnv);
      dim(['wtLfoRate'], !this.patch.wtLfo);
    }
    $('snd-wt-drawbox').classList.toggle('hidden', this.patch.wt !== 'drawn');
    this.drawWavetable();
    this.drawPad();
  }

  // ------------------------------------------------------------------ table d'ondes : affichage et dessin

  private draft: number[] | null = null;

  /** Les 8 ondes de la table en relief, l'onde de la position mise en évidence */
  private drawWavetable() {
    const c = $<HTMLCanvasElement>('snd-wt-view');
    const W = c.clientWidth;
    const H = c.clientHeight;
    if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0e1d';
    ctx.fillRect(0, 0, W, H);
    if (this.patch.wt === 'none') {
      ctx.fillStyle = '#5b6185';
      ctx.font = '13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Choisis une table pour voir ses ondes', W / 2, H / 2);
      return;
    }
    const frames = wavetableFrames({ ...this.patch, wtDraw: this.draft ?? this.patch.wtDraw });
    const K = frames.length;
    // chaque onde un peu plus haut et plus à droite que la précédente : effet de relief
    const dx = W * 0.035;
    const dy = H * 0.07;
    const w = W - dx * (K - 1) - 16;
    const amp = H * 0.18;
    const pos = this.patch.wtPos * (K - 1);
    const line = (f: number[], k: number, color: string, width: number) => {
      const x0 = 8 + dx * k;
      const y0 = H - amp - 8 - dy * k;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let j = 0; j <= 128; j++) {
        const v = f[Math.floor((j / 128) * (f.length - 1))];
        const x = x0 + (j / 128) * w;
        const y = y0 - v * amp;
        if (j) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    };
    for (let k = K - 1; k >= 0; k--) line(frames[k], k, `rgba(154,161,199,${0.18 + 0.05 * (K - k)})`, 1);
    // onde jouée : mélange des deux ondes voisines
    const a = Math.floor(pos);
    const b = Math.min(K - 1, a + 1);
    const t = pos - a;
    const cur = frames[a].map((v, j) => v * (1 - t) + frames[b][j] * t);
    line(cur, pos, '#8f9bff', 2.5);
  }

  /** Pavé de dessin de l'onde (table « Dessinée ») */
  private drawPad() {
    if (this.patch.wt !== 'drawn') return;
    const c = $<HTMLCanvasElement>('snd-wt-draw');
    const W = c.clientWidth;
    const H = c.clientHeight;
    if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0e1d';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
    const d = this.draft ?? this.patch.wtDraw;
    ctx.fillStyle = 'rgba(108,124,255,0.35)';
    const bw = W / d.length;
    d.forEach((v, i) => ctx.fillRect(i * bw, H / 2, bw - 1, -v * (H / 2 - 4)));
    ctx.strokeStyle = '#8f9bff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    d.forEach((v, i) => {
      const x = (i + 0.5) * bw;
      const y = H / 2 - v * (H / 2 - 4);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.stroke();
  }

  private bindDraw() {
    const c = $<HTMLCanvasElement>('snd-wt-draw');
    let last: number | null = null;
    const at = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      const i = Math.max(0, Math.min(63, Math.floor(((e.clientX - r.left) / r.width) * 64)));
      const v = Math.max(-1, Math.min(1, 1 - ((e.clientY - r.top) / r.height) * 2));
      return { i, v: Math.round(v * 1000) / 1000 };
    };
    const paint = (e: PointerEvent) => {
      const d = (this.draft ??= [...this.patch.wtDraw]);
      const { i, v } = at(e);
      // on relie au point précédent : pas de trou si la souris va vite
      const from = last ?? i;
      for (let k = Math.min(from, i); k <= Math.max(from, i); k++) d[k] = v;
      last = i;
      this.drawPad();
      this.drawWavetable();
    };
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      last = null;
      paint(e);
    });
    c.addEventListener('pointermove', (e) => {
      if (this.draft) paint(e);
    });
    const end = () => {
      if (!this.draft) return;
      const d = this.draft;
      this.draft = null;
      last = null;
      this.set('wtDraw', d);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    $('snd-wt-drawbox').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-draw]');
      if (!b) return;
      const cur = this.patch.wtDraw;
      const r3 = (x: number) => Math.round(x * 1000) / 1000;
      const shapes: Record<string, () => number[]> = {
        sine: () => cur.map((_, i) => r3(Math.sin((2 * Math.PI * i) / 64))),
        saw: () => cur.map((_, i) => r3(1 - (2 * i) / 63)),
        smooth: () => cur.map((_, i) => r3((cur[(i + 63) % 64] + 2 * cur[i] + cur[(i + 1) % 64]) / 4)),
        random: () => {
          let v = 0;
          return cur.map(() => r3((v = Math.max(-1, Math.min(1, v + (Math.random() - 0.5) * 0.6)))));
        },
      };
      this.set('wtDraw', shapes[b.dataset.draw!]());
      this.demo();
    });
  }

  private syncStatus() {
    $('snd-status').textContent = (this.editing ? 'Modification d’un de tes sons' : 'Nouveau son') + (this.dirty ? ' · non enregistré' : '');
    $<HTMLButtonElement>('snd-delete').disabled = !this.editing;
    $<HTMLButtonElement>('snd-dup').disabled = !this.editing;
    $<HTMLButtonElement>('snd-export-one').disabled = !this.editing || this.dirty;
    $<HTMLButtonElement>('snd-export-all').disabled = !loadCustomSounds().length;
  }

  /** Un son au hasard, dans des réglages qui restent musicaux */
  private random() {
    const r = Math.random;
    const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)];
    const waves = WAVES.map((w) => w[0]) as Patch['wave1'][];
    const pad = r() < 0.3;
    const p: Patch = {
      ...DEFAULT_PATCH,
      wave1: pick(waves),
      unison: pick([1, 1, 2, 3, 5, 7]),
      spread: Math.round(5 + r() * 25),
      wave2: r() < 0.5 ? 'none' : pick(waves),
      oct2: pick([-1, 0, 0, 1]),
      detune2: Math.round((r() - 0.5) * 30),
      mix2: Math.round(r() * 10) / 10,
      sub: r() < 0.3 ? 0.4 : 0,
      noise: r() < 0.15 ? 0.3 : 0,
      fm: r() < 0.25 ? Math.round(r() * 60) / 10 : 0,
      fmRatio: pick([1, 2, 3, 3.5, 4, 7]),
      filter: pick(['lowpass', 'lowpass', 'lowpass', 'bandpass']) as Patch['filter'],
      cutoff: Math.round((0.3 + r() * 0.65) * 100) / 100,
      reso: Math.round(r() * 10),
      fenv: r() < 0.5 ? Math.round(r() * 10) / 10 : 0,
      fdecay: Math.round((0.05 + r() * 0.6) * 100) / 100,
      attack: pad ? 0.3 + r() : r() * 0.03,
      decay: Math.round((0.1 + r() * 1.2) * 100) / 100,
      sustain: r() < 0.3 ? 0 : Math.round((0.4 + r() * 0.6) * 100) / 100,
      release: pad ? 0.8 + r() : 0.05 + r() * 0.4,
      vibDepth: r() < 0.3 ? 0.15 : 0,
      drop: r() < 0.15 ? pick([-12, 12, 24]) : 0,
      chorus: r() < 0.5 ? 0.5 : 0,
      echo: r() < 0.3 ? 0.3 : 0,
      reverb: Math.round(r() * 10) / 10,
      bits: r() < 0.25 ? pick([4, 5, 6, 8]) : 16,
    };
    this.load(p, null, 'Son surprise');
    this.dirty = true;
    this.syncStatus();
    this.demo();
  }

  // ------------------------------------------------------------------ « Mes sons »

  private renderList() {
    const mine = loadCustomSounds();
    const box = $('snd-mine');
    box.replaceChildren(
      ...(mine.length
        ? mine.map((m) => {
            const b = document.createElement('button');
            b.className = 'snd-item' + (m.id === this.editing ? ' on' : '');
            b.textContent = m.name;
            b.addEventListener('click', () => {
              if (this.dirty && !confirm('Abandonner les changements de ce son ?')) return;
              this.load({ ...DEFAULT_PATCH, ...m.patch }, m.id, m.name);
              this.renderList();
              this.demo();
            });
            return b;
          })
        : [Object.assign(document.createElement('p'), { className: 'muted small', textContent: 'Aucun son enregistré pour l’instant.' })]),
    );
  }

  private save() {
    const name = $<HTMLInputElement>('snd-name').value.trim() || 'Mon son';
    const mine = loadCustomSounds();
    const id = this.editing ?? `c:${Date.now().toString(36)}`;
    const i = mine.findIndex((m) => m.id === id);
    const item: CustomSound = { id, name: name.slice(0, 40), patch: { ...this.patch } };
    if (i >= 0) mine[i] = item;
    else mine.push(item);
    if (!saveCustomSounds(mine)) {
      this.deps.toast('Le son n’a pas pu être enregistré (espace plein ?).');
      return;
    }
    setCustomSounds(mine);
    setEditingPatch(this.patch);
    this.editing = id;
    this.dirty = false;
    this.renderList();
    this.syncStatus();
    this.deps.onChange();
    this.deps.toast(`« ${item.name} » est enregistré dans Mes sons.`);
  }

  private remove() {
    if (!this.editing) return;
    const mine = loadCustomSounds();
    const x = mine.find((m) => m.id === this.editing);
    if (!x || !confirm(`Supprimer le son « ${x.name} » ? Les morceaux qui l’utilisent joueront un piano doux.`)) return;
    const rest = mine.filter((m) => m.id !== this.editing);
    saveCustomSounds(rest);
    setCustomSounds(rest);
    setEditingPatch(this.patch);
    this.editing = null;
    this.dirty = true;
    this.renderList();
    this.syncStatus();
    this.deps.onChange();
  }

  // ------------------------------------------------------------------ fichiers de sons

  /** Fichier de sons : à garder, à copier sur un autre ordinateur ou à partager */
  private exportSounds(list: CustomSound[], name: string) {
    if (!list.length) return;
    const data = { format: SOUND_FILE_FORMAT, version: 1, sounds: list.map((x) => ({ name: x.name, patch: x.patch })) };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const base = `Piano Rythme - ${name}`.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    this.deps.toast(list.length > 1 ? `${list.length} sons enregistrés dans un fichier.` : `« ${list[0].name} » enregistré dans un fichier.`);
  }

  /** Ajoute les sons d'un fichier (réglages vérifiés un par un ; pas de doublon) */
  private async importSounds(file: File) {
    let data: unknown;
    try {
      if (file.size > 2_000_000) throw new Error('trop gros');
      data = JSON.parse(await file.text());
    } catch {
      this.deps.toast('Ce fichier n’est pas un fichier de sons de Piano Rythme.');
      return;
    }
    const raw = (data as { format?: unknown; sounds?: unknown })?.sounds;
    if ((data as { format?: unknown })?.format !== SOUND_FILE_FORMAT || !Array.isArray(raw)) {
      this.deps.toast('Ce fichier n’est pas un fichier de sons de Piano Rythme.');
      return;
    }
    const mine = loadCustomSounds();
    const same = (a: Patch, b: Patch) => JSON.stringify(a) === JSON.stringify(b);
    let added = 0;
    let skipped = 0;
    for (const item of raw.slice(0, 200)) {
      const patch = cleanPatch((item as { patch?: unknown })?.patch);
      const nm = String((item as { name?: unknown })?.name ?? '').trim().slice(0, 40) || 'Son importé';
      if (!patch) {
        skipped++;
        continue;
      }
      // déjà là (même nom, mêmes réglages) : rien à faire
      if (mine.some((m) => m.name === nm && same({ ...DEFAULT_PATCH, ...m.patch }, patch))) {
        skipped++;
        continue;
      }
      // même nom, réglages différents : le son importé prend un nom distinct
      let name = nm;
      for (let k = 2; mine.some((m) => m.name === name); k++) name = `${nm} (${k})`;
      mine.push({ id: `c:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, patch });
      added++;
    }
    if (added && !saveCustomSounds(mine)) {
      this.deps.toast('Les sons n’ont pas pu être enregistrés (espace plein ?).');
      return;
    }
    setCustomSounds(mine);
    setEditingPatch(this.patch);
    this.renderList();
    this.syncStatus();
    if (added) this.deps.onChange();
    this.deps.toast(
      added
        ? `${added} son${added > 1 ? 's' : ''} ajouté${added > 1 ? 's' : ''} à Mes sons${skipped ? ` (${skipped} déjà présent${skipped > 1 ? 's' : ''} ou illisible${skipped > 1 ? 's' : ''})` : ''}.`
        : 'Aucun nouveau son : ils sont déjà tous dans Mes sons.',
    );
  }

  private duplicate() {
    if (!this.editing) return;
    this.editing = null;
    $<HTMLInputElement>('snd-name').value = `${$<HTMLInputElement>('snd-name').value} (copie)`;
    this.dirty = true;
    this.renderList();
    this.syncStatus();
  }

  // ------------------------------------------------------------------ écoute

  private play(midi: number, on: boolean, vel = 90) {
    if (!this.active) return;
    const s = this.deps.synth;
    s.unlock();
    if (on) {
      s.noteOn(midi, vel);
      this.held.add(midi);
    } else {
      s.noteOff(midi);
      this.held.delete(midi);
    }
    this.syncKeys();
  }

  /** Petite phrase pour entendre le son */
  private demo() {
    const s = this.deps.synth;
    s.unlock();
    [60, 64, 67, 72, 67].forEach((m, k) => window.setTimeout(() => this.active && s.noteOn(m, 90, k === 4 ? 0.9 : 0.25), k * 220));
  }

  /** Clavier à l'écran : deux octaves, Do2 à Do4 */
  private buildKeys() {
    const box = $('snd-keys');
    const whites: number[] = [];
    for (let m = 48; m <= 72; m++) if (!isBlack(m)) whites.push(m);
    const w = 100 / whites.length;
    const els: HTMLElement[] = [];
    for (let m = 48; m <= 72; m++) {
      const k = document.createElement('div');
      k.className = isBlack(m) ? 'snd-key black' : 'snd-key';
      k.dataset.m = String(m);
      if (isBlack(m)) {
        const i = whites.indexOf(m - 1);
        k.style.left = `${(i + 1) * w - w * 0.3}%`;
        k.style.width = `${w * 0.6}%`;
      } else {
        const i = whites.indexOf(m);
        k.style.left = `${i * w}%`;
        k.style.width = `${w}%`;
        if (m % 12 === 0) k.textContent = `${frName(m)}${octave(m)}`;
      }
      els.push(k);
    }
    box.replaceChildren(...els.filter((e) => !e.classList.contains('black')), ...els.filter((e) => e.classList.contains('black')));
    const down = new Map<number, number>();
    box.addEventListener('pointerdown', (e) => {
      const k = (e.target as HTMLElement).closest<HTMLElement>('.snd-key');
      if (!k) return;
      box.setPointerCapture(e.pointerId);
      const m = Number(k.dataset.m);
      down.set(e.pointerId, m);
      this.play(m, true, 95);
    });
    const up = (e: PointerEvent) => {
      const m = down.get(e.pointerId);
      if (m === undefined) return;
      down.delete(e.pointerId);
      this.play(m, false);
    };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
  }

  private syncKeys() {
    document.querySelectorAll<HTMLElement>('#snd-keys .snd-key').forEach((k) => k.classList.toggle('on', this.held.has(Number(k.dataset.m))));
  }

  /** Oscilloscope : l'onde produite, en direct */
  private loop = () => {
    if (!this.active) return;
    this.raf = requestAnimationFrame(this.loop);
    const c = $<HTMLCanvasElement>('snd-scope');
    const dpr = window.devicePixelRatio || 1;
    const W = c.clientWidth;
    const H = c.clientHeight;
    if (!W || !H) return;
    if (c.width !== Math.round(W * dpr)) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0e1d';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(0, H / 2);
    ctx.lineTo(W, H / 2);
    ctx.stroke();
    const an = this.deps.synth.tap();
    const buf = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(buf);
    // départ sur un passage par zéro montant : l'onde reste immobile à l'écran
    let i0 = 0;
    for (let i = 1; i < buf.length / 2; i++) if (buf[i - 1] < 0 && buf[i] >= 0) { i0 = i; break; }
    const n = Math.min(buf.length - i0, 1024);
    ctx.strokeStyle = '#6c7cff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * W;
      const y = H / 2 - buf[i0 + i] * H * 0.9;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  };

  private bind() {
    $('snd-presets').replaceChildren(
      ...PATCH_PRESETS.map((pr) => {
        const b = document.createElement('button');
        b.className = 'snd-item';
        b.textContent = pr.name;
        b.addEventListener('click', () => {
          if (this.dirty && !confirm('Abandonner les changements de ce son ?')) return;
          this.load({ ...DEFAULT_PATCH, ...pr.patch }, null, pr.name);
          this.dirty = true;
          this.renderList();
          this.syncStatus();
          this.demo();
        });
        return b;
      }),
    );
    // banque de sons : on part d'une copie, enregistrée ensuite dans « Mes sons »
    const bank = $<HTMLSelectElement>('snd-bank');
    const list = factorySounds();
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    bank.innerHTML =
      '<option value="">Choisir un son…</option>' +
      [...new Set(list.map((x) => x.group))]
        .map((g) => `<optgroup label="${esc(g)}">` + list.filter((x) => x.group === g).map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join('') + '</optgroup>')
        .join('');
    bank.addEventListener('change', () => {
      const f = list.find((x) => x.id === bank.value);
      bank.value = '';
      bank.blur();
      if (!f || (this.dirty && !confirm('Abandonner les changements de ce son ?'))) return;
      this.load({ ...f.patch, wtDraw: [...f.patch.wtDraw] }, null, `${f.label} (copie)`);
      this.dirty = true;
      this.renderList();
      this.syncStatus();
      this.demo();
    });
    $('snd-random').addEventListener('click', () => this.random());
    $('snd-save').addEventListener('click', () => this.save());
    $('snd-delete').addEventListener('click', () => this.remove());
    $('snd-dup').addEventListener('click', () => this.duplicate());
    $('snd-export-one').addEventListener('click', () => {
      const x = loadCustomSounds().find((m) => m.id === this.editing);
      if (x) this.exportSounds([x], x.name);
    });
    $('snd-export-all').addEventListener('click', () => this.exportSounds(loadCustomSounds(), 'mes sons'));
    $<HTMLInputElement>('snd-import').addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      input.value = '';
      if (file) await this.importSounds(file);
    });
    $('snd-demo').addEventListener('click', () => this.demo());
    $('snd-back').addEventListener('click', () => {
      if (this.canLeave()) this.deps.onClose();
    });
    $<HTMLInputElement>('snd-name').addEventListener('input', () => {
      this.dirty = true;
      this.syncStatus();
    });
  }
}
