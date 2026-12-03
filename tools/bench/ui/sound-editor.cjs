// Éditeur de sons : modèles audibles, réglages, enregistrement dans « Mes sons », utilisation dans
// le jeu, dans une feuille de l'éditeur et à l'export audio.
// Usage : node tools/bench/ui/sound-editor.cjs <dossier>
const { chromium } = require('playwright');
const fs = require('fs');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('dialog', (d) => d.accept());
  await p.addInitScript(() => {
    const orig = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      // seulement le son en direct (l'export audio a son propre contexte, hors ligne)
      if (dest instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        if (!window.__an) { window.__an = this.context.createAnalyser(); window.__an.fftSize = 2048; }
        orig.call(this, window.__an);
      }
      return orig.call(this, dest, ...rest);
    };
    window.__level = async (ms) => {
      const buf = new Float32Array(2048); let best = -120;
      for (let t = 0; t < ms; t += 50) {
        await new Promise((r) => setTimeout(r, 50));
        if (!window.__an) continue;
        window.__an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x;
        best = Math.max(best, 10 * Math.log10(s / buf.length + 1e-12));
      }
      return Math.round(best);
    };
  });
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.click('#open-sounds');
  await p.waitForSelector('#sounds.active');
  console.log('ouvert :', await p.inputValue('#snd-name'), '|', await p.textContent('#snd-status'), '| réglages :', (await p.$$('.snd-row')).length);
  // chaque modèle : une note sur le clavier à l'écran, niveau maximal
  const presets = await p.$$eval('#snd-presets .snd-item', (bs) => bs.map((x) => x.textContent));
  const key = '#snd-keys .snd-key[data-m="60"]';
  for (let i = 0; i < presets.length; i++) {
    await p.click(`#snd-presets .snd-item >> nth=${i}`);
    await p.waitForTimeout(1300); // la petite démo
    const box = await p.$eval(key, (k) => { const r = k.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height - 10 }; });
    await p.mouse.move(box.x, box.y);
    await p.mouse.down();
    const lv = await p.evaluate(() => window.__level(500));
    await p.mouse.up();
    await p.waitForTimeout(300);
    console.log(`   modèle « ${presets[i]} » : ${lv} dB`);
  }
  await p.screenshot({ path: S + '/sound-editor.png' });
  // un son : le laser, plus granuleux, enregistré sous un nom
  await p.click('#snd-presets .snd-item:has-text("Laser")');
  await p.selectOption('.snd-row select[data-key="bits"]', '4');
  await p.$eval('.snd-row input[data-key="drop"]', (el) => { el.value = '12'; el.dispatchEvent(new Event('input')); });
  console.log('réglage modifié :', await p.textContent('#snd-status'), '| glissement :', await p.$eval('.snd-row input[data-key="drop"] + output', (o) => o.textContent));
  await p.fill('#snd-name', 'Mon laser');
  await p.click('#snd-save');
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.sounds.v1')));
  console.log('enregistré :', saved.map((x) => `${x.id} « ${x.name} » bits ${x.patch.bits} glissement ${x.patch.drop}`).join(' ; '), '| liste :', await p.textContent('#snd-mine'));
  await p.click('#snd-random');
  console.log('surprise :', await p.textContent('#snd-status'));
  await p.click('#snd-mine .snd-item');
  await p.click('#snd-back');
  // dans le jeu
  await p.click('#builtin-list .song-card:has-text("Frère Jacques")');
  const opts = await p.$$eval('#opt-sound optgroup[label="Mes sons"] option', (os) => os.map((o) => o.textContent));
  console.log('jeu : « Mes sons » =', JSON.stringify(opts));
  await p.selectOption('#opt-sound', saved[0].id);
  await p.click('#locate-skip').catch(() => {});
  await p.click('#listen-btn');
  console.log('   écoute avec Mon laser :', await p.evaluate(() => window.__level(4000)), 'dB');
  await p.click('#back');
  // une feuille avec ce son, et export WAV
  await p.click('#create-song');
  await p.waitForSelector('#editor.active');
  const sheetOpts = await p.$$eval('#ed-sheet-sound optgroup[label="Mes sons"] option', (os) => os.map((o) => o.textContent));
  console.log('feuilles : « Mes sons » =', JSON.stringify(sheetOpts));
  await p.click('#ed-back');
  await p.evaluate(() => localStorage.setItem('pr.export.v1', JSON.stringify({ type: 'audio', codec: 'pcm', container: 'wav', quality: 'pcm-s16' })));
  await p.click('#builtin-list .song-card:has-text("Frère Jacques") .dl');
  await p.waitForFunction(() => document.querySelectorAll('#export-codec option').length > 0);
  await p.selectOption('#export-sound', saved[0].id);
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }).catch(async (e) => { console.log('ÉCHEC export :', await p.textContent('#export-error'), '|', await p.textContent('#export-status'), '|', errs); throw e; }), p.click('#export-go')]);
  const path = S + '/son-perso.wav';
  await d.saveAs(path);
  const w = fs.readFileSync(path);
  let peak = 0; for (let i = 44; i < w.length - 1; i += 2) peak = Math.max(peak, Math.abs(w.readInt16LE(i)));
  console.log('export WAV avec Mon laser :', (w.length / 1e6).toFixed(1), 'Mo, crête', (peak / 32768).toFixed(2));
  console.log('errors', errs);
  await b.close();
})();
