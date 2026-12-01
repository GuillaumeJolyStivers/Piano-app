// Copie avant dev/build les fichiers lourds venant de node_modules vers public/ :
// - le modèle d'IA Basic Pitch (conversion audio → notes)
// - une sélection d'échantillons de piano à queue (une note sur trois : Do, Ré#, Fa#, La)
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('public/basic-pitch', { recursive: true });
cpSync('node_modules/@spotify/basic-pitch/model', 'public/basic-pitch', { recursive: true });

mkdirSync('public/samples/piano', { recursive: true });
const names = [];
for (let o = 1; o <= 7; o++) for (const n of ['C', 'Ds', 'Fs', 'A']) names.push(`${n}${o}`);
names.push('C8');
for (const n of names) {
  cpSync(`node_modules/tonejs-instrument-piano-mp3/${n}.mp3`, `public/samples/piano/${n}.mp3`);
}
