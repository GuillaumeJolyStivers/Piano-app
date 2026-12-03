import sys, json, numpy as np, librosa, onnxruntime as ort
S = sys.argv[1]; cfg = json.load(open(f'{S}/models/chordmini/config.json'))
sess = ort.InferenceSession(f'{S}/models/chordmini/chordnet.onnx')
voc = cfg['chordVocab']
def logits_of(y):
    C = librosa.cqt(y, sr=22050, hop_length=2048, fmin=cfg['fmin'], n_bins=144, bins_per_octave=24)
    F = np.log(np.abs(C) + 1e-6).T.astype(np.float32)
    T = F.shape[0]; W = -(-T // 108); G = -(-W // 16)
    Fp = np.concatenate([F, np.zeros((G * 16 * 108 - T, 144), np.float32)]).reshape(G * 16, 108, 144)
    return np.concatenate([sess.run(None, {'features': Fp[g*16:(g+1)*16]})[0] for g in range(G)]).reshape(-1, 170)[:T]
for spec in sys.argv[2:]:
    name, _, src = spec.partition('=')
    if src:  # pistes séparées : somme de fichiers f32 mono 44,1 kHz
        y = sum(np.fromfile(f'{S}/audio/{name}.{p}.f32', np.float32) for p in src.split('+'))
        y = librosa.resample(y, orig_sr=44100, target_sr=22050)
    else:
        y, _ = librosa.load(f'{S}/audio/{name}.wav', sr=22050, mono=True)
    L = logits_of(y)
    np.save(f'{S}/audio/{name}{"." + src if src else ""}.chordnet.npy', L)
    L.astype(np.float32).tofile(f'{S}/audio/{name}{"." + src if src else ""}.chordnet.f32')
    print(name, src or 'mix', L.shape)
