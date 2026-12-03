const { chromium } = require('playwright'); const fs = require('fs'); const { runPage } = require('./run-page.cjs');
const [S, name] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  p.on('pageerror', e => console.log('ERR', e.message));
  const d = await runPage(p, 'http://localhost:4175/tools/bench/pages/dump.html', `${S}/audio/${name}.wav`);
  fs.writeFileSync(`${S}/audio/${name}.bp.json`, d);
  console.log('dump ok'); await b.close();
})();
