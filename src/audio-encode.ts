/**
 * Encodage des enregistrements (codec, format de fichier, débit) avec Mediabunny (licence MPL-2.0).
 * Les choix proposés s'adaptent au navigateur : on demande ce qu'il sait encoder (WebCodecs),
 * plus le MP3 (LAME) et le FLAC (libFLAC), compilés en WebAssembly, s'il ne les connaît pas.
 */
import {
  AdtsOutputFormat,
  AudioBufferSource,
  BufferTarget,
  canEncodeAudio,
  FlacOutputFormat,
  MkvOutputFormat,
  Mp3OutputFormat,
  Mp4OutputFormat,
  OggOutputFormat,
  Output,
  Quality,
  WavOutputFormat,
  WebMOutputFormat,
  type AudioCodec,
  type OutputFormat,
} from 'mediabunny';

/** Codec proposé dans le menu */
interface CodecDef {
  id: string;
  label: string;
  note: string;
  /** codecs Mediabunny : un seul pour les codecs compressés, un par profondeur pour le PCM */
  kind: 'lossy' | 'flac' | 'pcm';
  codec: AudioCodec;
  /** débits essayés (kbit/s) et débit par défaut */
  bitrates?: number[];
  defaultKbps?: number;
  /** fréquence d'échantillonnage de l'enregistrement */
  rate: number;
  /** formats de fichier que les lecteurs savent lire avec ce codec (gardés si Mediabunny sait les écrire) */
  containers: string[];
}

const CODECS: CodecDef[] = [
  { id: 'mp3', label: 'MP3', note: 'se lit partout (téléphone, voiture, lecteur…)', kind: 'lossy', codec: 'mp3', bitrates: [96, 128, 160, 192, 256, 320], defaultKbps: 192, rate: 44100, containers: ['mp3', 'mka'] },
  { id: 'aac', label: 'AAC', note: 'très répandu, natif sur iPhone et Mac ; meilleur que le MP3 au même débit', kind: 'lossy', codec: 'aac', bitrates: [96, 128, 160, 192, 256, 320], defaultKbps: 192, rate: 44100, containers: ['m4a', 'adts', 'mka'] },
  { id: 'opus', label: 'Opus', note: 'la meilleure qualité pour la taille ; pas toujours lu sur les anciens iPhone', kind: 'lossy', codec: 'opus', bitrates: [64, 96, 128, 160, 192, 256], defaultKbps: 128, rate: 48000, containers: ['ogg', 'webm', 'mka'] },
  { id: 'vorbis', label: 'Vorbis', note: 'format libre, ancêtre de l’Opus', kind: 'lossy', codec: 'vorbis', bitrates: [96, 128, 160, 192, 256, 320], defaultKbps: 192, rate: 44100, containers: ['ogg', 'webm', 'mka'] },
  { id: 'flac', label: 'FLAC', note: 'sans perte de qualité, environ deux fois plus petit que le WAV', kind: 'flac', codec: 'flac', rate: 44100, containers: ['flac', 'ogg', 'mka'] },
  { id: 'pcm', label: 'PCM (non compressé)', note: 'sans perte ni compression : fichiers les plus gros, pour les logiciels de musique', kind: 'pcm', codec: 'pcm-s16', rate: 44100, containers: ['wav', 'mka'] },
];

const PCM_DEPTHS: { codec: AudioCodec; label: string; bits: number }[] = [
  { codec: 'pcm-s16', label: '16 bits (qualité CD)', bits: 16 },
  { codec: 'pcm-s24', label: '24 bits (studio)', bits: 24 },
  { codec: 'pcm-f32', label: '32 bits flottants', bits: 32 },
];

/** Formats de fichier possibles (ceux qui acceptent le codec choisi sont gardés) */
const CONTAINERS: { id: string; label: string; ext: (codec: string) => string; make: () => OutputFormat }[] = [
  { id: 'mp3', label: 'MP3 (.mp3)', ext: () => 'mp3', make: () => new Mp3OutputFormat() },
  { id: 'm4a', label: 'MPEG-4 audio (.m4a)', ext: () => 'm4a', make: () => new Mp4OutputFormat() },
  { id: 'adts', label: 'AAC brut (.aac)', ext: () => 'aac', make: () => new AdtsOutputFormat() },
  { id: 'ogg', label: 'Ogg', ext: (c) => (c === 'opus' ? 'opus' : 'ogg'), make: () => new OggOutputFormat() },
  { id: 'webm', label: 'WebM (.webm)', ext: () => 'webm', make: () => new WebMOutputFormat() },
  { id: 'flac', label: 'FLAC (.flac)', ext: () => 'flac', make: () => new FlacOutputFormat() },
  { id: 'wav', label: 'WAV (.wav)', ext: () => 'wav', make: () => new WavOutputFormat() },
  { id: 'mka', label: 'Matroska audio (.mka)', ext: () => 'mka', make: () => new MkvOutputFormat() },
];

export interface QualityChoice {
  value: string;
  label: string;
  /** débit à afficher dans la description (PCM, FLAC) */
  detail?: string;
  /** débit approximatif (bit/s) pour estimer la taille */
  bps: number;
}

export interface CodecChoice {
  id: string;
  label: string;
  note: string;
  rate: number;
  containers: { id: string; label: string }[];
  qualities: QualityChoice[];
  defaultQuality: string;
  /** nom du réglage de qualité : « Débit » ou « Précision » */
  qualityName: string;
}

export interface EncodeChoice {
  codec: string;
  container: string;
  quality: string;
}

/** Débit constant (le débit affiché est celui du fichier) */
const bitrateQuality = (kbps: number) => new Quality({ bitrate: kbps * 1000, bitrateMode: 'constant' });

const fmtKbps = (bps: number) => `${Math.round(bps / 1000).toLocaleString('fr-FR')} kbit/s`;

let capabilities: Promise<CodecChoice[]> | null = null;

/** Codecs, formats de fichier et débits que ce navigateur sait produire (calculé une fois). */
export function exportCapabilities(): Promise<CodecChoice[]> {
  capabilities ??= detect().catch((e) => {
    capabilities = null;
    throw e;
  });
  return capabilities;
}

async function detect(): Promise<CodecChoice[]> {
  // MP3 et FLAC : encodeurs en WebAssembly si le navigateur n'en a pas (le cas de presque tous)
  if (!(await canEncodeAudio('mp3'))) (await import('@mediabunny/mp3-encoder')).registerMp3Encoder();
  if (!(await canEncodeAudio('flac'))) (await import('@mediabunny/flac-encoder')).registerFlacEncoder();
  const formats = CONTAINERS.map((c) => ({ ...c, codecs: c.make().getSupportedAudioCodecs() }));
  const out: CodecChoice[] = [];
  for (const def of CODECS) {
    const base = { numberOfChannels: 2, sampleRate: def.rate };
    let qualities: QualityChoice[] = [];
    let codecsUsed: AudioCodec[] = [def.codec];
    if (def.kind === 'lossy') {
      if (!(await canEncodeAudio(def.codec, base).catch(() => false))) continue;
      for (const kbps of def.bitrates!) {
        if (await canEncodeAudio(def.codec, { ...base, quality: bitrateQuality(kbps) }).catch(() => false)) {
          qualities.push({ value: String(kbps), label: fmtKbps(kbps * 1000), bps: kbps * 1000 });
        }
      }
    } else if (def.kind === 'flac') {
      if (!(await canEncodeAudio('flac', base).catch(() => false))) continue;
      qualities = [{ value: 'lossless', label: 'sans perte', bps: def.rate * 2 * 16 * 0.55, detail: `environ ${fmtKbps(def.rate * 2 * 16 * 0.55)}, selon la musique` }];
    } else {
      for (const d of PCM_DEPTHS) {
        if (await canEncodeAudio(d.codec, base).catch(() => false)) {
          const bps = def.rate * 2 * d.bits;
          qualities.push({ value: d.codec, label: d.label, bps, detail: `${fmtKbps(bps)}` });
        }
      }
      codecsUsed = qualities.map((q) => q.value as AudioCodec);
    }
    if (!qualities.length) continue;
    const containers = def.containers
      .map((id) => formats.find((f) => f.id === id)!)
      .filter((f) => codecsUsed.some((c) => f.codecs.includes(c)))
      .map((f) => ({ id: f.id, label: f.id === 'ogg' ? `Ogg (.${f.ext(def.codec)})` : f.label }));
    if (!containers.length) continue;
    const def0 = qualities.find((q) => q.value === String(def.defaultKbps)) ?? qualities[Math.min(qualities.length - 1, Math.floor(qualities.length / 2))];
    out.push({
      id: def.id,
      label: def.label,
      note: def.note,
      rate: def.rate,
      containers,
      qualities,
      defaultQuality: def.kind === 'pcm' ? qualities[0].value : def0.value,
      qualityName: def.kind === 'lossy' ? 'Débit' : 'Précision',
    });
  }
  return out;
}

/** Ce format de fichier accepte-t-il cette qualité ? (le PCM 32 bits flottants n'entre pas partout) */
export function containerAccepts(container: string, codec: string, quality: string): boolean {
  const c = CONTAINERS.find((x) => x.id === container);
  if (!c) return false;
  const def = CODECS.find((d) => d.id === codec);
  const used = def?.kind === 'pcm' ? (quality as AudioCodec) : def?.codec;
  return !!used && c.make().getSupportedAudioCodecs().includes(used);
}

/** Taille approximative du fichier (octets) */
export function estimateSize(caps: CodecChoice[], choice: EncodeChoice, seconds: number): number {
  const q = caps.find((c) => c.id === choice.codec)?.qualities.find((x) => x.value === choice.quality);
  return q ? (q.bps / 8) * seconds : 0;
}

/** Encode l'enregistrement. Renvoie le fichier et son extension. onProgress : 0..1 */
export async function encodeAudio(
  buf: AudioBuffer,
  choice: EncodeChoice,
  title: string,
  onProgress: (p: number) => void,
): Promise<{ blob: Blob; ext: string }> {
  const def = CODECS.find((d) => d.id === choice.codec);
  const cont = CONTAINERS.find((c) => c.id === choice.container);
  if (!def || !cont) throw new Error('Format inconnu.');
  await exportCapabilities(); // encodeurs MP3 et FLAC enregistrés
  const format = cont.make();
  const output = new Output({ format, target: new BufferTarget() });
  const source =
    def.kind === 'pcm'
      ? new AudioBufferSource({ codec: choice.quality as AudioCodec })
      : new AudioBufferSource({ codec: def.codec, quality: def.kind === 'lossy' ? bitrateQuality(Number(choice.quality)) : new Quality('high') });
  output.addAudioTrack(source);
  output.setMetadataTags({ title });
  await output.start();
  // une seconde à la fois, pour donner l'avancement et laisser respirer la page
  const step = buf.sampleRate;
  for (let i = 0; i < buf.length; i += step) {
    const len = Math.min(step, buf.length - i);
    const part = new AudioBuffer({ length: len, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate });
    for (let c = 0; c < buf.numberOfChannels; c++) part.copyToChannel(buf.getChannelData(c).subarray(i, i + len), c);
    await source.add(part);
    onProgress((i + len) / buf.length);
  }
  source.close();
  await output.finalize();
  const data = output.target.buffer;
  if (!data) throw new Error("L'encodage n'a rien produit.");
  return { blob: new Blob([data], { type: format.mimeType }), ext: cont.ext(def.codec) };
}
