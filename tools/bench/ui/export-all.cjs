// Fenêtre de téléchargement : menus proposés par le navigateur, puis un export par codec et format de fichier
const { chromium } = require('playwright');
const fs = require('fs');
const { spawnSync } = require('child_process');
const S = process.argv[2];
const SONG = Number(process.argv[3] ?? 5); // Ode à la joie (22 s)
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  const open = async () => {
    await p.click(`#builtin-list .song-card >> nth=${SONG} >> .dl`);
    await p.waitForSelector('#export-dialog[open]');
  };
  await open();
  await p.check('input[name="etype"][value="audio"]');
  await p.waitForFunction(() => document.querySelectorAll('#export-codec option').length > 0, null, { timeout: 60000 });
  const opts = (sel) => p.$$eval(`${sel} option`, (os) => os.map((o) => o.value + '=' + o.textContent));
  const codecs = await p.$$eval('#export-codec option', (os) => os.map((o) => o.value));
  console.log('codecs :', (await opts('#export-codec')).join(' | '));
  const combos = [];
  for (const c of codecs) {
    await p.selectOption('#export-codec', c);
    await p.waitForTimeout(150);
    const qs = await opts('#export-quality');
    const cs = await p.$$eval('#export-container option', (os) => os.map((o) => o.value));
    console.log(`  ${c} → formats : ${(await opts('#export-container')).join(', ')} | ${await p.textContent('#export-quality-name')} : ${qs.map((q) => q.split('=')[1]).join(', ')}`);
    console.log('    ', await p.textContent('#export-codec-info'));
    for (const k of cs) combos.push([c, k]);
  }
  await p.screenshot({ path: S + '/export-menus.png' });
  // PCM 24 et 32 bits : formats acceptés
  if (codecs.includes('pcm')) {
    await p.selectOption('#export-codec', 'pcm');
    for (const q of ['pcm-s24', 'pcm-f32']) {
      await p.selectOption('#export-quality', q);
      await p.waitForTimeout(150);
      console.log(`  pcm ${q} → formats : ${(await p.$$eval('#export-container option', (os) => os.map((o) => o.value))).join(', ')}`);
    }
    combos.push(['pcm', 'wav', 'pcm-s24'], ['pcm', 'wav', 'pcm-f32']);
  }
  await p.click('#export-cancel');
  for (const [c, k, q] of combos) {
    await open();
    await p.check('input[name="etype"][value="audio"]');
    await p.waitForFunction(() => document.querySelectorAll('#export-codec option').length > 0);
    await p.selectOption('#export-codec', c);
    await p.waitForTimeout(100);
    if (q) {
      await p.selectOption('#export-quality', q);
      await p.waitForTimeout(150);
    }
    await p.selectOption('#export-container', k);
    const qual = await p.inputValue('#export-quality');
    const t0 = Date.now();
    try {
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), p.click('#export-go')]);
      const path = `${S}/ex-${c}-${qual}.${d.suggestedFilename().split('.').pop()}`;
      await d.saveAs(path);
      const pr = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,sample_rate,channels,sample_fmt,bits_per_raw_sample:format=format_name,duration,bit_rate:format_tags=title:stream_tags=title', '-of', 'compact=p=0:nk=0', path], { encoding: 'utf8' });
      const dec = spawnSync('ffmpeg', ['-v', 'error', '-i', path, '-af', 'astats=measure_overall=Peak_level+RMS_level:measure_perchannel=none', '-f', 'null', '-'], { encoding: 'utf8' });
      const st = spawnSync('ffmpeg', ['-nostats', '-i', path, '-af', 'astats=measure_overall=RMS_level:measure_perchannel=none', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/RMS level dB: (\S+)/);
      console.log(`${c}/${k}/${qual} → ${d.suggestedFilename()} ${(fs.statSync(path).size / 1e6).toFixed(2)} Mo, ${((Date.now() - t0) / 1000).toFixed(1)} s | ${pr.stdout.trim().replace(/\n/g, ' ; ')} | RMS ${st?.[1]} dB${dec.stderr.trim() ? ' | ERREURS ' + dec.stderr.trim().slice(0, 200) : ''}`);
    } catch (e) {
      console.log(`${c}/${k}/${qual} → ÉCHEC ${e.message.split('\n')[0]} | ${await p.textContent('#export-error')}`);
    }
    await p.click('#export-cancel');
  }
  // les choix sont retenus
  await open();
  console.log('retenu :', await p.$eval('input[name="etype"]:checked', (e) => e.value), await p.evaluate(() => localStorage.getItem('pr.export.v1')));
  console.log('errors', errs);
  await b.close();
})();
