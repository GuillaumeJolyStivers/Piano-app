// Éditeur : accompagnement et accords d'un MIDI importé (affichage, écoute, métronome),
// pistes gardées et accompagnement recalé quand on change le tempo.
// Usage : node tools/bench/ui/editor-backing.cjs <dossier de données>
const { chromium } = require('playwright');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('dialog', (d) => d.accept());
  await p.addInitScript(() => {
    // niveau du son produit (analyseur devant la sortie)
    const orig = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      if (dest instanceof AudioDestinationNode) {
        if (!window.__an) { window.__an = this.context.createAnalyser(); window.__an.fftSize = 2048; }
        orig.call(this, window.__an);
      }
      return orig.call(this, dest, ...rest);
    };
  });
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.setInputFiles('#midi-file', S + '/th06/th06_06.mid');
  await p.waitForSelector('#midi-dialog[open]');
  await p.click('#midi-go');
  const before = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1'))[0]);
  console.log('importé :', before.title.slice(0, 30), '| tempo', before.bpm, '| clavier', before.n.length, '| accompagnement', before.b?.length, '| pistes', before.tracks?.length, '| accords', before.c?.length);
  // ouvrir dans l'éditeur
  await p.click('#user-list .song-card:not(.create-card) .edit, #user-list .song-card:not(.create-card) [title*="Modifier"]');
  await p.waitForSelector('#editor.active');
  await p.waitForTimeout(500);
  console.log('case accompagnement visible :', await p.isVisible('#ed-backing-row'), '| cochée :', await p.isChecked('#ed-backing'));
  await p.screenshot({ path: S + '/editor-backing.png' });
  // écoute avec métronome : du son pendant 3 s
  await p.check('#ed-metro');
  await p.click('#ed-play');
  const lv = await p.evaluate(async () => {
    const buf = new Float32Array(2048); const out = [];
    for (let i = 0; i < 30; i++) { await new Promise((r) => setTimeout(r, 100)); if (!window.__an) { out.push(-120); continue; } window.__an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; out.push(Math.round(10 * Math.log10(s / buf.length + 1e-12))); }
    return out;
  });
  console.log('écoute :', await p.textContent('#ed-play'), '| moments audibles', lv.filter((x) => x > -60).length, '/ 30');
  await p.click('#ed-play');
  // changer le tempo puis enregistrer
  await p.fill('#ed-bpm', '120');
  await p.press('#ed-bpm', 'Enter');
  await p.dispatchEvent('#ed-bpm', 'change');
  await p.click('#ed-save');
  await p.waitForTimeout(300);
  const after = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.songs.v1'))[0]);
  const ratio = before.bpm / after.bpm;
  const lastB = (s) => Math.max(...s.b.map((x) => x[1] ?? x.time));
  console.log('après : tempo', after.bpm, '| pistes', after.tracks?.length, '| accompagnement', after.b?.length, '| accords', after.c?.length);
  console.log('fin de l\'accompagnement :', lastB(before).toFixed(1), 's →', lastB(after).toFixed(1), 's (attendu', (lastB(before) * ratio).toFixed(1), ')');
  if (before.c?.length) console.log('dernier accord :', JSON.stringify(before.c.at(-1)), '→', JSON.stringify(after.c.at(-1)));
  console.log('errors', errs);
  await b.close();
})();
