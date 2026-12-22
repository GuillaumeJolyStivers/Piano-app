// Mises à jour de l'app (Mac et Windows), sans retélécharger l'installateur.
//
// L'app est faite de deux parties :
// - la « coque » Electron (main.cjs, preload.cjs, le moteur Chrome), qui change rarement ;
// - l'app web (le jeu, la conversion…), qui change à chaque version.
// À chaque démarrage, l'app lit la dernière version publiée sur GitHub (release mac-v… ou win-v…). Si
// elle est plus récente, un bouton « Mettre à jour » apparaît : l'app web de cette version est
// téléchargée (un seul fichier compressé), vérifiée (empreinte SHA-256), installée dans le dossier de
// l'app de l'utilisateur, puis la fenêtre se recharge dessus. Les morceaux et réglages ne bougent pas.
// Si la nouvelle version demande une nouvelle coque (rare), le bouton ouvre la page de téléchargement.
//
// Format du paquet (make-web-bundle.cjs) : gzip de « PRWB1\n », longueur de l'index (4 octets), index
// JSON [{ p: chemin, n: taille }], puis les fichiers les uns après les autres.
const { app, net, shell } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const { SHELL } = require('./updater-shell.cjs');
const REPO = 'GuillaumeJolyStivers/Piano-app';
const API = process.env.PIANO_UPDATE_API ?? `https://api.github.com/repos/${REPO}/releases?per_page=30`;
const PREFIX = process.platform === 'darwin' ? 'mac-v' : 'win-v';
const WEB_DIR = () => path.join(app.getPath('userData'), 'web');

const parse = (v) => String(v).replace(/^[^\d]*/, '').split('.').map((x) => parseInt(x, 10) || 0);
const newer = (a, b) => {
  const x = parse(a), y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

/** App web installée par une mise à jour (si plus récente que celle livrée avec l'app), sinon null */
function installedWeb() {
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(WEB_DIR(), 'current.json'), 'utf8'));
    const dir = path.join(WEB_DIR(), cur.dir);
    if (newer(cur.version, app.getVersion()) && fs.existsSync(path.join(dir, 'index.html'))) return { version: cur.version, dir };
  } catch {
    // pas de mise à jour installée
  }
  return null;
}

class Updater {
  constructor() {
    this.listeners = new Set();
    const w = installedWeb();
    this.state = { status: 'idle', version: w?.version ?? app.getVersion(), shell: SHELL };
    this.release = null;
  }

  /** Dossier de l'app web à servir */
  webRoot(bundled) {
    return installedWeb()?.dir ?? bundled;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  set(s) {
    this.state = { ...this.state, ...s };
    for (const l of this.listeners) l(this.state);
  }

  async fetchJson(url) {
    const r = await net.fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }

  /** Dernière version publiée pour cette plateforme : bouton « Mettre à jour » si elle est plus récente */
  async check() {
    if (['checking', 'downloading', 'installing'].includes(this.state.status)) return this.state;
    this.set({ status: 'checking', error: undefined });
    try {
      const list = await this.fetchJson(API);
      const rel = list.find((r) => !r.draft && !r.prerelease && String(r.tag_name).startsWith(PREFIX));
      if (!rel) return this.set({ status: 'uptodate' }), this.state;
      const latest = rel.tag_name.slice(PREFIX.length);
      if (!newer(latest, this.state.version)) return this.set({ status: 'uptodate', latest }), this.state;
      const asset = (name) => rel.assets.find((a) => a.name === name);
      const info = asset('update.json');
      const meta = info ? await this.fetchJson(info.browser_download_url) : null;
      const bundle = meta && asset(meta.file);
      this.release = { latest, url: rel.html_url, meta, bundle };
      // nouvelle coque nécessaire, ou version publiée sans paquet : on passe par la page de téléchargement
      const manual = !meta || !bundle || (meta.shell ?? 1) > SHELL;
      this.set({ status: manual ? 'manual' : 'available', latest, url: rel.html_url });
    } catch (e) {
      // pas d'internet, GitHub indisponible… : on réessaiera au prochain démarrage
      this.set({ status: 'error', error: String(e?.message ?? e) });
    }
    return this.state;
  }

  /** Télécharge, vérifie et installe l'app web de la nouvelle version ; renvoie true si c'est fait */
  async install() {
    const rel = this.release;
    if (!rel || this.state.status !== 'available') {
      if (rel?.url) void shell.openExternal(rel.url);
      return false;
    }
    try {
      this.set({ status: 'downloading', progress: 0 });
      const r = await net.fetch(rel.bundle.browser_download_url);
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const total = Number(r.headers.get('content-length')) || rel.meta.size || 0;
      const chunks = [];
      let got = 0;
      let shown = 0;
      const reader = r.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(Buffer.from(value));
        got += value.length;
        const p = total ? got / total : 0;
        if (p - shown >= 0.02) { shown = p; this.set({ progress: p }); }
      }
      const gz = Buffer.concat(chunks);
      const sha = crypto.createHash('sha256').update(gz).digest('hex');
      if (sha !== rel.meta.sha256) throw new Error('fichier de mise à jour incomplet ou modifié');
      this.set({ status: 'installing', progress: 1 });
      const buf = zlib.gunzipSync(gz);
      if (buf.subarray(0, 6).toString() !== 'PRWB1\n') throw new Error('format de mise à jour inconnu');
      const n = buf.readUInt32LE(6);
      const index = JSON.parse(buf.subarray(10, 10 + n).toString('utf8'));
      const name = `v${rel.latest}`;
      const tmp = path.join(WEB_DIR(), `${name}.tmp`);
      const dest = path.join(WEB_DIR(), name);
      fs.rmSync(tmp, { recursive: true, force: true });
      let off = 10 + n;
      for (const f of index) {
        const out = path.normalize(path.join(tmp, f.p));
        if (!out.startsWith(tmp + path.sep)) throw new Error('chemin invalide dans la mise à jour');
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, buf.subarray(off, off + f.n));
        off += f.n;
      }
      if (!fs.existsSync(path.join(tmp, 'index.html'))) throw new Error('mise à jour incomplète');
      fs.rmSync(dest, { recursive: true, force: true });
      fs.renameSync(tmp, dest);
      fs.writeFileSync(path.join(WEB_DIR(), 'current.json'), JSON.stringify({ version: rel.latest, dir: name }));
      // anciennes versions : supprimées
      for (const d of fs.readdirSync(WEB_DIR())) if (d !== name && d !== 'current.json') fs.rmSync(path.join(WEB_DIR(), d), { recursive: true, force: true });
      this.set({ status: 'installed', version: rel.latest, progress: undefined });
      return true;
    } catch (e) {
      this.set({ status: 'failed', error: String(e?.message ?? e), progress: undefined });
      return false;
    }
  }
}

module.exports = { Updater, SHELL };
