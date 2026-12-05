// Balayage de réglages : lance le banc (déjà construit) pour chaque jeu de variables d'environnement
// et résume mélodie, débuts et retouches (niveau moyen) par morceau, plus temps et accords.
// Usage : node tools/bench/conversion/sweep.mjs <morceau:mode,...> 'NOM=VAL;…' ['NOM=VAL;…' ...]
//   ex. : node tools/bench/conversion/sweep.mjs tea:A,sky:B,ymca:B,funky:A '' 'CLSET=mergeOnset=0.6'
//   SWEEP_BASS=1 : main gauche (basse dans le temps, juste aux attaques, créneaux justes, aux changements),
//   Σ = somme des créneaux justes (%)
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const [cases, ...confs] = process.argv.slice(2);
const runs = cases.split(',').map((c) => c.split(':'));
const END = { tea: 149, sky: 89, ymca: 149, funky: 149, valse: 58, sixhuit: 36, quatre: 70 };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'));
const pct = (x) => (x == null ? '  — ' : `${Math.round(x * 100)}%`.padStart(4));
for (const conf of confs.length ? confs : ['']) {
  const env = { ...process.env, PLAY: '1' };
  for (const kv of conf.split(' ').filter(Boolean)) { const i = kv.indexOf('='); env[kv.slice(0, i)] = kv.slice(i + 1); }
  const cells = [];
  let corrSum = 0;
  for (const [song, mode] of runs) {
    const out = path.join(tmp, `${song}-${mode}.json`);
    execFileSync('node', ['tools/bench/conversion/bench.mjs', '../.build/bench-cur.mjs', 'tools/bench/data', song, mode, out], { env, stdio: ['ignore', 'ignore', 'inherit'] });
    const r = JSON.parse(fs.readFileSync(out))[0];
    if (!r) { cells.push(`${song}${mode} —`); continue; }
    const c = r.corr_medium ? Math.round(r.corr_medium.total / ((END[song] - 3) / 60)) : null;
    if (c != null) corrSum += c;
    if (process.env.SWEEP_BASS) { cells.push(`${song}${mode} b ${pct(r.bass)} att ${pct(r.bassOn)} cr ${pct(r.bassSlot)} chg ${pct(r.bassChg)}`); corrSum += Math.round((r.bassSlot ?? 0) * 100); continue; }
    cells.push(`${song}${mode} ${r.mel_medium != null ? `mél ${pct(r.mel_medium)} déb ${pct(r.melOn_medium)} ret ${String(c).padStart(3)}` : `temps ${pct(r.beatF)} 1ers ${pct(r.barF)} acc ${pct(r.chord)} ${r.meter}/${r.refMeter}`}`);
  }
  console.log(`${(conf || '(actuel)').padEnd(40)} | ${cells.join(' | ')} | Σret ${corrSum}`);
}
