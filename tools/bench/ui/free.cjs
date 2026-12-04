// Piano libre : notes au clavier d'ordinateur et à la souris, nom de l'accord, pédale, enregistrement
// ouvert dans l'éditeur.
// Usage : node tools/bench/ui/free.cjs [capture.png]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:4174/');
  await p.click('#open-free');
  await p.waitForSelector('#free.active');
  console.log('ouvert : son', await p.inputValue('#free-sound'), '| son de l’app', await p.isChecked('#free-appsound'), '|', await p.textContent('#free-notes'));
  await p.click('#free-rec');
  // accord de Do majeur au clavier d'ordinateur (A = Do, D = Mi, G = Sol)
  for (const k of ['a', 'd', 'g']) await p.keyboard.down(k);
  await p.waitForTimeout(300);
  console.log('Do Mi Sol :', await p.textContent('#free-notes'), '→', await p.textContent('#free-chord'));
  await p.keyboard.down('Space');
  for (const k of ['a', 'd', 'g']) await p.keyboard.up(k);
  console.log('pédale :', await p.getAttribute('#free-pedal', 'class'));
  await p.keyboard.up('Space');
  // la mineur septième : La Do Mi Sol (H, K, ;… : La=H, Do=K) — ici La + Do + Mi au-dessus
  for (const k of ['h', 'k']) await p.keyboard.down(k);
  await p.waitForTimeout(150);
  console.log('La Do :', await p.textContent('#free-chord') || '(pas d’accord)');
  for (const k of ['h', 'k']) await p.keyboard.up(k);
  // souris sur le clavier affiché
  const box = await p.locator('#free-canvas').boundingBox();
  await p.mouse.move(box.x + box.width * 0.15, box.y + box.height - 20);
  await p.mouse.down();
  await p.waitForTimeout(150);
  console.log('souris :', await p.textContent('#free-notes'));
  await p.mouse.up();
  await p.waitForTimeout(200);
  if (process.argv[2]) {
    for (const k of ['a', 'd', 'g', 'k']) await p.keyboard.down(k);
    await p.waitForTimeout(900);
    await p.screenshot({ path: process.argv[2] });
    for (const k of ['a', 'd', 'g', 'k']) await p.keyboard.up(k);
  }
  await p.click('#free-rec');
  console.log('après enregistrement :', await p.isVisible('#free-edit'), '|', await p.textContent('.toast, #toast'));
  await p.click('#free-edit');
  await p.waitForSelector('#editor.active');
  console.log('éditeur :', await p.inputValue('#ed-title'), '|', await p.textContent('#ed-status'));
  console.log('errors', errs);
  await b.close();
})();
