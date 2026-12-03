const { chromium } = require('playwright'); const fs = require('fs'); const { runPage } = require('./run-page.cjs');
const [S, name] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', e.message)); p.on('crash', () => console.log('CRASH du renderer'));
  let last = '';
  p.on('console', m => { const t = m.text(); if (t.startsWith('PROGRESS')) { const s = t.replace(/\d+ \/ \d+/, ''); if (s !== last) { last = s; console.log(new Date().toISOString().slice(11,19), t); } } else if (/Séparation|Transcription|WebGPU|warn|rror/i.test(t)) console.log('LOG', t.slice(0, 200)); });
  await p.route('https://huggingface.co/**', r => r.fulfill({ status: 302, headers: { Location: 'http://127.0.0.1:4176/htdemucs_embedded.onnx', 'Access-Control-Allow-Origin': '*' } }));
  const d = await runPage(p, 'http://localhost:4175/tools/bench/pages/sep.html', `${S}/audio/${name}.wav`, { timeout: 3000000, settle: 4000 });
  fs.writeFileSync(`${S}/audio/${name}.sep.json`, d);
  console.log('OK en', JSON.parse(d).secs.toFixed(0), 's'); await b.close();
})();
