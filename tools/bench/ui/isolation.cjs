// L'app en ligne devient « isolée » grâce au service worker coi-sw.js (un rechargement au premier
// passage), puis fonctionne normalement : calcul multi-fils possible pour les modèles.
// Usage : node tools/bench/ui/isolation.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const errs = [];
  let loads = 0;
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('load', () => loads++);
  await p.goto('http://localhost:4174/');
  await p.waitForFunction(() => window.crossOriginIsolated, null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(500);
  const st = await p.evaluate(() => ({ iso: window.crossOriginIsolated, sab: typeof SharedArrayBuffer, sw: !!navigator.serviceWorker.controller, threads: navigator.hardwareConcurrency, songs: document.querySelectorAll('#builtin-list .song-card').length }));
  console.log(`chargements ${loads} | isolée ${st.iso} | SharedArrayBuffer ${st.sab} | service worker actif ${st.sw} | chansons affichées ${st.songs}`);
  // second chargement : directement isolé, sans rechargement supplémentaire
  loads = 0;
  await p.reload();
  await p.waitForTimeout(800);
  console.log(`rechargement : chargements ${loads} | isolée ${await p.evaluate(() => window.crossOriginIsolated)}`);
  console.log('errors', errs);
  await b.close();
})();
