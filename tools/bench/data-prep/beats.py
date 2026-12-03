import numpy as np, librosa, json, sys, onnxruntime as ort
S=sys.argv[1]; D=f'{S}/models/beatthis'
mel = np.fromfile(f'{D}/mel.bin', np.float32).reshape(513, 128)
sess = ort.InferenceSession(f'{D}/small0.onnx')
def feats(y):
    win = 0.5 - 0.5*np.cos(2*np.pi*np.arange(1024)/1024)
    X = np.abs(librosa.stft(y, n_fft=1024, hop_length=441, window=win, center=True, pad_mode='reflect')) / np.sqrt(1024)
    return np.log1p(1000 * (X.T @ mel)).astype(np.float32)
def predict(F, chunk=1500, border=6):
    T = len(F); starts = list(np.arange(-border, T - border, chunk - 2*border))
    if T > chunk - 2*border: starts[-1] = T - (chunk - border)
    b = np.full(T, -1e9, np.float32); d = np.full(T, -1e9, np.float32); filled = np.zeros(T, bool)
    for s in starts:
        s = int(s); seg = np.zeros((chunk, 128), np.float32); lo, hi = max(0, s), min(T, s + chunk); seg[lo - s:hi - s] = F[lo:hi]
        ob, od = sess.run(None, {'spect': seg[None]})
        for i in range(border, chunk - border):  # keep_first : on garde la première prédiction de chaque trame
            t = s + i
            if 0 <= t < T and not filled[t]: b[t] = ob[0, i]; d[t] = od[0, i]; filled[t] = True
    return b, d
def peaks(x):
    from scipy.ndimage import maximum_filter1d
    m = (x == maximum_filter1d(x, 7, mode='constant', cval=-1e9)) & (x > 0)
    idx = np.nonzero(m)[0]; out = []
    for i in idx:
        if out and i - out[-1] <= 1: out[-1] = (out[-1] + i) / 2  # doublons voisins
        else: out.append(i)
    return np.array(out, float) / 50
for name in sys.argv[2:]:
    y, _ = librosa.load(f'{S}/audio/{name}.wav', sr=22050, mono=True)
    b, d = predict(feats(y)); beats = peaks(b); down = peaks(d)
    down = np.unique([beats[np.argmin(np.abs(beats - t))] for t in down]) if len(beats) else down
    json.dump({'beats': beats.tolist(), 'downbeats': down.tolist(), 'beatLogits': b.round(3).tolist(), 'downLogits': d.round(3).tolist()}, open(f'{S}/audio/{name}.beatthis.json', 'w'))
    print(name, len(beats), 'temps', len(down), 'premiers temps', 'tempo≈', round(60 / np.median(np.diff(beats)), 1))
