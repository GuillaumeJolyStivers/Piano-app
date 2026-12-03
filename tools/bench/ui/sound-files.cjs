// Éditeur de sons : export d'un son / de tous les sons, import (sans doublon), fichiers invalides.
// Usage : node tools/bench/ui/sound-files.cjs <dossier>
const { chromium } = require('playwright');
const fs = require('fs');
const S = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('dialog', (d) => d.accept());
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.click('#open-sounds');
  const toast = async () => { await p.waitForTimeout(250); return p.$eval('#toast, .toast', (t) => t.textContent).catch(() => '?'); };
  const mine = () => p.evaluate(() => (JSON.parse(localStorage.getItem('pr.sounds.v1') || '[]')).map((x) => x.name));
  // deux sons enregistrés
  for (const [preset, name] of [['Voix robot', 'Robot'], ['Laser 8-bit', 'Pew']]) {
    await p.click(`#snd-presets .snd-item:has-text("${preset}")`);
    await p.fill('#snd-name', name);
    await p.click('#snd-save');
  }
  console.log('Mes sons :', await mine());
  // export d'un son (celui affiché : Pew) puis de tous
  const dl = async (sel) => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(sel)]); const path = `${S}/${d.suggestedFilename()}`; await d.saveAs(path); return path; };
  const one = await dl('#snd-export-one');
  const all = await dl('#snd-export-all');
  const j = JSON.parse(fs.readFileSync(all, 'utf8'));
  console.log('fichiers :', one.split('/').pop(), '|', all.split('/').pop(), '| format', j.format, '| sons', j.sounds.map((x) => x.name));
  // tout effacer, puis importer le fichier « tous »
  await p.evaluate(() => localStorage.removeItem('pr.sounds.v1'));
  await p.reload();
  await p.click('#open-sounds');
  await p.setInputFiles('#snd-import', all);
  console.log('import :', await toast(), '| Mes sons :', await mine());
  await p.setInputFiles('#snd-import', all);
  console.log('import une 2e fois :', await toast(), '| Mes sons :', await mine());
  // même nom, réglages différents → nom distinct
  const other = JSON.parse(JSON.stringify(j));
  other.sounds = [{ name: 'Robot', patch: { ...j.sounds[0].patch, cutoff: 0.2 } }];
  fs.writeFileSync(`${S}/autre.json`, JSON.stringify(other));
  await p.setInputFiles('#snd-import', `${S}/autre.json`);
  console.log('autre « Robot » :', await toast(), '| Mes sons :', await mine());
  // fichier piégé : valeurs extrêmes, réglages inconnus, onde dessinée faussée
  const bad = { format: 'piano-rythme-sons', version: 1, sounds: [{ name: 'X'.repeat(200), patch: { volume: 99, unison: 1e9, wave1: '<script>', reso: -5, inconnu: 'oui', wtDraw: [1, 2, 3] } }, { name: 'vide', patch: 'n importe quoi' }] };
  fs.writeFileSync(`${S}/piege.json`, JSON.stringify(bad));
  await p.setInputFiles('#snd-import', `${S}/piege.json`);
  const last = await p.evaluate(() => JSON.parse(localStorage.getItem('pr.sounds.v1')).at(-1));
  console.log('fichier piégé :', await toast());
  console.log('   son importé : nom', last.name.length, 'car. | volume', last.patch.volume, '| voix', last.patch.unison, '| onde', last.patch.wave1, '| résonance', last.patch.reso, '| inconnu', last.patch.inconnu, '| onde dessinée', last.patch.wtDraw.length, 'valeurs');
  fs.writeFileSync(`${S}/pas-un-son.json`, '{"bonjour": 1}');
  await p.setInputFiles('#snd-import', `${S}/pas-un-son.json`);
  console.log('autre fichier :', await toast());
  // les sons importés sont proposés dans le jeu
  await p.click('#snd-back');
  await p.click('#builtin-list .song-card:has-text("Frère Jacques")');
  console.log('jeu, Mes sons :', await p.$$eval('#opt-sound optgroup[label="Mes sons"] option', (os) => os.map((o) => o.textContent)));
  console.log('errors', errs);
  await b.close();
})();
