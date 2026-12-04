/*
 * Service worker d'isolation : ajoute les en-têtes COOP/COEP aux réponses du site (GitHub Pages ne permet
 * pas de les régler). La page devient « isolée » (crossOriginIsolated), ce qui autorise les calculs des
 * modèles d'IA sur plusieurs fils (WebAssembly multi-fils). Les requêtes vers d'autres sites (modèles
 * sur Hugging Face, en CORS) ne passent pas par ici.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.cache === 'only-if-cached' && r.mode !== 'same-origin') return;
  if (new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(r).then((res) => {
      if (res.status === 0) return res;
      const h = new Headers(res.headers);
      h.set('Cross-Origin-Embedder-Policy', 'require-corp');
      h.set('Cross-Origin-Opener-Policy', 'same-origin');
      h.set('Cross-Origin-Resource-Policy', 'same-origin');
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
    }),
  );
});
