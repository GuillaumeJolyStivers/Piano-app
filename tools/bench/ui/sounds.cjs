// Chaque sonorité de l'app : export WAV d'un morceau fourni, puis niveau, saturation et timbre
// (centre de gravité du spectre), pour vérifier qu'aucune n'est muette, ne sature ni ne se ressemble.
// Usage : node tools/bench/ui/sounds.cjs <dossier de sortie> [sons séparés par des virgules]
const { chromium } = require('playwright');
const fs = require('fs');
const OUT = process.argv[2];
const ONLY = process.argv[3] ? process.argv[3].split(',') : null;
const SONG = process.env.SONG ?? "Ode à la joie";

function stats(buf) {
  let off = 12;
  while (buf.toString('ascii', off, off + 4) !== 'data') off += 8 + buf.readUInt32LE(off + 4);
  const n = buf.readUInt32LE(off + 4) / 4; // stéréo 16 bits
  const x = new Float32Array(n);
  let peak = 0, sum = 0;
  for (let i = 0; i < n; i++) {
    const v = (buf.readInt16LE(off + 8 + i * 4) + buf.readInt16LE(off + 10 + i * 4)) / 65536;
    x[i] = v; peak = Math.max(peak, Math.abs(v)); sum += v * v;
  }
  // centre de gravité du spectre (moyenne sur des fenêtres de 2048 points, DFT directe sur 64 bandes)
  let num = 0, den = 0;
  for (let s0 = 44100; s0 + 2048 < n; s0 += 44100) {
    for (let k = 1; k < 256; k += 4) {
      let re = 0, im = 0;
      for (let j = 0; j < 2048; j++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * j) / 2048); const a = (2 * Math.PI * k * j) / 2048; re += x[s0 + j] * w * Math.cos(a); im -= x[s0 + j] * w * Math.sin(a); }
      const m = Math.hypot(re, im); num += m * k * (44100 / 2048); den += m;
    }
  }
  return { dur: n / 44100, peak, rms: Math.sqrt(sum / n), centroid: den ? num / den : 0 };
}

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ acceptDownloads: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('pr.export.v1', JSON.stringify({ type: 'audio', codec: 'pcm', container: 'wav', quality: 'pcm-s16' }));
  });
  await p.reload();
  const sounds = await p.$$eval('#opt-sound option', (os) => os.map((o) => [o.value, o.textContent]));
  for (const [id, label] of sounds) {
    if (ONLY && !ONLY.includes(id)) continue;
    await p.click(`#builtin-list .song-card:has-text("${SONG}") .dl`);
    await p.waitForFunction(() => document.querySelectorAll('#export-codec option').length > 0);
    await p.selectOption('#export-sound', id);
    const t0 = Date.now();
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('#export-go')]);
    const path = `${OUT}/son-${id}.wav`;
    await d.saveAs(path);
    const s = stats(fs.readFileSync(path));
    console.log(`${id.padEnd(11)} ${label.padEnd(36)} crête ${s.peak.toFixed(2)} | RMS ${(20 * Math.log10(s.rms)).toFixed(1)} dB | centre ${Math.round(s.centroid)} Hz | ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    await p.click('#export-cancel');
  }
  console.log('errors', errs);
  await b.close();
})();
