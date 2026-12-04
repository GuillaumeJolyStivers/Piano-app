#!/usr/bin/env python3
"""Transcription du chant en notes par GAME (openvpi, « Generative Adaptive MIDI Extractor »), graphes ONNX
(code MIT ; poids de la version 1.0.0, CC BY-NC-SA 4.0, copies ONNX bdsqlsz/GAME-1.0-*-ONNX), sur la piste
voix séparée, pour la comparer au suivi de la voix actuel (SwiftF0 + découpage).

Usage : python3 game.py --model <dossier ONNX> --slicer <dépôt GAME>/inference <voix.f32> <sortie.json>
  [--rate 44100] [--nsteps 8] [--seg 0.2] [--est 0.2] [--lang 0]
Sortie : {"notes": [{"pitch": hauteur MIDI (décimale), "start", "end"}], "secs"}
"""
import argparse
import json
import sys
import time

import numpy as np
import onnxruntime as ort
from scipy.signal import resample_poly

ap = argparse.ArgumentParser()
ap.add_argument('--model', required=True)
ap.add_argument('--slicer', required=True)
ap.add_argument('--rate', type=int, default=44100)
ap.add_argument('--nsteps', type=int, default=8)
ap.add_argument('--seg', type=float, default=0.2)
ap.add_argument('--est', type=float, default=0.2)
ap.add_argument('--radius', type=float, default=0.02)
ap.add_argument('--lang', type=int, default=0)
ap.add_argument('wav')
ap.add_argument('out')
a = ap.parse_args()

sys.path.insert(0, a.slicer)
from slicer2 import Slicer  # noqa: E402  (découpage aux silences, numpy seul)

cfg = json.load(open(f'{a.model}/config.json'))
SR, STEP = cfg['samplerate'], cfg['timestep']
S = {k: ort.InferenceSession(f'{a.model}/{k}.onnx', providers=['CPUExecutionProvider']) for k in ['encoder', 'segmenter', 'estimator', 'dur2bd', 'bd2dur']}
seg_inputs = {i.name for i in S['segmenter'].get_inputs()}

x = np.fromfile(a.wav, dtype=np.float32)
if a.rate != SR:
    x = resample_poly(x, SR, a.rate).astype(np.float32)
peak = np.abs(x).max()
if peak > 0:
    x = x / peak * 0.9

slicer = Slicer(sr=SR, threshold=-40., min_length=1000, min_interval=200, max_sil_kept=100)
chunks = slicer.slice(x)


def transcribe(w):
    dur = np.array([len(w) / SR], np.float32)
    x_seg, x_est, maskT = S['encoder'].run(None, {'waveform': w[None, :], 'duration': dur})
    known = S['dur2bd'].run(None, {'durations': dur[None, :], 'maskT': maskT})[0]
    prev = known
    radius = np.array(round(a.radius / STEP), np.int64)
    for i in range(a.nsteps):
        feed = {'x_seg': x_seg, 'known_boundaries': known, 'maskT': maskT, 'threshold': np.array(a.seg, np.float32), 'radius': radius}
        if 'language' in seg_inputs: feed['language'] = np.array([a.lang], np.int64)
        if 'prev_boundaries' in seg_inputs: feed['prev_boundaries'] = prev
        if 't' in seg_inputs: feed['t'] = np.array([i / a.nsteps], np.float32)
        prev = S['segmenter'].run(None, feed)[0]
        if 't' not in seg_inputs:
            break
    durations, maskN = S['bd2dur'].run(None, {'boundaries': prev, 'maskT': maskT})
    presence, scores = S['estimator'].run(None, {'x_est': x_est, 'boundaries': prev, 'maskT': maskT, 'maskN': maskN, 'threshold': np.array(a.est, np.float32)})
    return durations[0][maskN[0]], presence[0][maskN[0]], scores[0][maskN[0]]


t0 = time.time()
notes = []
for c in chunks:
    off = c['offset']  # déjà en secondes
    w = (c['waveform'] if isinstance(c, dict) else c).astype(np.float32)
    if len(w) < SR * 0.2:
        continue
    durs, pres, sc = transcribe(w)
    t = off
    for d, p, s in zip(durs, pres, sc):
        if p:
            notes.append({'pitch': round(float(s), 3), 'start': round(float(t), 4), 'end': round(float(t + d), 4)})
        t += float(d)
secs = time.time() - t0
json.dump({'notes': notes, 'secs': round(secs, 1)}, open(a.out, 'w'))
print(f'{a.wav} : {len(notes)} notes chantées en {secs:.0f} s ({len(chunks)} tranches)')
