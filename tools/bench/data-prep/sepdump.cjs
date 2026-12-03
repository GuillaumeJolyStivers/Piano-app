const { chromium } = require('playwright'); const fs = require('fs');
const [S, name] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', e.message)); p.on('crash', () => console.log('CRASH du renderer'));
  let last = '';
  p.on('console', m => { const t = m.text(); if (t.startsWith('PROGRESS')) { const s = t.replace(/\d+ \/ \d+/, ''); if (s !== last) { last = s; console.log(new Date().toISOString().slice(11,19), t); } } else if (/Séparation|Transcription|WebGPU|warn|rror/i.test(t)) console.log('LOG', t.slice(0, 200)); });
  await p.route('https://huggingface.co/**', r => r.fulfill({ status: 302, headers: { Location: 'http://127.0.0.1:4176/htdemucs_embedded.onnx', 'Access-Control-Allow-Origin': '*' } }));
  await p.goto('http://localhost:4175/tools/bench/pages/sep.html');
  await p.waitForTimeout(4000);
  await p.setInputFiles('#f', `${S}/audio/${name}.wav`);
  await p.waitForFunction(() => window.__dump, null, { timeout: 3000000, polling: 2000 });
  const d = await p.evaluate(() => window.__dump);
  fs.writeFileSync(`${S}/audio/${name}.sep.json`, d);
  console.log('OK en', JSON.parse(d).secs.toFixed(0), 's'); await b.close();
})();
