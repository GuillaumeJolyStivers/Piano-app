// Copie l'app web construite (../dist, par « npm run build » à la racine) dans app/, que l'app Mac sert.
const fs = require('fs');
const path = require('path');
const src = path.join(__dirname, '..', 'dist');
const dst = path.join(__dirname, 'app');
if (!fs.existsSync(path.join(src, 'index.html'))) {
  console.error("Construis d'abord l'app web : npm run build (à la racine du dépôt).");
  process.exit(1);
}
fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, { recursive: true });
console.log('app web copiée dans', dst);
