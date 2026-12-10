// Autotest de l'app Mac (lancé par la construction sur un Mac de GitHub, voir .github/workflows/mac.yml) :
// vérifie ce que l'app native apporte (MIDI, carte graphique), puis convertit un fichier
// audio comme le ferait l'utilisatrice (séparation des instruments comprise), choisit le niveau complet
// avec la basse à contretemps et enregistre le morceau. Rapport : temps, mémoire maximale, étapes, erreurs.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(win, audioFile, outFile) {
  const t0 = Date.now();
  const report = { ok: false, steps: [], console: [], errors: [] };
  const log = (s) => {
    const line = `[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s] ${s}`;
    console.log(line);
    report.steps.push(line);
  };
  let peak = 0;
  const memTimer = setInterval(() => {
    const kb = app.getAppMetrics().reduce((s, m) => s + (m.memory?.workingSetSize ?? 0), 0);
    peak = Math.max(peak, kb);
  }, 1000);
  win.webContents.on('console-message', (e) => {
    const msg = e.message;
    if (/Séparation|Transcription|GAME|WebGPU|calcul|rror|chec|warn/i.test(String(msg)) || e.level === 'error') {
      report.console.push(String(msg).slice(0, 300));
      console.log('  console :', String(msg).slice(0, 200));
    }
  });
  win.webContents.on('render-process-gone', (_e, d) => report.errors.push(`processus de la page arrêté : ${d.reason}`));
  const js = (code) => win.webContents.executeJavaScript(code, true);
  try {
    await new Promise((r) => (win.webContents.isLoading() ? win.webContents.once('did-finish-load', r) : r()));
    await sleep(2000);
    report.env = await js(`(async () => {
      const gpu = navigator.gpu ? await navigator.gpu.requestAdapter().catch(() => null) : null;
      let midi = 'absent';
      try { const m = await navigator.requestMIDIAccess({ sysex: false }); midi = 'autorisé, ' + m.inputs.size + ' entrée(s)'; } catch (e) { midi = 'refusé : ' + e.message; }
      return { isolee: self.crossOriginIsolated, coeurs: navigator.hardwareConcurrency, midi,
        carteGraphique: gpu ? (gpu.info ? [gpu.info.vendor, gpu.info.architecture, gpu.info.description].filter(Boolean).join(' ') || 'oui' : 'oui') : 'non' };
    })()`);
    log(`environnement : ${JSON.stringify(report.env)}`);

    // fichier audio dans le champ de l'app (comme un glisser-déposer), puis conversion avec séparation
    const dbg = win.webContents.debugger;
    dbg.attach('1.3');
    const { root } = await dbg.sendCommand('DOM.getDocument');
    const { nodeId } = await dbg.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector: '#audio-file' });
    await dbg.sendCommand('DOM.setFileInputFiles', { nodeId, files: [path.resolve(audioFile)] });
    dbg.detach();
    await sleep(1500);
    const sep = await js(`document.getElementById('convert-separate').checked`);
    log(`fichier choisi, séparation des instruments : ${sep ? 'oui' : 'non'}`);
    await js(`document.getElementById('convert-go').click()`);
    const tConv = Date.now();
    let last = '';
    for (;;) {
      await sleep(3000);
      const st = await js(`({
        stage: document.getElementById('convert-stage')?.textContent ?? '',
        error: document.getElementById('convert-error')?.classList.contains('hidden') ? '' : document.getElementById('convert-error')?.textContent ?? '',
        done: !document.getElementById('convert-step2')?.classList.contains('hidden'),
      })`);
      const stage = st.stage.replace(/\s*\d+%$/, '');
      if (stage && stage !== last) { last = stage; log(st.stage); }
      if (st.error) throw new Error(`erreur affichée : ${st.error}`);
      if (st.done) break;
      if (report.errors.length) throw new Error(report.errors.join(' ; '));
      if (Date.now() - tConv > 45 * 60 * 1000) throw new Error('conversion trop longue (plus de 45 min)');
    }
    report.conversionSecondes = Math.round((Date.now() - tConv) / 1000);
    log(`conversion terminée en ${report.conversionSecondes} s`);

    // niveau complet, basse à contretemps, puis enregistrement du morceau
    const info = await js(`(async () => {
      const full = document.querySelector('input[name="diff"][value="full"]');
      full.checked = true; full.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 500));
      const row = document.getElementById('offbeat-row');
      const off = document.getElementById('convert-offbeat');
      off.checked = true; off.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 800));
      return { optionVisible: !row.classList.contains('hidden'), resume: document.getElementById('arrangement-info').textContent };
    })()`);
    log(`niveau complet + contretemps : option visible ${info.optionVisible}, ${info.resume}`);
    await js(`document.getElementById('convert-go').click()`);
    await sleep(1500);
    report.morceauEnregistre = await js(`!document.getElementById('convert-dialog').open`);
    log(`morceau enregistré : ${report.morceauEnregistre}`);
    report.ok = !!info.optionVisible && report.morceauEnregistre;
  } catch (e) {
    report.errors.push(String(e?.message ?? e));
    log(`ÉCHEC : ${e?.message ?? e}`);
  } finally {
    clearInterval(memTimer);
    report.memoireMaxMo = Math.round(peak / 1024);
    report.totalSecondes = Math.round((Date.now() - t0) / 1000);
    log(`mémoire maximale (tous les processus de l'app) : ${report.memoireMaxMo} Mo`);
    if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
    process.exitCode = report.ok ? 0 : 1;
  }
}

module.exports = { run };
