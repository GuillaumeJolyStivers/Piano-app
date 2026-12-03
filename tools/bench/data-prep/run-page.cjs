// Fait tourner une page de préparation (dump, sep, stem) sur le serveur de développement et attend son
// résultat (window.__dump). Si Vite recharge la page en cours de calcul (un fichier source de l'app a
// été modifié pendant ce temps), le fichier choisi est perdu et le résultat n'arriverait jamais :
// on le détecte et on relance le calcul, au lieu d'attendre jusqu'à l'expiration du délai.
async function runPage(p, url, file, { timeout = 600000, settle = 0, tries = 3 } = {}) {
  for (let k = 1; k <= tries; k++) {
    await p.goto(url);
    if (settle) await p.waitForTimeout(settle);
    let onNav;
    const reloaded = new Promise((resolve) => {
      onNav = (f) => f === p.mainFrame() && resolve('reload');
      p.on('framenavigated', onNav);
    });
    await p.setInputFiles('#f', file);
    const done = p.waitForFunction(() => window.__dump, null, { timeout, polling: 1000 }).then(() => 'done');
    const r = await Promise.race([done, reloaded]);
    p.off('framenavigated', onNav);
    done.catch(() => {});
    if (r === 'done') return p.evaluate(() => window.__dump);
    console.log(`page rechargée par Vite pendant le calcul (fichier source modifié) : nouvel essai ${k + 1}/${tries}`);
  }
  throw new Error(`calcul interrompu ${tries} fois par des rechargements de la page`);
}
module.exports = { runPage };
