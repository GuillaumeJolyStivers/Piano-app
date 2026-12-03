const { chromium } = require('playwright'); const fs = require('fs'); const { runPage } = require('./run-page.cjs');
const [S, name] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', e.message)); p.on('crash', () => console.log('CRASH'));
  await p.route('https://huggingface.co/**', r => r.fulfill({ status: 302, headers: { Location: 'http://127.0.0.1:4176/htdemucs_embedded.onnx', 'Access-Control-Allow-Origin': '*' } }));
  const d = JSON.parse(await runPage(p, 'http://localhost:4175/tools/bench/pages/stem.html', `${S}/audio/${name}.wav`, { timeout: 3000000, settle: 3000 }));
  for (const k of ['vocals', 'bass', 'other']) fs.writeFileSync(`${S}/audio/${name}.${k}.f32`, Buffer.from(d[k], 'base64'));
  fs.writeFileSync(`${S}/audio/${name}.stems.json`, JSON.stringify({ rate: d.rate }));
  console.log('OK'); await b.close();
})();
