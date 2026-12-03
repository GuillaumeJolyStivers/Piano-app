// Éditeur de sons, table d'ondes : modèles audibles, position qui bouge, onde dessinée, export.
// Usage : node tools/bench/ui/wavetable.cjs <dossier>
const { chromium } = require('playwright');
const fs = require('fs');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1400, height: 950 }, acceptDownloads: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('dialog', (d) => d.accept());
  await p.addInitScript(() => {
    const orig = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      if (dest instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        if (!window.__an) { window.__an = this.context.createAnalyser(); window.__an.fftSize = 2048; }
        orig.call(this, window.__an);
      }
      return orig.call(this, dest, ...rest);
    };
    // niveau et « centre de gravité » du spectre, toutes les 100 ms (le timbre qui bouge)
    window.__track = async (ms) => {
      const out = []; const t = new Float32Array(2048); const fr = new Float32Array(1024);
      for (let k = 0; k < ms; k += 100) {
        await new Promise((r) => setTimeout(r, 100));
        if (!window.__an) continue;
        window.__an.getFloatTimeDomainData(t); let s = 0; for (const x of t) s += x * x;
        window.__an.getFloatFrequencyData(fr); let num = 0, den = 0;
        fr.forEach((db, i) => { const m = Math.pow(10, db / 20); num += m * i; den += m; });
        out.push([Math.round(10 * Math.log10(s / t.length + 1e-12)), Math.round(((num / (den || 1)) * 24000) / 1024)]);
      }
      return out;
    };
  });
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.click('#open-sounds');
  await p.waitForSelector('#sounds.active');
  const holdKey = async (ms) => {
    const k = await p.$eval('#snd-keys .snd-key[data-m="60"]', (el) => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height - 10 }; });
    await p.mouse.move(k.x, k.y); await p.mouse.down();
    const tr = await p.evaluate((t) => window.__track(t), ms);
    await p.mouse.up(); await p.waitForTimeout(400);
    return tr;
  };
  for (const name of ['Table qui respire', 'Voix robot', 'Basse growl', 'Pad numérique']) {
    await p.click(`#snd-presets .snd-item:has-text("${name}")`);
    await p.waitForTimeout(1300);
    const tr = await holdKey(1600);
    const lv = Math.max(...tr.map((x) => x[0]));
    const cents = tr.filter((x) => x[0] > -60).map((x) => x[1]);
    console.log(`« ${name} » : niveau max ${lv} dB | timbre (centre du spectre, Hz) de ${Math.min(...cents)} à ${Math.max(...cents)}`);
  }
  await p.screenshot({ path: S + '/wavetable.png' });
  // table dessinée : on dessine une onde à la souris
  await p.selectOption('.snd-row select[data-key="wt"]', 'drawn');
  await p.waitForTimeout(200);
  console.log('pavé de dessin visible :', await p.isVisible('#snd-wt-draw'));
  const before = await p.evaluate(() => JSON.parse(JSON.stringify(document.querySelector('#snd-wt-draw') ? 1 : 0)));
  const r = await p.$eval('#snd-wt-draw', (c) => { const x = c.getBoundingClientRect(); return { x: x.x, y: x.y, w: x.width, h: x.height }; });
  await p.mouse.move(r.x + 2, r.y + r.h * 0.2); await p.mouse.down();
  for (let i = 0; i <= 20; i++) await p.mouse.move(r.x + 2 + (i / 20) * (r.w - 4), r.y + r.h * (i % 2 ? 0.15 : 0.85));
  await p.mouse.up();
  await p.$eval('.snd-row input[data-key="wtPos"]', (el) => { el.value = '1'; el.dispatchEvent(new Event('input')); });
  const tr = await holdKey(600);
  console.log('onde dessinée jouée :', Math.max(...tr.map((x) => x[0])), 'dB', before ? '' : '');
  await p.screenshot({ path: S + '/wavetable-draw.png' });
  await p.fill('#snd-name', 'Mon onde');
  await p.click('#snd-save');
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.sounds.v1')));
  const d = saved[0].patch.wtDraw;
  console.log('enregistré :', saved[0].name, '| table', saved[0].patch.wt, '| onde dessinée : min', Math.min(...d), 'max', Math.max(...d));
  // export WAV d'un morceau avec ce son (et durée de calcul)
  await p.click('#snd-back');
  await p.evaluate(() => localStorage.setItem('pr.export.v1', JSON.stringify({ type: 'audio', codec: 'pcm', container: 'wav', quality: 'pcm-s16' })));
  for (const [song, preset] of [['Ah ! vous dirai-je', saved[0].id]]) {
    await p.click(`#builtin-list .song-card:has-text("${song}") .dl`);
    await p.waitForFunction(() => document.querySelectorAll('#export-codec option').length > 0);
    await p.selectOption('#export-sound', preset);
    const t0 = Date.now();
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('#export-go')]);
    const path = S + '/wavetable.wav';
    await dl.saveAs(path);
    const w = fs.readFileSync(path);
    let peak = 0; for (let i = 44; i < w.length - 1; i += 2) peak = Math.max(peak, Math.abs(w.readInt16LE(i)));
    console.log(`export « ${song} » avec Mon onde (deux mains) : crête ${(peak / 32768).toFixed(2)}, calcul ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    await p.click('#export-cancel');
  }
  console.log('errors', errs);
  await b.close();
})();
