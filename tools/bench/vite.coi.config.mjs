// Serveur de développement « isolé » (COOP/COEP), pour mesurer les modèles avec le calcul multi-fils comme
// dans l'app en ligne (où le service worker coi-sw.js fournit ces en-têtes).
// Usage : npx vite --config tools/bench/vite.coi.config.mjs --port 4177
import base from '../../vite.config';
export default {
  ...base,
  root: new URL('../..', import.meta.url).pathname,
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } },
};
