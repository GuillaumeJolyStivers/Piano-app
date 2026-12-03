// Niveau du son réellement produit en direct (mode écoute du jeu), sonorité par sonorité.
// Un analyseur est branché devant la sortie audio de la page.
// Usage : node tools/bench/ui/live-level.cjs <dossier> [sons] (SONG="Frère Jacques" par défaut)
const { chromium } = require('playwright');
const ONLY = process.argv[3] ? process.argv[3].split(',') : ['grand', 'pad', 'darkpad'];
const SONG = process.env.SONG ?? 'Frère Jacques';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  for (const sound of ONLY) {
    const p = await b.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.addInitScript(() => {
      const orig = AudioNode.prototype.connect;
      AudioNode.prototype.connect = function (dest, ...rest) {
        if (dest instanceof AudioDestinationNode) {
          if (!window.__an) {
            window.__an = this.context.createAnalyser();
            window.__an.fftSize = 2048;
          }
          orig.call(this, window.__an);
        }
        return orig.call(this, dest, ...rest);
      };
    });
    await p.goto('http://localhost:4174/');
    await p.evaluate((s) => {
      localStorage.clear();
      localStorage.setItem('pr.settings.v1', JSON.stringify({ sound: s, locate: false }));
    }, sound);
    await p.reload();
    await p.click(`#builtin-list .song-card:has-text("${SONG}")`);
    await p.click('#start-listen');
    const levels = await p.evaluate(async () => {
      const out = [];
      const buf = new Float32Array(2048);
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 100));
        if (!window.__an) { out.push(-99); continue; }
        window.__an.getFloatTimeDomainData(buf);
        let s = 0;
        for (const x of buf) s += x * x;
        out.push(Math.round(10 * Math.log10(s / buf.length + 1e-12)));
      }
      return out;
    });
    const loud = levels.filter((x) => x > -60);
    console.log(`${sound.padEnd(10)} moments audibles ${loud.length}/60 | niveau médian ${loud.length ? loud.sort((a, c) => a - c)[loud.length >> 1] : '-'} dB | ${levels.join(' ')}`);
    await p.close();
  }
  console.log('errors', errs);
  await b.close();
})();
