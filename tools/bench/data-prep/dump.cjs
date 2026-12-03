const { chromium } = require('playwright'); const fs = require('fs');
const [S, name] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('http://localhost:4175/tools/bench/pages/dump.html');
  await p.setInputFiles('#f', `${S}/audio/${name}.wav`);
  await p.waitForFunction(() => window.__dump, null, { timeout: 600000 });
  fs.writeFileSync(`${S}/audio/${name}.bp.json`, await p.evaluate(() => window.__dump));
  console.log('dump ok'); await b.close();
})();
