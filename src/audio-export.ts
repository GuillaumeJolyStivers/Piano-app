/**
 * Export d'un morceau en fichier audio (WAV, MP3) : le synthé de l'app « enregistre » le morceau
 * hors ligne (plus vite que le temps réel), avec les mêmes sons que dans le jeu, puis le résultat
 * est encodé. Le MP3 est encodé dans un processus à part pour ne pas figer la page.
 */
import { Synth, type SoundId } from './synth';
import type { Song } from './types';

const RATE = 44100;
const TAIL = 2.5; // secondes de résonance après la dernière note
const CHUNK = 1; // secondes de morceau programmées à la fois
const PEAK = 0.89; // niveau maximal (-1 dB)

export interface RenderOptions {
  /** sonorité des mains (et de l'accompagnement sans instruments d'origine) */
  sound: SoundId;
  /** jouer l'accompagnement du morceau */
  accompaniment: boolean;
  /** instruments d'origine des pistes MIDI */
  midiSounds: boolean;
  /** pistes coupées dans le menu des pistes */
  muted: Set<number>;
  /** fréquence d'échantillonnage (44 100 Hz par défaut ; 48 000 pour l'Opus) */
  rate?: number;
}

/** Enregistrement du morceau (stéréo, 44,1 kHz par défaut). onProgress : 0..1 */
export async function renderSong(song: Song, live: Synth, o: RenderOptions, onProgress: (p: number) => void): Promise<AudioBuffer> {
  type Ev = { at: number; midi: number; vel: number; dur: number; light: boolean; sound?: import('./synth').TrackSound };
  const events: Ev[] = song.notes.map((n) => ({ at: n.time, midi: n.midi, vel: 80, dur: n.dur, light: false }));
  if (o.accompaniment) {
    const last = new Map<string, number>();
    for (const b of song.backing ?? []) {
      if (b.tr !== undefined && o.muted.has(b.tr)) continue;
      const track = b.tr !== undefined ? song.tracks?.[b.tr] : undefined;
      const drums = track?.sound === 'drums';
      const sound = drums || (track && o.midiSounds) ? track!.sound : undefined;
      // même note lancée au même instant par une autre piste au même son : une seule fois (comme le jeu)
      const key = `${sound ?? ''}:${b.midi}`;
      const prev = last.get(key);
      if (prev !== undefined && Math.abs(b.time - prev) < 0.03) continue;
      last.set(key, b.time);
      events.push({ at: b.time, midi: b.midi, vel: Math.round((b.vel ?? 70) * (drums ? 0.5 : 0.6)), dur: b.dur, light: true, sound });
    }
  }
  if (!events.length) throw new Error('Ce morceau ne contient aucune note.');
  events.sort((a, b) => a.at - b.at);
  // un petit silence au début, pour que la première attaque ne soit pas coupée
  const lead = 0.2;
  const end = Math.max(...events.map((e) => e.at + e.dur)) + lead + TAIL;
  // échantillons nécessaires (piano à queue, piano 16-bit) chargés d'abord dans le synthé de l'app
  const needed = new Set<SoundId>([o.sound]);
  for (const e of events) if (e.sound && e.sound !== 'drums') needed.add(e.sound);
  for (const id of needed) await live.prepare(id);

  const rate = o.rate ?? RATE;
  const ctx = new OfflineAudioContext(2, Math.ceil(end * rate), rate);
  const s = Synth.offlineFrom(live, ctx, o.sound);
  // les notes sont placées au fur et à mesure (par tranches d'une seconde) : placées toutes d'avance,
  // des milliers de voix seraient calculées pendant tout l'enregistrement et il n'en finirait plus
  let next = 0;
  const schedule = (until: number) => {
    for (; next < events.length && events[next].at + lead < until; next++) {
      const e = events[next];
      s.noteOn(e.midi, e.vel, e.dur, { at: e.at + lead, light: e.light, sound: e.sound });
    }
  };
  schedule(CHUNK);
  for (let k = 1; k * CHUNK < end; k++) {
    const t = k * CHUNK - 0.1;
    ctx.suspend(t).then(
      () => {
        schedule((k + 1) * CHUNK);
        onProgress(t / end);
        void ctx.resume();
      },
      () => {},
    );
  }
  const buf = await ctx.startRendering();
  // pas de saturation : si le morceau dépasse le maximum, tout est baissé d'autant
  let peak = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) for (const v of buf.getChannelData(c)) peak = Math.max(peak, Math.abs(v));
  if (peak > PEAK) for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] *= PEAK / peak;
  }
  onProgress(1);
  return buf;
}

/** WAV 16 bits stéréo */
export function encodeWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels;
  const n = buf.length;
  const data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o: number, t: string) => [...t].forEach((c, i) => data.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  data.setUint32(4, 36 + n * ch * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, ch, true);
  data.setUint32(24, buf.sampleRate, true);
  data.setUint32(28, buf.sampleRate * ch * 2, true);
  data.setUint16(32, ch * 2, true);
  data.setUint16(34, 16, true);
  str(36, 'data');
  data.setUint32(40, n * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, chans[c][i]));
      data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([data.buffer], { type: 'audio/wav' });
}

/** MP3 (192 kbit/s), encodé par LAME (lamejs) dans un processus à part */
export function encodeMp3(buf: AudioBuffer, onProgress: (p: number) => void): Promise<Blob> {
  const w = new Worker(new URL('./mp3.worker.ts', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    w.onmessage = (e: MessageEvent<{ type: 'progress'; pct: number } | { type: 'done'; data: ArrayBuffer[] }>) => {
      if (e.data.type === 'progress') onProgress(e.data.pct);
      else {
        w.terminate();
        resolve(new Blob(e.data.data, { type: 'audio/mpeg' }));
      }
    };
    w.onerror = (e) => {
      w.terminate();
      reject(new Error(e.message || "L'encodage MP3 a échoué."));
    };
    const l = buf.getChannelData(0).slice();
    const r = buf.getChannelData(Math.min(1, buf.numberOfChannels - 1)).slice();
    w.postMessage({ left: l, right: r, rate: buf.sampleRate }, [l.buffer, r.buffer]);
  });
}

/** Nom de fichier sans caractères interdits */
export function fileName(title: string, ext: string): string {
  const base = title.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'morceau';
  return `${base}.${ext}`;
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
