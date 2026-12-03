// Banque de sons : présente dans les menus de sons (par familles), chargeable dans l'éditeur de sons
// comme point de départ, audible en direct, et enregistrable dans « Mes sons ».
// Usage : node tools/bench/ui/sound-bank.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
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
  const groups = await p.$$eval('#opt-sound optgroup', (gs) => gs.map((g) => `${g.label} (${g.children.length})`));
  console.log('menu des sons du jeu :', groups.join(' · '));
  console.log('sons au total :', await p.$$eval('#opt-sound option', (o) => o.length));
  await p.click('#open-sounds');
  await p.waitForSelector('#sounds.active');
  console.log('banque dans l’éditeur :', await p.$$eval('#snd-bank option', (o) => o.length - 1), 'sons');
  for (const id of ['c:f-jazzorgan', 'c:f-aah', 'c:f-wobble']) {
    await p.selectOption('#snd-bank', id);
    await p.waitForTimeout(100);
    const lvl = await p.evaluate(() => window.__level(1500));
    console.log(`  ${id} → nom « ${await p.inputValue('#snd-name')} » | ${await p.textContent('#snd-status')} | écoute ${lvl} dB`);
  }
  await p.click('#snd-save');
  await p.waitForTimeout(200);
  const mine = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.sounds.v1') || '[]').map((x) => x.name));
  console.log('« Mes sons » :', mine);
  console.log('errors', errs);
  await b.close();
})();
