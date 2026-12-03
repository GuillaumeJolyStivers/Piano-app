// Fait jouer des fichiers MIDI par l'app (import MIDI puis export WAV avec accompagnement et
// instruments d'origine) : enregistrements de test dont on connaît la partition exacte.
// Usage : node tools/bench/data-prep/render-midi.cjs <dossier de données> <nom.mid>... (WAV dans audio/)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [D, ...files] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ acceptDownloads: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('pr.export.v1', JSON.stringify({ type: 'audio', codec: 'pcm', container: 'wav', quality: 'pcm-s16' }));
  });
  await p.reload();
  for (const f of files) {
    const name = path.basename(f, '.mid');
    await p.setInputFiles('#midi-file', f);
    await p.waitForSelector('#midi-dialog[open]');
    await p.check('input[name="mdiff"][value="original"]').catch(() => {});
    await p.click('#midi-go');
    await p.waitForTimeout(300);
    await p.click('#user-list .song-card:not(.create-card) .dl >> nth=0');
    await p.waitForFunction(() => document.querySelectorAll('#export-codec option').length > 0);
    await p.selectOption('#export-sound', 'grand');
    await p.setChecked('#export-accomp', true).catch(() => {});
    await p.setChecked('#export-midisounds', true).catch(() => {});
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 300000 }), p.click('#export-go')]);
    const out = `${D}/audio/${name}.wav`;
    await d.saveAs(out);
    console.log(name, '→', out, (fs.statSync(out).size / 1e6).toFixed(1), 'Mo');
    await p.click('#export-cancel');
  }
  console.log('errors', errs);
  await b.close();
})();
