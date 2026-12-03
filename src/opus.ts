/**
 * Export Opus (.opus) : l'encodeur Opus du navigateur (WebCodecs) et une mise en boîte Ogg
 * (RFC 7845) écrite ici. Opus donne la meilleure qualité pour la taille (un morceau de 3 min
 * ≈ 3 Mo à 128 kbit/s). L'Opus impose 48 kHz : le morceau est enregistré à cette fréquence.
 */

export const OPUS_RATE = 48000;
const BITRATE = 128_000;

/** Le navigateur sait-il encoder en Opus ? */
export async function opusSupported(): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  try {
    const s = await AudioEncoder.isConfigSupported({ codec: 'opus', sampleRate: OPUS_RATE, numberOfChannels: 2, bitrate: BITRATE });
    return !!s.supported;
  } catch {
    return false;
  }
}

// ---------- Ogg ----------

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
    t[i] = r >>> 0;
  }
  return t;
})();

function crc32(b: Uint8Array): number {
  let c = 0;
  for (let i = 0; i < b.length; i++) c = ((c << 8) ^ CRC[((c >>> 24) ^ b[i]) & 0xff]) >>> 0;
  return c;
}

class OggWriter {
  pages: Uint8Array[] = [];
  private seq = 0;
  private serial = (Math.random() * 0xffffffff) >>> 0;

  /** Une page avec ces paquets entiers ; granule : position (échantillons à 48 kHz) à la fin de la page */
  page(packets: Uint8Array[], granule: number, flags = 0) {
    const lacing: number[] = [];
    for (const p of packets) {
      for (let n = p.length; ; n -= 255) {
        lacing.push(Math.min(n, 255));
        if (n < 255) break;
      }
    }
    const body = packets.reduce((a, p) => a + p.length, 0);
    const out = new Uint8Array(27 + lacing.length + body);
    const v = new DataView(out.buffer);
    out.set([0x4f, 0x67, 0x67, 0x53]); // OggS
    out[5] = flags;
    v.setUint32(6, granule % 2 ** 32, true);
    v.setUint32(10, Math.floor(granule / 2 ** 32), true);
    v.setUint32(14, this.serial, true);
    v.setUint32(18, this.seq++, true);
    out[26] = lacing.length;
    out.set(lacing, 27);
    let o = 27 + lacing.length;
    for (const p of packets) {
      out.set(p, o);
      o += p.length;
    }
    v.setUint32(22, crc32(out), true);
    this.pages.push(out);
  }
}

/** Nombre de segments Ogg d'un paquet */
const segments = (p: Uint8Array) => Math.floor(p.length / 255) + 1;

function opusTags(title: string): Uint8Array {
  const enc = new TextEncoder();
  const vendor = enc.encode('Piano Rythme');
  const comment = enc.encode(`TITLE=${title}`);
  const out = new Uint8Array(8 + 4 + vendor.length + 4 + 4 + comment.length);
  const v = new DataView(out.buffer);
  out.set(enc.encode('OpusTags'));
  v.setUint32(8, vendor.length, true);
  out.set(vendor, 12);
  let o = 12 + vendor.length;
  v.setUint32(o, 1, true);
  v.setUint32(o + 4, comment.length, true);
  out.set(comment, o + 8);
  return out;
}

function opusHead(channels: number, preSkip: number): Uint8Array {
  const out = new Uint8Array(19);
  const v = new DataView(out.buffer);
  out.set(new TextEncoder().encode('OpusHead'));
  out[8] = 1;
  out[9] = channels;
  v.setUint16(10, preSkip, true);
  v.setUint32(12, OPUS_RATE, true);
  return out;
}

/** Fichier .opus (Ogg) d'un enregistrement à 48 kHz. onProgress : 0..1 */
export async function encodeOpus(buf: AudioBuffer, title: string, onProgress: (p: number) => void): Promise<Blob> {
  if (buf.sampleRate !== OPUS_RATE) throw new Error('Opus : enregistrement à 48 kHz attendu.');
  const channels = Math.min(2, buf.numberOfChannels);
  const packets: { data: Uint8Array; samples: number }[] = [];
  let head: Uint8Array | null = null;
  let failure: Error | null = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      const d = new Uint8Array(chunk.byteLength);
      chunk.copyTo(d);
      packets.push({ data: d, samples: Math.round(((chunk.duration ?? 20000) * OPUS_RATE) / 1e6) });
      const desc = meta?.decoderConfig?.description;
      if (desc && !head) {
        head = ArrayBuffer.isView(desc)
          ? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength).slice()
          : new Uint8Array(desc as ArrayBuffer).slice();
      }
    },
    error: (e) => (failure = e instanceof Error ? e : new Error(String(e))),
  });
  enc.configure({ codec: 'opus', sampleRate: OPUS_RATE, numberOfChannels: channels, bitrate: BITRATE });
  const n = buf.length;
  const block = OPUS_RATE; // une seconde à la fois
  const chans = Array.from({ length: channels }, (_, c) => buf.getChannelData(c));
  for (let i = 0; i < n; i += block) {
    if (failure) break;
    const len = Math.min(block, n - i);
    const data = new Float32Array(len * channels);
    for (let c = 0; c < channels; c++) data.set(chans[c].subarray(i, i + len), c * len);
    const frame = new AudioData({ format: 'f32-planar', sampleRate: OPUS_RATE, numberOfFrames: len, numberOfChannels: channels, timestamp: Math.round((i / OPUS_RATE) * 1e6), data });
    enc.encode(frame);
    frame.close();
    // on laisse l'encodeur rattraper son retard (mémoire et avancement)
    while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
    onProgress((i + len) / n);
  }
  await enc.flush().catch((e) => (failure ??= e));
  enc.close();
  if (failure) throw failure;
  if (!packets.length) throw new Error("L'encodeur Opus n'a rien produit.");

  // en-tête : celui de l'encodeur (il connaît son délai, « pre-skip »), sinon le délai habituel de libopus
  const h: Uint8Array = head && (head as Uint8Array).length >= 19 ? head : opusHead(channels, 312);
  const preSkip = new DataView(h.buffer, h.byteOffset).getUint16(10, true);
  const ogg = new OggWriter();
  ogg.page([h], 0, 0x02); // début du flux
  ogg.page([opusTags(title)], 0);
  // paquets audio regroupés par pages d'environ une seconde ; la dernière page indique la vraie fin
  const total = preSkip + n;
  let granule = 0;
  let pagePackets: Uint8Array[] = [];
  let segs = 0;
  let pageSamples = 0;
  for (let k = 0; k < packets.length; k++) {
    const p = packets[k];
    if (segs + segments(p.data) > 255 || pageSamples >= OPUS_RATE) {
      ogg.page(pagePackets, Math.min(granule, total));
      pagePackets = [];
      segs = 0;
      pageSamples = 0;
    }
    pagePackets.push(p.data);
    segs += segments(p.data);
    pageSamples += p.samples;
    granule += p.samples;
  }
  ogg.page(pagePackets, total, 0x04); // fin du flux
  return new Blob(ogg.pages as BlobPart[], { type: 'audio/ogg; codecs=opus' });
}
