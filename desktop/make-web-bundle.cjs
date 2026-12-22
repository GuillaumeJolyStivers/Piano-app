// Paquet de mise à jour de l'app web (lu par updater.cjs) : release/piano-rythme-web-<version>.bin.gz et
// release/update.json (version, version de coque nécessaire, empreinte SHA-256). Publiés avec chaque
// version de l'app Mac et Windows.
// Format : gzip de « PRWB1\n », longueur de l'index (4 octets), index JSON [{ p, n }], puis les fichiers.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { SHELL } = require('./updater-shell.cjs');

const src = path.join(__dirname, 'app');
const version = require('./package.json').version;
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else files.push(f);
  }
})(src);
const index = [];
const datas = [];
for (const f of files) {
  const d = fs.readFileSync(f);
  index.push({ p: path.relative(src, f).split(path.sep).join('/'), n: d.length });
  datas.push(d);
}
const head = Buffer.from(JSON.stringify(index), 'utf8');
const len = Buffer.alloc(4);
len.writeUInt32LE(head.length);
const gz = zlib.gzipSync(Buffer.concat([Buffer.from('PRWB1\n'), len, head, ...datas]), { level: 9 });
const out = path.join(__dirname, 'release');
fs.mkdirSync(out, { recursive: true });
const file = `piano-rythme-web-${version}.bin.gz`;
fs.writeFileSync(path.join(out, file), gz);
const meta = { version, shell: SHELL, file, size: gz.length, sha256: crypto.createHash('sha256').update(gz).digest('hex') };
fs.writeFileSync(path.join(out, 'update.json'), JSON.stringify(meta, null, 2));
console.log(`${file} : ${files.length} fichiers, ${(gz.length / 1e6).toFixed(1)} Mo`);
