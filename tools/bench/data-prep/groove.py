# Rythme de la basse et de la grosse caisse d'un morceau, d'après les pistes séparées (stemdump.cjs) :
# batterie = mélange − (chant + basse + autres), puis attaques dans le grave, position de chaque attaque
# sur la grille de doubles croches (temps de Beat This!, beats.py). Morceau sans référence : pour voir.
# Usage : python3 tools/bench/data-prep/groove.py <dossier de données> <nom> [première mesure=1] [nombre=16]
import json, sys
import numpy as np
import librosa

D, name = sys.argv[1], sys.argv[2]
b0 = int(sys.argv[3]) - 1 if len(sys.argv) > 3 else 0
nb = int(sys.argv[4]) if len(sys.argv) > 4 else 16
A = f'{D}/audio/{name}'
rate = json.load(open(f'{A}.stems.json'))['rate']
st = {k: np.fromfile(f'{A}.{k}.f32', dtype=np.float32) for k in ('vocals', 'bass', 'other')}
mix, sr0 = librosa.load(f'{A}.wav', sr=rate, mono=True)
n = min(len(mix), *(len(v) for v in st.values()))
drums = mix[:n] - st['vocals'][:n] - st['bass'][:n] - st['other'][:n]
SR, HOP = 11025, 64
def spec(x):
    y = librosa.resample(x, orig_sr=rate, target_sr=SR)
    return np.abs(librosa.stft(y, n_fft=1024, hop_length=HOP)) ** 2
fr = librosa.fft_frequencies(sr=SR, n_fft=1024)
def band(S, a, b):
    return np.log10(1e-7 + S[(fr >= a) & (fr < b)].sum(0))
def flux(e):
    return np.maximum(0, np.diff(e, prepend=e[0]))
Sd, Sb = spec(drums), spec(st['bass'][:n])
curves = {
    'grosse caisse': flux(band(Sd, 30, 120)),
    'caisse claire': flux(band(Sd, 1000, 4000)),
    'basse (attaques)': flux(band(Sb, 30, 300)),
}
level = band(Sb, 30, 300)
bt = json.load(open(f'{A}.beatthis.json'))
def peaks(lg):
    p = 1 / (1 + np.exp(-np.array(lg)))
    return np.array([i for i in range(1, len(p) - 1) if p[i] > 0.5 and p[i] >= p[i - 1] and p[i] >= p[i + 1]]) / 50
beats, downs = peaks(bt['beatLogits']), peaks(bt['downLogits'])
beats = beats[np.argmin(abs(beats - downs[0])):]
print(f'{name} : {len(beats)} temps, {60 / np.median(np.diff(beats)):.1f} bpm, premier temps {beats[0]:.2f} s')
fps = SR / HOP
def grid(bar):
    ts = []
    for k in range(4):
        i = bar * 4 + k
        if i + 1 >= len(beats): return None
        ts += [beats[i] + (beats[i + 1] - beats[i]) * s / 4 for s in range(4)]
    return ts
def at(e, t, w=0.03):
    j = int(t * fps); r = int(w * fps)
    return e[max(0, j - r): j + r + 1].max()
nbar = len(beats) // 4 - 1
chars = ' .:-=+*#%@'
stats = {}
for k, e in curves.items():
    thr = np.percentile(e, 99.5)
    hist = np.zeros(16); rows = []
    for bar in range(nbar):
        g = grid(bar)
        v = np.array([at(e, t) for t in g]) / thr
        hist += v > 0.35
        rows.append(''.join(chars[int(np.clip(x, 0, 0.999) * 10)] for x in v))
    stats[k] = rows
    print(f'{k} : part des mesures avec une attaque à chaque double croche')
    print('   ' + ''.join(f"{'|' if i % 4 == 0 else ''}{round(100 * h / nbar):3d}" for i, h in enumerate(hist)))
lv = []
for bar in range(nbar):
    g = grid(bar)
    lv.append([level[int(t * fps): int(t * fps) + int(0.06 * fps) + 1].mean() for t in g])
lv = np.array(lv); lo, hi = np.percentile(lv, 5), np.percentile(lv, 99)
print('mesure  grosse caisse        caisse claire        basse (attaques)     niveau de la basse')
for bar in range(b0, min(nbar, b0 + nb)):
    l = ''.join(chars[int(np.clip((x - lo) / (hi - lo), 0, 0.999) * 10)] for x in lv[bar])
    cols = ['|'.join(stats[k][bar][i:i + 4] for i in range(0, 16, 4)) for k in curves]
    print(f'm{bar + 1:4d}  ' + '  '.join(cols) + '  ' + '|'.join(l[i:i + 4] for i in range(0, 16, 4)))
# vue d'ensemble : par tranche de 8 mesures, attaques de grosse caisse et de basse par mesure, niveau de basse
print('vue d\'ensemble (8 mesures) : grosse caisse / basse : attaques par mesure, niveau moyen de la basse')
for s in range(0, nbar, 8):
    kk = [sum(chars.index(c) >= 4 for c in stats['grosse caisse'][b]) for b in range(s, min(nbar, s + 8))]
    bb = [sum(chars.index(c) >= 4 for c in stats['basse (attaques)'][b]) for b in range(s, min(nbar, s + 8))]
    print(f'  m{s + 1:4d}-{min(nbar, s + 8):4d} : {np.mean(kk):4.1f} / {np.mean(bb):4.1f}   niveau {np.clip((lv[s:s + 8].mean() - lo) / (hi - lo), 0, 1):.2f}')
