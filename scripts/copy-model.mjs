// Copie le modèle d'IA Basic Pitch depuis node_modules vers public/ (avant dev/build).
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/basic-pitch', { recursive: true });
cpSync('node_modules/@spotify/basic-pitch/model', 'public/basic-pitch', { recursive: true });
