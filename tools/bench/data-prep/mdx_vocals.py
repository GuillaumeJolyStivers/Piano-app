#!/usr/bin/env python3
"""Piste voix par un modèle MDX-Net d'UVR (Kim_Vocal_2 : KimberleyJensen / Ultimate Vocal Remover, MIT),
graphe ONNX (copie aaatmy/uvr-mdx-net-onnx), pour comparer à la voix de HTDemucs.

Traitement d'UVR (separate.py) : 44,1 kHz stéréo, tranches de 256 trames, STFT (fenêtre de Hann,
centrée), on garde les dim_f premières fréquences, 4 plans (réel/imaginaire × gauche/droite), le modèle
prédit la voix, puis STFT inverse (fréquences manquantes à zéro) ; bords de tranche retirés.

Usage : python3 mdx_vocals.py --model Kim_Vocal_2.onnx <morceau.wav> <voix.f32> [--n_fft 7680 --dim_f 3072]
Sortie : voix mono (moyenne des deux canaux), float32, 44,1 kHz.
"""
import argparse
import time

import numpy as np
import onnxruntime as ort
import soundfile as sf
from scipy.signal import get_window

ap = argparse.ArgumentParser()
ap.add_argument('--model', required=True)
ap.add_argument('--n_fft', type=int, default=7680)
ap.add_argument('--hop', type=int, default=1024)
ap.add_argument('--dim_f', type=int, default=3072)
ap.add_argument('--dim_t', type=int, default=256)
ap.add_argument('wav')
ap.add_argument('out')
a = ap.parse_args()

x, sr = sf.read(a.wav, dtype='float32', always_2d=True)
assert sr == 44100, f'44,1 kHz attendu ({sr})'
x = x.T  # [2, n]
if x.shape[0] == 1:
    x = np.repeat(x, 2, axis=0)
x = x[:2]

N, H, F, T = a.n_fft, a.hop, a.dim_f, a.dim_t
win = get_window('hann', N).astype(np.float32)  # périodique, comme torch.hann_window
chunk = H * (T - 1)
trim = N // 2
gen = chunk - 2 * trim
n = x.shape[1]
pad = gen - n % gen
mix = np.concatenate([np.zeros((2, trim), np.float32), x, np.zeros((2, pad), np.float32), np.zeros((2, trim), np.float32)], axis=1)


def stft(sig):  # sig [2, chunk] → [2, N/2+1, T] complexe (center=True, réflexion)
    p = np.pad(sig, ((0, 0), (N // 2, N // 2)), mode='reflect')
    frames = np.lib.stride_tricks.sliding_window_view(p, N, axis=1)[:, ::H][:, :T]
    return np.fft.rfft(frames * win, axis=2).transpose(0, 2, 1)


def istft(spec):  # spec [2, N/2+1, T] → [2, chunk]
    frames = np.fft.irfft(spec.transpose(0, 2, 1), n=N, axis=2) * win
    L = N + H * (T - 1)
    out = np.zeros((2, L), np.float32)
    wsum = np.zeros(L, np.float32)
    for t in range(T):
        out[:, t * H:t * H + N] += frames[:, t]
        wsum[t * H:t * H + N] += win ** 2
    out = out / np.maximum(wsum, 1e-8)
    return out[:, N // 2:N // 2 + chunk]


sess = ort.InferenceSession(a.model, providers=['CPUExecutionProvider'])
iname = sess.get_inputs()[0].name
t0 = time.time()
voc = []
for start in range(0, mix.shape[1] - chunk + 1, gen):
    seg = mix[:, start:start + chunk]
    S = stft(seg)[:, :F]  # [2, F, T]
    inp = np.stack([S[0].real, S[0].imag, S[1].real, S[1].imag])[None].astype(np.float32)
    o = sess.run(None, {iname: inp})[0][0]  # [4, F, T]
    spec = np.zeros((2, N // 2 + 1, T), np.complex64)
    spec[0, :F] = o[0] + 1j * o[1]
    spec[1, :F] = o[2] + 1j * o[3]
    voc.append(istft(spec)[:, trim:trim + gen])
v = np.concatenate(voc, axis=1)[:, :n]
mono = v.mean(axis=0).astype(np.float32)
mono.tofile(a.out)
print(f'{a.wav} : voix {len(mono) / sr:.1f} s en {time.time() - t0:.0f} s (crête {np.abs(mono).max():.2f})')
