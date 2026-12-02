import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: { target: 'es2020', chunkSizeWarningLimit: 4000 },
  // le processus de séparation utilise des imports dynamiques : format module
  worker: { format: 'es' },
});
