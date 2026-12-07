// Banc d'essai de la conversion audio → morceau, sur plusieurs paires MP3 + MIDI d'origine.
// Le MIDI est recalé sur l'audio par morceaux (tempo d'un vrai batteur qui varie), puis on mesure :
// tempo, temps (battue), premiers temps de mesure, accords, mélodie et basse quand le MIDI les a.
import fs from 'fs';
import { createRequire } from 'module';
import { align, corrections, onsetF1, timeAgreement } from './truth.mjs';
import { readUltrastar, readVoiceTrack, alignUltrastar } from './ultrastar.mjs';
const { Midi } = createRequire(new URL('../../../package.json', import.meta.url))('@tonejs/midi');
const M = await import(process.argv[2]);
for (const kv of (process.env.CHSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.CH[k] = JSON.parse(v); }
for (const kv of (process.env.TSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.TEMPO[k] = JSON.parse(v); }
for (const kv of (process.env.BSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.BASS[k] = JSON.parse(v); }
for (const kv of (process.env.CNSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.CN[k] = JSON.parse(v); }
for (const kv of (process.env.VSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.VOICE[k] = JSON.parse(v); }
for (const kv of (process.env.RSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.REP[k] = JSON.parse(v); }
for (const kv of (process.env.XSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.VOX[k] = JSON.parse(v); }
for (const kv of (process.env.ASET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.ARR[k] = JSON.parse(v); }
for (const kv of (process.env.BEATSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.BEAT[k] = JSON.parse(v); }
for (const kv of (process.env.CLSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.CLEAN[k] = JSON.parse(v); }
for (const kv of (process.env.MSET ?? '').split(';').filter(Boolean)) { const [k, v] = kv.split('='); M.MEL[k] = JSON.parse(v); }
if (process.env.MELMODEL) M.setMelodyModel(JSON.parse(fs.readFileSync(process.env.MELMODEL)));
// courbe des attaques audio, calculée comme dans l'app (mono 22 050 Hz)
function fluxOf(dir, name) {
  if (!process.env.NOBT) {
    // probabilité de temps du réseau Beat This (50 trames/s) → courbe à 10 ms
    const bt = JSON.parse(fs.readFileSync(`${dir}/audio/${name}.beatthis.json`));
    const x = new Float32Array(bt.beatLogits.length * 2);
    bt.beatLogits.forEach((l, i) => { const p = 1 / (1 + Math.exp(-l)); x[2 * i] = p; x[2 * i + 1] = p; });
    return x;
  }
  if (process.env.NOFLUX || !M.onsetEnvelope) return undefined;
  const cache = `${dir}/audio/${name}.flux.f32`;
  const b = fs.readFileSync(`${dir}/audio/${name}.wav`);
  // WAV 16 bits stéréo 44,1 kHz → mono 22 050 Hz (moyenne de 2 échantillons)
  const data = b.subarray(b.indexOf('data') + 8); const n = Math.floor(data.length / 8);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < 4; k++) s += data.readInt16LE(i * 8 + k * 2); x[i] = s / 4 / 32768; }
  return M.onsetEnvelope(x, 22050);
}
// attaques dans le grave (grosse caisse, basse), calculées comme dans l'app : sur le mélange mono 22 050 Hz,
// ou, avec séparation (pistes de stemdump.cjs présentes), sur la batterie = mélange − (chant + basse + autres)
function lowOf(dir, name, drums) {
  if (process.env.NOLOW || !M.lowAttacks) return undefined;
  const b = fs.readFileSync(`${dir}/audio/${name}.wav`);
  const data = b.subarray(b.indexOf('data') + 8);
  const st = (k) => `${dir}/audio/${name}.${k}.f32`;
  if (drums && !process.env.LOWMIX && fs.existsSync(st('other'))) {
    const S = ['vocals', 'bass', 'other'].map((k) => { const x = fs.readFileSync(st(k)); return new Float32Array(x.buffer, x.byteOffset, x.length / 4); });
    const n = Math.min(Math.floor(data.length / 4), ...S.map((x) => x.length));
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = (data.readInt16LE(i * 4) + data.readInt16LE(i * 4 + 2)) / 2 / 32768 - S[0][i] - S[1][i] - S[2][i];
    return M.lowAttacks(x, 44100);
  }
  const n = Math.floor(data.length / 8);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < 4; k++) s += data.readInt16LE(i * 8 + k * 2); x[i] = s / 4 / 32768; }
  return M.lowAttacks(x, 22050);
}
const dir = process.argv[3];
const only = process.argv[4] ? process.argv[4].split(',') : null;
const modes = (process.argv[5] ?? 'A,B').split(',');
const SONGS = [
  { id: 'tea', midi: 'th06/th06_06.mid', audio: 'tea150', end: 149, melody: [17], bass: [16] },
  { id: 'sky', midi: 'sky/skyfall.mid', audio: 'skyfall90', end: 89, melody: [], bass: [1], ustar: 'skyfall' },
  { id: 'ymca', midi: 'ymca/ymca.mid', audio: 'ymca150', end: 149, melody: [], bass: [12], transpose: 1, ustar: 'ymca' },
  { id: 'funky', midi: 'funky/funky.mid', audio: 'funky150', end: 149, melody: [], bass: [2] },
  // morceaux de synthèse (data-prep/make-meters.cjs, joués par l'app) : mesures 3/4, 6/8 et 4/4
  { id: 'valse', midi: 'synth/valse.mid', audio: 'valse', end: 58, melody: [0], bass: [1], midiBars: true },
  { id: 'sixhuit', midi: 'synth/sixhuit.mid', audio: 'sixhuit', end: 36, melody: [0], bass: [1], midiBars: true },
  { id: 'quatre', midi: 'synth/quatre.mid', audio: 'quatre', end: 70, melody: [0], bass: [1], midiBars: true },
];
const FR = ['Do','Do#','Ré','Mib','Mi','Fa','Fa#','Sol','Lab','La','Sib','Si'];
const pct = (x) => (x * 100).toFixed(0).padStart(3) + '%';
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

function fMeasure(ref, est, tol = 0.07) {
  const used = new Set(); let hit = 0;
  for (const r of ref) { let bj = -1, bd = tol; est.forEach((e, j) => { const d = Math.abs(e - r); if (d <= bd && !used.has(j)) { bd = d; bj = j; } }); if (bj >= 0) { used.add(bj); hit++; } }
  const p = est.length ? hit / est.length : 0, r = ref.length ? hit / ref.length : 0;
  return p + r ? 2 * p * r / (p + r) : 0;
}

// Diagnostic de la main gauche (BASSDBG=1) : créneaux de la main gauche au niveau moyen (une note par
// demi-mesure, une par mesure à 3 temps), justesse au début de chaque créneau, causes des erreurs et
// trois oracles (la note qu'un tricheur prendrait) :
// - densité : la basse de référence la plus présente dans le créneau (plafond d'une note par créneau) ;
// - sélection : la bonne note si elle figure parmi les notes graves entendues (piste basse brute et
//   mélange), sinon la note actuelle ;
// - repli : fondamentale de l'accord de référence (ce que vaudrait le repli avec des accords parfaits) ;
//   et repli actuel : fondamentale des accords de l'app.
let lastBass = null;
function bassDiag(a, L, bassA, stems, toA, back, refChord, S) {
  const beat = 60 / a.bpm, B = a.beatsPerBar || 4, step = beat * (B === 3 ? 3 : 2);
  const scale = M.scaleOf(a.key);
  const heard = [...(stems?.bass ?? []), ...a.raw.map(back).filter((n) => n.midi < 55)];
  const slots = [];
  let dbgN = 0;
  for (let t = a.downbeat; t < a.duration - 0.05; t += step) {
    const t0 = toA(t), t1 = toA(t + step);
    if (t0 < 3 || t0 > S.end - 0.5) continue;
    // basse de référence : celle qui sonne au début du créneau (ou démarre juste après), sinon la plus présente
    const ov = (n) => Math.min(t1, n.time + n.dur) - Math.max(t0, n.time);
    const inSlot = bassA.filter((n) => ov(n) > 0.02);
    if (!inSlot.length) continue;
    const atStart = inSlot.filter((n) => n.time <= t0 + 0.1 && n.time + n.dur > t0 + 0.05);
    const ref = (atStart.length ? atStart : inSlot).reduce((x, y) => (ov(y) > ov(x) ? y : x));
    const dom = inSlot.reduce((x, y) => (ov(y) > ov(x) ? y : x));
    const lh = L.filter((h) => t0 + 0.05 >= h.time && t0 + 0.05 < h.time + h.dur + 0.03);
    const lhPc = lh.length ? lh.reduce((x, y) => (y.midi < x.midi ? y : x)).midi % 12 : null;
    const cands = heard.filter((n) => (n.time <= t0 + 0.06 && n.time + n.dur > t0 + 0.1) || (n.time > t0 - 0.06 && n.time < t0 + (t1 - t0) * 0.5));
    const m = (t + 0.02);
    const appC = a.chords.find((x) => m >= x.start && m < x.end);
    const rc = refChord(t0 + 0.1);
    if (process.env.BASSDBG === '2' && lhPc !== ref.midi % 12 && dbgN++ < 25) console.log(`   ${t0.toFixed(1)}s réf ${FR[ref.midi % 12]}${ref.midi} (${inSlot.map((n) => FR[n.midi % 12] + n.midi).join(' ')}) | main gauche ${lhPc === null ? '—' : FR[lhPc]} | accord ${appC ? FR[appC.root] + (appC.minor ? 'm' : '') : '—'} | piste : ${(a.bassSrc ?? []).map(back).filter((n) => (n.time <= t0 + 0.06 && n.time + n.dur > t0 + 0.1) || (n.time > t0 - 0.06 && n.time < t0 + (t1 - t0) * 0.5)).map((n) => `${FR[n.midi % 12]}${n.midi}@${(n.time - t0).toFixed(2)}+${n.dur.toFixed(2)}×${(n.amp ?? 1).toFixed(2)}`).join(' ')}`);
    slots.push({ t0, ref: ref.midi % 12, dom: dom.midi % 12, lhPc, heard: cands.some((n) => n.midi % 12 === ref.midi % 12), any: cands.length > 0, appRoot: appC ? appC.root : null, refRoot: rc ? rc.root : null });
  }
  const n = slots.length || 1;
  const P = (k) => `${Math.round((100 * k) / n)} %`;
  let ok = 0, chg = 0, okChg = 0, empty = 0, outKey = 0, inKey = 0, prev = null;
  const cause = { 'non entendue': 0, 'entendue mais mal choisie': 0, 'accord de l\'app faux': 0, 'renversement (fondamentale juste, basse autre)': 0, 'trou': 0 };
  let oDens = 0, oSel = 0, oRep = 0, oApp = 0, heardOk = 0;
  for (const s of slots) {
    const good = s.lhPc === s.ref;
    if (good) ok++;
    if (prev !== null && s.ref !== prev) { chg++; if (good) okChg++; }
    prev = s.ref;
    if (s.lhPc === null) empty++;
    else if (!good) { if (scale.has(s.lhPc)) inKey++; else outKey++; }
    if (!good) {
      if (s.lhPc === null) cause['trou']++;
      else if (a.bassSrc?.length) cause[s.heard ? 'entendue mais mal choisie' : 'non entendue']++;
      else if (s.appRoot !== null && s.refRoot !== null && s.appRoot === s.refRoot) cause['renversement (fondamentale juste, basse autre)']++;
      else if (s.heard) cause['entendue mais mal choisie']++;
      else cause['accord de l\'app faux']++;
    }
    if (s.dom === s.ref) oDens++;
    if (s.heard) heardOk++;
    if (s.heard || good) oSel++;
    if (s.refRoot === s.ref) oRep++;
    if (s.appRoot === s.ref) oApp++;
  }
  lastBass = { slot: ok / n, chg: okChg / Math.max(1, chg) };
  return `\n          main gauche (BASSDBG) : ${slots.length} créneaux, justes ${P(ok)}, aux changements de basse ${Math.round((100 * okChg) / Math.max(1, chg))} % (${chg}), vides ${P(empty)}, fausses dans la gamme ${P(inKey)} / hors gamme ${P(outKey)}` +
    ` | part de la piste basse ${a.bassShare === undefined ? '—' : a.bassShare.toFixed(2)}${a.bassSrc?.length ? ' (gardée)' : ''}` +
    `\n          erreurs : ${Object.entries(cause).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · ')}` +
    `\n          oracles : densité ${P(oDens)} · sélection ${P(oSel)} (bonne note entendue ${P(heardOk)}) · repli accords parfaits ${P(oRep)} · repli accords de l'app ${P(oApp)}`;
}

const results = [];
for (const S of SONGS) {
  if (only && !only.includes(S.id)) continue;
  const midi = new Midi(fs.readFileSync(`${dir}/${S.midi}`));
  const tracks = midi.tracks.map((t, i) => ({ t, i })).filter(({ t }) => t.notes.length && !t.instrument.percussion);
  const tp = S.transpose ?? 0;
  const pick0 = (ids) => tracks.filter(({ i }) => ids.includes(i)).flatMap(({ t }) => t.notes.filter((n) => n.velocity > 0.05).map((n) => ({ midi: n.midi + tp, time: n.time, dur: n.duration })));
  const all0 = tracks.filter(({ t }) => t.notes.length > 10).flatMap(({ t }) => t.notes.filter((n) => n.velocity > 0.05).map((n) => ({ midi: n.midi + tp, time: n.time, dur: n.duration })));
  const line = (ns, top) => { ns.sort((a, b) => a.time - b.time); const out = []; for (const n of ns) { const p = out.at(-1); if (p && Math.abs(p.time - n.time) < 0.02) { if (top ? n.midi > p.midi : n.midi < p.midi) out[out.length - 1] = n; } else out.push(n); } return out; };
  const ppq = midi.header.ppq;
  const lastTick = Math.max(...midi.tracks.flatMap((t) => t.notes.map((n) => n.ticks)));
  // temps de référence : l'unité du dénominateur (noire en 4/4 et 3/4, croche en 6/8 : l'app compte
  // aussi les croches en mesure composée)
  const unit = (ppq * 4) / (midi.header.timeSignatures[0]?.timeSignature?.[1] ?? 4);
  const mBeats0 = []; for (let k = 0; k * unit <= lastTick; k++) mBeats0.push(midi.header.ticksToSeconds(k * unit));
  const ts = midi.header.timeSignatures[0]?.timeSignature?.[0] ?? 4;
  // position du 1er temps : d'après la batterie (grosse caisse, cymbale) et la basse, pas les barres
  // de mesure du fichier (certains commencent par une mesure incomplète)
  const w = new Array(ts).fill(0);
  for (const t of midi.tracks) for (const n of t.notes) {
    const b = n.ticks / ppq; if (Math.abs(b - Math.round(b)) > 0.15) continue; const p = Math.round(b) % ts;
    if (t.instrument.percussion) w[p] += n.midi <= 36 ? 1 : n.midi === 49 || n.midi === 57 ? 3 : 0;
    else if (n.midi < 52) w[p] += 1;
  }
  const phase = w.indexOf(Math.max(...w));
  for (const mode of modes) {
    let raw, stems = {};
    if (mode === 'B') { if (!fs.existsSync(`${dir}/audio/${S.audio}.sep.json`)) continue; const sep = JSON.parse(fs.readFileSync(`${dir}/audio/${S.audio}.sep.json`)); raw = M.notesFromModel(sep.frames, sep.onsets, 0.5); stems = M.stemNotes(sep, 0.5);
      const vt = `${dir}/audio/${S.audio}.voicetrack.f32`;
      // comme l'app : voix transcrite par GAME (fichier game-web, sinon game-small) ; VOICESRC=swift pour l'ancien suivi
      const vsrc = process.env.VOICESRC ?? (fs.existsSync(`${dir}/audio/${S.audio}.game-web.json`) ? 'game-web' : 'game-small');
      const gf = vsrc === 'swift' ? null : `${dir}/audio/${S.audio}.${vsrc}.json`;
      if (gf && fs.existsSync(gf)) {
        // voix transcrite par GAME (data-prep/game.py) à la place du suivi SwiftF0 + découpage
        const gn = JSON.parse(fs.readFileSync(gf)).notes;
        // accordage de l'enregistrement : moyenne circulaire des écarts au demi-ton (pondérée par la durée)
        let cs = 0, sn = 0;
        for (const n of gn) { const w = n.end - n.start, ph = 2 * Math.PI * n.pitch; cs += w * Math.cos(ph); sn += w * Math.sin(ph); }
        const tune = process.env.NOTUNE ? 0 : Math.atan2(sn, cs) / (2 * Math.PI);
        if (process.env.TUNEDBG) console.log(`   ${S.id} : accordage GAME ${(tune * 100).toFixed(0)} centièmes`);
        stems.voice = gn.map((n) => { const p = n.pitch - tune; return { midi: Math.round(p), time: n.start, dur: Math.max(0.05, n.end - n.start), amp: 0.8, onset: 0.9, bend: p - Math.round(p) }; });
      } else if (!process.env.NOVOICE && fs.existsSync(vt)) { const b = fs.readFileSync(vt); const a = new Float32Array(b.buffer, b.byteOffset, b.length / 4); const n = a.length / 3; stems.voice = M.voiceNotes({ pitch: a.slice(0, n), confidence: a.slice(n, 2 * n), loudness: a.slice(2 * n) }); } }
    else if (mode === 'P') {
      // reprise piano de Pop2Piano (data-prep/pop2piano.py) ; P2P=composer1…composer21
      const f = `${dir}/audio/${S.audio}.p2p-${process.env.P2P ?? 'composer1'}.json`;
      if (!fs.existsSync(f)) continue;
      raw = JSON.parse(fs.readFileSync(f)).notes.map((n) => ({ midi: n.pitch, time: n.start, dur: Math.max(0.03, n.end - n.start), amp: n.vel / 127, onset: 0.9 }));
    }
    else if (mode === 'M') {
      // MuScriptor (data-prep/muscriptor.py) à la place de Basic Pitch ; MSC=small|medium
      const f = `${dir}/audio/${S.audio}.msc-${process.env.MSC ?? 'small'}.json`;
      if (!fs.existsSync(f)) continue;
      raw = JSON.parse(fs.readFileSync(f)).notes.map((n) => ({ midi: n.pitch, time: n.start, dur: Math.max(0.03, n.end - n.start), amp: 0.6, onset: 0.9, inst: n.inst }));
    }
    else { if (!fs.existsSync(`${dir}/audio/${S.audio}.bp.json`)) continue; const bp = JSON.parse(fs.readFileSync(`${dir}/audio/${S.audio}.bp.json`)); raw = M.notesFromModel(bp.frames, bp.onsets, 0.5); }
    // calage MIDI → audio : décalage global, puis affiné par fenêtres de 20 s ; en mode M, calage fait sur
    // Basic Pitch (comme le mode A) pour comparer les transcriptions sur le même calage
    const bpf = `${dir}/audio/${S.audio}.bp.json`;
    const ar = (mode === 'M' || mode === 'P') && fs.existsSync(bpf) ? (() => { const bp = JSON.parse(fs.readFileSync(bpf)); return M.notesFromModel(bp.frames, bp.onsets, 0.5); })() : raw;
    // écart de vitesse possible entre le MIDI et l'enregistrement : on cherche aussi l'échelle
    let scale = 1, g = 0, bestM = -1;
    if (S.midiBars) {
      // morceau de synthèse joué par l'app : vitesse exacte ; calage sur la première note entendue
      // (le recalage par motifs hésite sur un morceau aussi répétitif)
      // premier son du fichier WAV (indépendant des détecteurs)
      const wb = fs.readFileSync(`${dir}/audio/${S.audio}.wav`);
      const data = wb.subarray(wb.indexOf('data') + 8);
      let i0 = 0;
      for (let i = 0; i + 1 < data.length; i += 4) if (Math.abs(data.readInt16LE(i)) > 600) { i0 = i / 4; break; }
      g = i0 / 44100 - Math.min(...all0.map((n) => n.time));
    } else for (const k of [1, 0.96, 0.97, 0.98, 0.99, 1.01, 1.02, 1.03, 1.04, 1.05]) {
      const r = align(all0.map((n) => ({ ...n, time: n.time * k })), ar.filter((n) => n.time < 70), -40, 40);
      if (r.matched > bestM * 1.05) { bestM = r.matched; scale = k; g = r.offset; }
    }
    const scl = (ns) => ns.map((n) => ({ ...n, time: n.time * scale, dur: n.dur * scale }));
    const all = scl(all0), mBeats = mBeats0.map((t) => t * scale);
    const pick = (ids) => scl(pick0(ids));
    const pts = [];
    for (let c = 10; c < (S.midiBars ? 0 : S.end - 5); c += 5) {
      const r = ar.filter((n) => n.time >= c - 10 && n.time < c + 10);
      const tn = all.filter((n) => n.time + g >= c - 12 && n.time + g < c + 12);
      if (r.length < 20 || tn.length < 20) continue;
      const { offset, matched } = align(tn, r, g - 1.5, g + 1.5);
      if (matched >= 10) pts.push([c - offset, offset]);
    }
    const smooth = pts.map((p, i) => [p[0], median(pts.slice(Math.max(0, i - 2), i + 3).map((q) => q[1]))]);
    const off = (tm) => { if (!smooth.length) return g; if (tm <= smooth[0][0]) return smooth[0][1]; for (let i = 1; i < smooth.length; i++) if (tm <= smooth[i][0]) { const [x0, y0] = smooth[i - 1], [x1, y1] = smooth[i]; return y0 + (y1 - y0) * (tm - x0) / (x1 - x0); } return smooth.at(-1)[1]; };
    const W = (t) => t + off(t);
    const warpN = (ns) => ns.map((n) => { const t = W(n.time); return { ...n, time: t, dur: Math.max(0.02, W(n.time + n.dur) - t) }; }).filter((n) => n.time > 0.5 && n.time < S.end);
    const allA = warpN(all), bassA = warpN(line(pick(S.bass), false));
    // grosse caisse de référence (pistes de percussion, notes 35 et 36)
    const kickA = warpN(scl(midi.tracks.filter((t) => t.instrument.percussion).flatMap((t) => t.notes.filter((n) => (n.midi === 35 || n.midi === 36) && n.velocity > 0.05).map((n) => ({ midi: n.midi, time: n.time, dur: 0.05 })))));
    let melA = warpN(line(pick(S.melody), true));
    // mélodie chantée de référence : fichier UltraStar recalé sur la voix de l'enregistrement
    if (S.ustar && fs.existsSync(`${dir}/ultrastar/${S.ustar}.txt`)) {
      S._us ??= alignUltrastar(readUltrastar(`${dir}/ultrastar/${S.ustar}.txt`).filter((n) => n.time < S.end + 25), readVoiceTrack(`${dir}/audio/${S.audio}.voicetrack.f32`), 20);
      melA = S._us.notes.filter((n) => n.time > 0.5 && n.time < S.end);
    }
    const refBeats = mBeats.map(W).filter((t) => t > 1 && t < S.end - 1);
    // morceaux de synthèse : mesures exactes du fichier (une mesure = numérateur × 4/dénominateur noires)
    const den = midi.header.timeSignatures[0]?.timeSignature?.[1] ?? 4;
    const barTicks = (ts * ppq * 4) / den;
    const refBars = (S.midiBars
      ? Array.from({ length: Math.floor(lastTick / barTicks) + 1 }, (_, k) => midi.header.ticksToSeconds(k * barTicks) * scale)
      : mBeats.filter((_, k) => k % ts === phase)
    ).map(W).filter((t) => t > 1 && t < S.end - 1);
    const offs = smooth.map((p) => p[1]);
    // analyse
    let chordLogits;
    if (!process.env.NOCN) {
      const f = `${dir}/audio/${S.audio}${process.env.CHORDNET === 'stems' && mode === 'B' && fs.existsSync(`${dir}/audio/${S.audio}.bass+other.chordnet.f32`) ? '.bass+other' : ''}.chordnet.f32`;
      const b = fs.readFileSync(f); chordLogits = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
    }
    let downbeat;
    if (!process.env.NODOWN && fs.existsSync(`${dir}/audio/${S.audio}.beatthis.json`)) {
      const bt = JSON.parse(fs.readFileSync(`${dir}/audio/${S.audio}.beatthis.json`));
      if (bt.downLogits) downbeat = Float32Array.from(bt.downLogits);
    }
    if (process.env.TTRACE) M.TEMPO.trace = [];
    S._low ??= {};
    S._low[mode] ??= lowOf(dir, S.audio, mode === 'B');
    // attaques de la piste basse séparée (basse à contretemps), comme l'app
    const bf = `${dir}/audio/${S.audio}.bass.f32`;
    if (mode === 'B' && !process.env.NOLOW && fs.existsSync(bf)) { const x = fs.readFileSync(bf); S._bassLow ??= M.lowAttacks(new Float32Array(x.buffer, x.byteOffset, x.length / 4), 44100, 300); }
    let a = M.analyze(raw, stems, { flux: fluxOf(dir, S.audio), chordLogits, downbeat, low: S._low[mode], bassLow: mode === 'B' ? S._bassLow : undefined });
    if (mode === 'P' && process.env.P2PTOP) {
      // mélodie = voix du dessus de la reprise (la note la plus aiguë de chaque attaque)
      const sky = [];
      for (const n of [...a.raw].sort((x, y) => x.time - y.time || y.midi - x.midi)) {
        const l = sky.at(-1);
        if (l && Math.abs(l.time - n.time) < 0.03) continue;
        sky.push(n);
      }
      a = { ...a, melodySrc: sky };
    }
    if (process.env.TTRACE) { console.log(`   ${S.id} tempos candidats :`); for (const r of [...M.TEMPO.trace].sort((x, y) => y.score - x.score).slice(0, 6)) console.log('     ' + Object.entries(r).map(([k, v]) => `${k} ${Number(v).toFixed(3)}`).join(' | ')); M.TEMPO.trace = null; }
    const beat = 60 / a.bpm;
    const toA = a.toAudio ?? ((t) => t);
    const estBeats = [], estBars = [];
    for (let k = -200; k < 2000; k++) { const tm = a.offset + k * beat; const t = toA(tm); if (t > 1 && t < S.end - 1) estBeats.push(t); }
    for (let k = -100; k < 600; k++) { const t = toA(a.downbeat + k * a.beatsPerBar * beat); if (t > 1 && t < S.end - 1) estBars.push(t); }
    if (process.env.KDBG) {
      // grosse caisse de l'enregistrement : énergie des attaques graves aux temps de référence et aux temps détectés
      M.BEAT.lowW = 1; const save = M.BEAT.fluxW;
      const b = fs.readFileSync(`${dir}/audio/${S.audio}.wav`); const data = b.subarray(b.indexOf('data') + 8); const n = Math.floor(data.length / 8);
      const x = new Float32Array(n); for (let i = 0; i < n; i++) { let s2 = 0; for (let k = 0; k < 4; k++) s2 += data.readInt16LE(i * 8 + k * 2); x[i] = s2 / 4 / 32768; }
      // passe-bas simple (moyenne glissante de 40 échantillons ≈ 550 Hz) puis flux
      const y = new Float32Array(n); let acc = 0; for (let i = 0; i < n; i++) { acc += x[i] - (i >= 40 ? x[i - 40] : 0); y[i] = acc / 40; }
      const fl = M.onsetEnvelope(y, 22050);
      const at = (ts) => ts.reduce((s2, t) => s2 + Math.max(...[-2, -1, 0, 1, 2].map((d) => fl[Math.round(t / 0.01) + d] ?? 0)), 0) / Math.max(1, ts.length);
      const out = [];
      for (let x0 = 0; x0 < S.end; x0 += 10) out.push(`${x0}s réf ${at(refBeats.filter((t) => t >= x0 && t < x0 + 10)).toFixed(2)} / app ${at(estBeats.filter((t) => t >= x0 && t < x0 + 10)).toFixed(2)}`);
      console.log(out.join(' | '));
      M.BEAT.fluxW = save;
    }
    if (process.env.BDBG) {
      const out = [];
      for (let x = 0; x < S.end; x += 10) {
        const rb2 = refBeats.filter((t) => t >= x && t < x + 10), eb = estBeats.filter((t) => t >= x && t < x + 10);
        // écart de phase moyen (en fraction de temps) des temps détectés par rapport aux temps de référence
        const per = 60 / a.bpm; const ph = eb.map((t) => { let d = 1e9; for (const r of rb2) if (Math.abs(t - r) < Math.abs(d)) d = t - r; return d / per; }).filter((d) => Math.abs(d) < 0.6);
        out.push(`${x}s:${pct(fMeasure(rb2, eb))} φ${ph.length ? (ph.reduce((s2, v) => s2 + v, 0) / ph.length).toFixed(2) : '-'}`);
      }
      console.log(out.join('  '));
    }
    const midiBpm = 60 / median(mBeats.slice(1).map((t, i) => t - mBeats[i]));
    const beatF = fMeasure(refBeats, estBeats), barF = fMeasure(refBars, estBars);
    const btf = `${dir}/audio/${S.audio}.beatthis.json`;
    if (process.env.BTCMP && fs.existsSync(btf)) {
      // écart signé (ms) entre nos temps et ceux de Beat This!, et avec la référence
      const bt = JSON.parse(fs.readFileSync(btf));
      const diffs = (A, Bs) => A.map((t) => { let d = 1e9; for (const r of Bs) if (Math.abs(t - r) < Math.abs(d)) d = t - r; return d; }).filter((d) => Math.abs(d) < 0.2).sort((x, y) => x - y);
      const med = (a2) => (a2.length ? Math.round(a2[a2.length >> 1] * 1000) : NaN);
      console.log(`   ${S.id}: nos temps − Beat This ${med(diffs(estBeats, bt.beats))} ms | Beat This − référence ${med(diffs(bt.beats, refBeats))} ms | nos temps − référence ${med(diffs(estBeats, refBeats))} ms`);
    }
    if (process.env.BT && fs.existsSync(btf)) { const bt = JSON.parse(fs.readFileSync(btf)); const inR = (ts) => ts.filter((t) => t > 1 && t < S.end - 1);
      console.log(`   BeatThis ${S.id}: temps F ${pct(fMeasure(refBeats, inR(bt.beats)))} | 1ers temps F ${pct(fMeasure(refBars, inR(bt.downbeats)))} (app : ${pct(beatF)} / ${pct(barF)})`); }
    // accords de référence (fenêtre d'un temps), majeur/mineur, basse privilégiée
    const rb = 60 / midiBpm;
    const refChord = (t) => {
      const c = new Array(12).fill(0); let low = 999, lowPc = -1;
      for (const n of allA) { const ov = Math.min(t + rb / 2, n.time + n.dur) - Math.max(t - rb / 2, n.time); if (ov <= 0) continue; c[n.midi % 12] += ov * (n.midi < 52 ? 2 : 1); if (n.midi < low) { low = n.midi; lowPc = n.midi % 12; } }
      if (c.reduce((s, x) => s + x, 0) < 0.05) return null;
      let best = null, bs = -1e9;
      for (let r = 0; r < 12; r++) for (const minor of [false, true]) { const tones = [r, (r + (minor ? 3 : 4)) % 12, (r + 7) % 12]; const s = tones.reduce((x, p) => x + c[p], 0) - 0.5 * c.reduce((x, v, i) => x + (tones.includes(i) ? 0 : v), 0) + (lowPc === r ? 0.3 : 0); if (s > bs) { bs = s; best = { root: r, minor }; } }
      return best;
    };
    let ok = 0, okRoot = 0, tot = 0; const conf = {};
    for (let t = 2; t < S.end - 1; t += 0.25) {
      const ref = refChord(t); if (!ref) continue;
      const m = a.toMusic ? a.toMusic(t) : t; const c = a.chords.find((x) => m >= x.start && m < x.end); if (!c) continue;
      tot++; if (c.root === ref.root) { okRoot++; if (c.minor === ref.minor) ok++; } else { const k = `${FR[ref.root]}${ref.minor ? 'm' : ''}→${FR[c.root]}${c.minor ? 'm' : ''}`; conf[k] = (conf[k] || 0) + 1; }
    }
    if (process.env.DBG) {
      const [x0, x1] = process.env.DBG.split('-').map(Number); const out = [];
      for (let t = x0; t < x1; t += rb) { const ref = refChord(t); const m = a.toMusic ? a.toMusic(t) : t; const c = a.chords.find((x) => m >= x.start && m < x.end);
        const lab = (z) => z ? FR[z.root] + (z.minor ? 'm' : '') : '-'; const bassN = bassA.filter((n) => t >= n.time - 0.05 && t < n.time + n.dur).map((n) => FR[n.midi % 12]).join('/');
        out.push(`${t.toFixed(1)} ${lab(ref)}${lab(ref) === lab(c) ? '' : ' ≠ ' + lab(c)} [b:${bassN}]`); }
      console.log(out.join(' | '));
    }
    const r = M.arrangeSong(a, { difficulty: 'medium', easyKey: false });
    const back = (n) => { const t = toA(n.time); return { ...n, time: t, dur: toA(n.time + n.dur) - t }; };
    const R = r.notes.filter((n) => n.hand === 'R').map(back), L = r.notes.filter((n) => n.hand === 'L').map(back);
    const row = { song: S.id, mode, bpm: a.bpm, midiBpm: +midiBpm.toFixed(1), beatF, barF, chord: ok / tot, root: okRoot / tot };
    row.meter = a.beatsPerBar; row.refMeter = ts;
    let txt = `${S.id.padEnd(5)}${mode}${a.melodySrc ? '♪' : ' '}| mesure ${a.beatsPerBar}${a.beatsPerBar === ts ? '' : ` (≠ ${ts})`} [${Object.entries(a.meterScores ?? {}).map(([m, v]) => m + ':' + v.toFixed(2)).join(' ')}] | tempo ${String(a.bpm).padStart(3)} (MIDI ${midiBpm.toFixed(0)}) | temps F ${pct(beatF)} | 1ers temps F ${pct(barF)} | accords ${pct(ok / tot)} (fond. ${pct(okRoot / tot)})`;
    {
      // transcription brute (avant analyse) : notes exactes (hauteur, début à 50 ms) contre toutes les notes du
      // MIDI, et part de la mélodie de référence entendue par le modèle
      const rawIn = raw.filter((n) => n.time > 0.5 && n.time < S.end);
      const fa = onsetF1(allA, rawIn, 0.05), fm = melA.length ? onsetF1(melA, rawIn, 0.08) : null;
      row.rawF = fa.f1; row.rawMelRecall = fm?.recall;
      txt += `\n        notes brutes ${rawIn.length} : F1 ${pct(fa.f1)} (préc. ${pct(fa.precision)}, rappel ${pct(fa.recall)})${fm ? ` | mélodie entendue ${pct(fm.recall)}` : ''}`;
      if (process.env.INSTDBG && melA.length && rawIn[0]?.inst) {
        // par instrument reconnu : part de la mélodie de référence et part de ses notes qui sont la mélodie
        const by = {}; for (const n of rawIn) (by[n.inst] ??= []).push(n);
        txt += '\n        par instrument : ' + Object.entries(by).sort((x, y) => y[1].length - x[1].length).slice(0, 6).map(([k, ns]) => { const f = onsetF1(melA, ns, 0.08); return `${k} ${ns.length} (mél. ${pct(f.recall)}, préc. ${pct(f.precision)})`; }).join(' · ');
      }
    }
    if (process.env.MELDBG && melA.length) {
      // mélodie extraite (avant arrangement) : ce qui est manqué, et pourquoi
      const ex = M.extractMelody(a.melodySrc ?? a.raw, a.bpm, a.offset, 2, !!a.melodySrc).map(back).filter((n) => n.time > 0.5 && n.time < S.end);
      const src = (a.melodySrc ?? a.raw).map(back).filter((n) => n.time > 0.5 && n.time < S.end);
      const fe = onsetF1(melA, ex, 0.12), fh = onsetF1(melA, src, 0.08);
      { const st = (ns) => pct(onsetF1(melA, ns.filter((n) => n.time > 0.5 && n.time < S.end), 0.08).recall);
        const m1 = M.mergeFragments(raw), m2 = M.removeGhosts(m1), m3 = M.dropQuiet(m2);
        txt += `\n        mélodie entendue par étape : brut ${st(raw)} → fragments recollés ${st(m1)} → harmoniques ${st(m2)} → notes faibles ${st(m3)} → analyse ${st(src)}`; }
      const why = { 'choisie': 0, 'non entendue': 0, 'entendue, octave': 0, 'entendue, plus aiguë choisie': 0, 'entendue, plus grave choisie': 0, 'entendue, rien choisi': 0 };
      const ranks = { top: 0, notTop: 0, ampMax: 0, ampNot: 0 };
      for (const r of melA) {
        const hit = ex.some((e) => Math.abs(e.time - r.time) < 0.12 && e.midi === r.midi);
        if (hit) { why['choisie']++; continue; }
        const h = src.find((n) => Math.abs(n.time - r.time) < 0.08 && n.midi === r.midi);
        if (!h) { why['non entendue']++; continue; }
        const at = ex.filter((e) => e.time <= r.time + 0.12 && e.time + Math.max(e.dur, 0.1) > r.time - 0.05);
        if (!at.length) why['entendue, rien choisi']++;
        else if (at.some((e) => e.midi % 12 === r.midi % 12)) why['entendue, octave']++;
        else if (at[0].midi > r.midi) why['entendue, plus aiguë choisie']++;
        else why['entendue, plus grave choisie']++;
        const sim = src.filter((n) => Math.abs(n.time - h.time) < 0.06);
        if (sim.every((n) => n.midi <= h.midi)) ranks.top++; else ranks.notTop++;
        if (sim.every((n) => (n.amp ?? 0) <= (h.amp ?? 0))) ranks.ampMax++; else ranks.ampNot++;
      }
      txt += `\n        extraite ${ex.length} notes : F1 ${pct(fe.f1)} (préc. ${pct(fe.precision)}, rappel ${pct(fe.recall)}) ; entendue ${pct(fh.recall)} | ` + Object.entries(why).map(([k, v]) => `${k} ${v}`).join(' · ') + ` | manquées entendues : la plus aiguë ${ranks.top}/${ranks.top + ranks.notTop}, la plus forte ${ranks.ampMax}/${ranks.ampMax + ranks.ampNot}`;
    }
    if (process.env.MDBG && melA.length) {
      const [x0, x1] = process.env.MDBG.split('-').map(Number); const out = [];
      for (let t = x0; t < x1; t += rb / 2) { const nm = (ns) => ns.filter((n) => t >= n.time - 0.03 && t < n.time + n.dur).map((n) => FR[n.midi % 12] + (Math.floor(n.midi / 12) - 1)).join('/') || '-';
        const rr = nm(melA), ee = nm(R); out.push(`${t.toFixed(2)} ${rr}${rr.split('/').some((x) => ee.split('/').some((y) => y.replace(/-?\d+$/, '') === x.replace(/-?\d+$/, ''))) ? ' ✓' : ' ≠ ' + ee}`); }
      console.log(out.join(' | '));
    }
    if (melA.length) { const mt = timeAgreement(melA, R, 3, S.end); const mo = onsetF1(melA, R, 0.15, true); row.mel = mt.accord; row.melOn = mo.f1; txt += ` | mélodie : dans le temps ${pct(mt.accord)}, débuts F1 ${pct(mo.f1)}`; }
    if (S._us) txt += ` (réf. UltraStar, calage voix ${pct(S._us.agree)})`;
    if (melA.length && stems?.voice?.length) { const vv = stems.voice.filter((n) => n.time < S.end); const vo = onsetF1(melA, vv, 0.1, true); const va = timeAgreement(melA, vv, 3, S.end); row.voiceOn = vo.f1; txt += ` | voix brute : dans le temps ${pct(va.accord)}, débuts F1 ${pct(vo.f1)}`; }
    if (bassA.length) {
      const bt = timeAgreement(bassA, L, 3, S.end); row.bass = bt.accord; txt += ` | basse ${pct(bt.accord)}`;
      // détail : part du temps où la main gauche joue quand la basse sonne ; à chaque attaque de la basse de
      // référence, la main gauche sonne-t-elle la bonne note ? ; notes brutes de la piste de basse séparée
      const at = bassA.filter((n) => n.time >= 3);
      const okAt = at.filter((r) => L.some((h) => r.time + 0.05 >= h.time && r.time + 0.05 < h.time + h.dur + 0.03 && h.midi % 12 === r.midi % 12)).length;
      row.bassCov = bt.couverture; row.bassOn = okAt / Math.max(1, at.length);
      txt += ` (couverture ${pct(bt.couverture)}, juste aux attaques ${pct(okAt / Math.max(1, at.length))}`;
      if (a.bassSrc?.length) { const bs = a.bassSrc.map(back).filter((n) => n.time < S.end); const f = onsetF1(bassA, bs, 0.1, true); const f8 = onsetF1(bassA, bs, 0.1, false); txt += `, piste séparée : ${bs.length} notes pour ${bassA.length}, débuts F1 ${pct(f.f1)} (octave juste ${pct(f8.f1)})`; }
      else txt += ', sans piste de basse';
      txt += ')';
      // rythme de la main gauche : à chaque créneau du niveau (temps en complet, demi-mesure en moyen), la main
      // gauche attaque-t-elle quand la basse ou la grosse caisse de référence attaque ?
      const grv = (d, offbeat = false) => {
        const Lm = M.arrangeSong(a, { difficulty: d, easyKey: false, offbeat }).notes.filter((n) => n.hand === 'L');
        const B = a.beatsPerBar || 4, step = offbeat ? beat / 2 : d === 'medium' ? beat * (B === 3 ? 3 : 2) : beat;
        let tp = 0, fp = 0, fn = 0;
        for (let t = a.downbeat; t < a.duration; t += step) {
          const ta = toA(t); if (ta < 3 || ta > S.end) continue;
          const ref = bassA.some((n) => Math.abs(n.time - ta) < 0.07) || kickA.some((n) => Math.abs(n.time - ta) < 0.07);
          const app = Lm.some((n) => Math.abs(n.time - t) < 0.02);
          if (ref && app) tp++; else if (app) fp++; else if (ref) fn++;
        }
        const p = tp / Math.max(1, tp + fp), r = tp / Math.max(1, tp + fn);
        return { f1: p + r ? (2 * p * r) / (p + r) : 0, p, r, rate: Lm.length / Math.max(1, a.duration - a.downbeat) };
      };
      const gM = grv('medium'), gF = grv('full');
      row.grvM = gM.f1; row.grvF = gF.f1;
      // basse à contretemps : grille de croches, sans puis avec l'option
      const g8 = (() => { const L0 = M.arrangeSong(a, { difficulty: 'full', easyKey: false }).notes.filter((n) => n.hand === 'L'); return L0; })();
      const gO = grv('full', true);
      const gF8 = (() => { let tp = 0, fp = 0, fn = 0; for (let t = a.downbeat; t < a.duration; t += beat / 2) { const ta = toA(t); if (ta < 3 || ta > S.end) continue;
        const ref = bassA.some((n) => Math.abs(n.time - ta) < 0.07) || kickA.some((n) => Math.abs(n.time - ta) < 0.07); const app = g8.some((n) => Math.abs(n.time - t) < 0.02);
        if (ref && app) tp++; else if (app) fp++; else if (ref) fn++; } const p = tp / Math.max(1, tp + fp), r = tp / Math.max(1, tp + fn); return { f1: p + r ? 2 * p * r / (p + r) : 0, p, r }; })();
      row.grvF8 = gF8.f1; row.grvO = gO.f1;
      txt += `\n        contretemps (grille de croches) : complet F1 ${pct(gF8.f1)} (préc. ${pct(gF8.p)}, rappel ${pct(gF8.r)}) → avec l'option ${pct(gO.f1)} (préc. ${pct(gO.p)}, rappel ${pct(gO.r)}, ${gO.rate.toFixed(2)}/s)`;
      txt += `\n        rythme main gauche (basse + grosse caisse de réf. ${kickA.length ? '' : 'sans grosse caisse '}) : moyen F1 ${pct(gM.f1)} (préc. ${pct(gM.p)}, rappel ${pct(gM.r)}, ${gM.rate.toFixed(2)}/s) · complet F1 ${pct(gF.f1)} (préc. ${pct(gF.p)}, rappel ${pct(gF.r)}, ${gF.rate.toFixed(2)}/s)`;
      const bd = bassDiag(a, L, bassA, stems, toA, back, refChord, S);
      row.bassSlot = lastBass.slot; row.bassChg = lastBass.chg;
      if (process.env.BASSDBG) txt += bd;
    }
    txt += `\n        échelle ${scale}, calage ${g.toFixed(2)} s, dérive ${(Math.min(...offs) - g).toFixed(2)}..${(Math.max(...offs) - g).toFixed(2)} s | confusions : ${Object.entries(conf).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, v]) => k + '×' + v).join(' ')}`;
    // retouches nécessaires pour retrouver la mélodie de référence à partir d'un arrangement
    const scoreArr = (ar) => {
      const Rd = ar.notes.filter((n) => n.hand === 'R').map(back).map((n) => ({ ...n, midi: n.midi - ar.transpose }));
      const mt = timeAgreement(melA, Rd, 3, S.end), mo = onsetF1(melA, Rd, 0.15, true);
      const span = (S.end - 3) / 60, bt = 60 / a.bpm;
      const ref3 = melA.filter((n) => n.time >= 3);
      const phr = [];
      for (const n of [...ref3].sort((x, y) => x.time - y.time)) {
        const l = phr.at(-1);
        if (l && n.time - l[1] < 2 * bt) l[1] = Math.max(l[1], n.time + n.dur); else phr.push([n.time, n.time + n.dur]);
      }
      const inPhrase = (t) => phr.some(([a2, b2]) => t >= a2 - 0.5 * bt && t <= b2 + 0.5 * bt);
      const est3 = Rd.filter((n) => n.time >= 3 && n.time < S.end && inPhrase(n.time));
      const c = corrections(ref3, est3, bt * 0.3, bt * 1.05);
      return { Rd, mt, mo, ref3, c, perMin: Math.round(c.total / span), span };
    };
    // causes des retouches : intervalle des hauteurs fausses, notes à ajouter entendues ou non
    const causes = (sc, src) => {
      const iv = { voisine: 0, tierce: 0, 'quarte/quinte': 0, triton: 0 };
      for (const [rm, em] of sc.c.pairs) { let d = (((em - rm) % 12) + 12) % 12; d = Math.min(d, 12 - d); iv[d <= 2 ? 'voisine' : d <= 4 ? 'tierce' : d === 5 ? 'quarte/quinte' : 'triton']++; }
      const S2 = src.map(back);
      let heard = 0, unheard = 0;
      const got = new Set(sc.Rd.map((n) => Math.round(n.time * 10)));
      for (const r of sc.ref3) {
        if (sc.Rd.some((e) => Math.abs(e.time - r.time) <= 0.3 * 60 / a.bpm)) continue;
        if (S2.some((n) => Math.abs(n.time - r.time) < 0.1 && n.midi % 12 === r.midi % 12)) heard++; else unheard++;
      }
      const pm = (x) => (x / sc.span).toFixed(0);
      return `hauteur ${pm(sc.c.hauteur)}/min (${Object.entries(iv).map(([k, v]) => `${k} ${v}`).join(', ')}) · décalage ${pm(sc.c.decalage)} · à ajouter ${pm(sc.c.ajout)} (sans attaque proche : entendues ${heard}, non entendues ${unheard}) · à supprimer ${pm(sc.c.suppression)}`;
    };
    if (process.env.PLAY && melA.length && process.env.ORACLE) {
      // oracles (niveau moyen) : A = mélodie de référence donnée à l'arrangeur ; B = meilleur choix possible
      // parmi les notes que voit le sélecteur (celles qui correspondent à la référence)
      const src = a.melodySrc ?? a.raw;
      const toM = a.toMusic ?? ((t) => t);
      const refM = melA.map((n) => { const t = toM(n.time); return { ...n, time: t, dur: Math.max(0.05, toM(n.time + n.dur) - t), amp: 1 }; });
      // pour chaque note de référence, la note candidate de même nom (octave libre) la plus proche, ramenée
      // à l'octave de la référence (les retouches ignorent l'octave)
      const best = (cands, tm) => melA.flatMap((r) => {
        let b = null, bd = 0.1;
        for (const n of cands) { const d = Math.abs(tm(n.time) - r.time); if (d < bd && n.midi % 12 === r.midi % 12) { bd = d; b = n; } }
        return b ? [{ ...b, midi: r.midi }] : [];
      });
      const pickB = best(src, (t) => back({ time: t, dur: 0 }).time);
      const pickC = best(raw, (t) => t).map((n) => { const t = toM(n.time); return { ...n, time: t, dur: Math.max(0.05, toM(n.time + n.dur) - t) }; });
      for (const [nm, ms] of [['A mélodie parfaite', refM], ['B meilleur choix (notes nettoyées)', pickB], ['C meilleur choix (notes brutes)', pickC]]) {
        const sc = scoreArr(M.arrangeSong({ ...a, melodySrc: ms, trusted: true }, { difficulty: 'medium', easyKey: true }));
        txt += `\n        oracle ${nm} (${ms.length} notes) : mélodie ${pct(sc.mt.accord)} / débuts ${pct(sc.mo.f1)} || retouches ${sc.perMin}/min — ${causes(sc, src)}`;
        row['oracle' + nm[0]] = sc.perMin;
      }
    }
    if (process.env.PLAY) for (const d of ['easy', 'medium', 'full']) {
      const ar = M.arrangeSong(a, { difficulty: d, easyKey: true });
      if (process.env.REPDBG && d === 'medium' && M.REP.last) { const L = M.REP.last; txt += `\n        répétitions : ${L.bars} mesures, classes ${JSON.stringify(L.classes)} | meilleurs décalages ${[...L.bestByLag].sort((x, y) => y[1] - x[1]).slice(0, 6).map(([l, v]) => l + ':' + v).join(' ')}`; }
      txt += `
        ${d.padEnd(6)} ${M.playabilityText(ar.notes, a.bpm, a.offset)}`;
      if (melA.length) {
        // transposition « tonalité facile » retirée pour comparer à la référence
        const sc = scoreArr(ar);
        const { Rd, mt, mo, ref3, c, span } = sc;
        row['mel_' + d] = mt.accord; row['melOn_' + d] = mo.f1;
        txt += ` || mélodie ${pct(mt.accord)} / débuts ${pct(mo.f1)}`;
        // retouches pour retrouver la mélodie de référence (par minute de musique) ; hors des phrases de la
        // référence (intro, pont instrumental), les notes jouées par l'app ne sont pas des erreurs
        const bt = 60 / a.bpm;
        row['corr_' + d] = c;
        if (d === 'medium' && process.env.CAUSES) txt += `\n          causes : ${causes(sc, a.melodySrc ?? a.raw)}`;
        if (d === 'medium' && process.env.EXTRADBG) {
          // durée des notes brutes de la mélodie comparée à la référence (l'IA coupe-t-elle les notes tenues ?)
          const src = (a.melodySrc ?? a.raw).map(back);
          const ratios = [];
          for (const r of sc.ref3) { const n = src.find((x) => Math.abs(x.time - r.time) < 0.08 && x.midi % 12 === r.midi % 12); if (n && r.dur > bt) ratios.push(n.dur / r.dur); }
          ratios.sort((x, y) => x - y);
          // retouches au sortir du sélecteur (avant l'arrangeur) : d'où viennent les notes en trop ?
          { const ex = M.extractMelody(a.melodySrc ?? a.raw, a.bpm, a.offset, 2, !!a.melodySrc).map(back);
            const est = ex.filter((n) => n.time >= 3 && n.time < S.end && sc.ref3.some((r) => n.time >= r.time - 2 * bt && n.time <= r.time + r.dur + 2 * bt));
            const c0 = corrections(sc.ref3, est, bt * 0.3, bt * 1.05);
            txt += `\n          au sortir du sélecteur : retouches ${Math.round(c0.total / sc.span)}/min (hauteur ${c0.hauteur} · décalage ${c0.decalage} · ajout ${c0.ajout} · suppression ${c0.suppression})`; }
          if (ratios.length) txt += `\n          notes tenues (> 1 temps) : durée entendue / durée réelle, médiane ${ratios[ratios.length >> 1].toFixed(2)}, quart bas ${ratios[ratios.length >> 2].toFixed(2)} (${ratios.length} notes)`;
          // notes en trop : pendant une note tenue de la référence (même nom ou autre), ou dans un silence
          const k = { 'répétition d\'une note tenue': 0, 'autre note pendant une note tenue': 0, 'dans un silence de la mélodie': 0, 'à côté d\'une note de la référence': 0 };
          const len = {};
          for (const e of sc.c.extra) {
            const hold = sc.ref3.find((r) => r.time < e.time - 0.3 * bt && r.time + r.dur > e.time);
            const near = sc.ref3.some((r) => Math.abs(r.time - e.time) <= 0.3 * bt);
            const key = near ? 'à côté d\'une note de la référence' : hold ? (hold.midi % 12 === e.midi % 12 ? 'répétition d\'une note tenue' : 'autre note pendant une note tenue') : 'dans un silence de la mélodie';
            k[key]++;
            const q = Math.round(e.dur / bt * 4) / 4; len[q] = (len[q] || 0) + 1;
          }
          if (process.env.EXTRADBG === '2') {
            const src2 = (a.melodySrc ?? a.raw).map(back);
            for (const e of sc.c.extra.slice(0, 8)) {
              const hold = sc.ref3.find((r) => r.time < e.time - 0.3 * bt && r.time + r.dur > e.time);
              const near = src2.filter((n) => hold && n.time >= hold.time - 0.06 && n.time <= e.time + 0.06).map((n) => `${n.midi}@${n.time.toFixed(2)}+${n.dur.toFixed(2)} a${(n.amp ?? 0).toFixed(2)} o${(n.onset ?? 0).toFixed(2)}`);
              txt += `\n            en trop ${e.midi}@${e.time.toFixed(2)} | réf tenue ${hold ? `${hold.midi}@${hold.time.toFixed(2)}+${hold.dur.toFixed(2)}` : '—'} | notes vues : ${near.join(' ')}`;
            }
          }
          txt += `\n          notes en trop (${sc.c.extra.length}) : ${Object.entries(k).map(([x, v]) => `${x} ${v}`).join(' · ')} | durées (temps) ${JSON.stringify(len)}`;
        }
        if (process.env.PITCHDBG && d === 'medium') {
          // mauvaises hauteurs : écart (demi-tons, classe) et appartenance à la gamme du morceau
          const scale = new Set(M.scaleOf ? [...M.scaleOf(a.key)].map((x) => (x + 120) % 12) : []);
          const iv = {}; let outScale = 0, refOut = 0;
          for (const [rm, em] of c.pairs) {
            let dd = ((em - rm) % 12 + 12) % 12; if (dd > 6) dd -= 12;
            iv[dd] = (iv[dd] || 0) + 1;
            if (!scale.has(((em % 12) + 12) % 12)) outScale++;
            if (!scale.has(rm % 12)) refOut++;
          }
          txt += `\n          hauteurs fausses (${c.pairs.length}) : écarts ${JSON.stringify(iv)} | note jouée hors gamme ${outScale} | note de référence hors gamme ${refOut} | tonalité ${M.keyName ? M.keyName(a.key) : ''}`;
        }
        if (process.env.MISSDBG && d === 'medium') {
          // notes de référence sans attaque correspondante : pourquoi ?
          const why = (est) => {
            const k = { attaque: 0, fusionnee: 0, recouverte: 0, absente: 0 };
            for (const r of ref3) {
              if (est.some((e) => Math.abs(e.time - r.time) <= bt * 0.3)) { k.attaque++; continue; }
              const on = est.filter((e) => e.time < r.time && e.time + e.dur > r.time);
              if (on.some((e) => e.midi % 12 === r.midi % 12)) k.fusionnee++;
              else if (on.length) k.recouverte++;
              else k.absente++;
            }
            return JSON.stringify(k);
          };
          const vv = (stems?.voice ?? []).map((n) => { const t = toA ? n.time : n.time; return n; });
          txt += `\n          notes de référence (${ref3.length}) — main droite : ${why(Rd)} | voix brute : ${vv.length ? why(vv.filter((n) => n.time >= 3)) : '—'}`;
        }
        txt += ` || retouches ${Math.round(c.total / span)}/min (justes ${c.juste}/${ref3.length} · hauteur ${c.hauteur} · décalage ${c.decalage} · ajout ${c.ajout} · suppression ${c.suppression})`;
      }
      const st = M.handStats(ar.notes, 'R', a.bpm, a.offset); row['R_' + d] = st;
      row['L_' + d] = M.handStats(ar.notes, 'L', a.bpm, a.offset);
    }
    console.log(txt);
    results.push(row);
  }
}
if (process.argv[6]) fs.writeFileSync(process.argv[6], JSON.stringify(results));
