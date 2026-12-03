#!/usr/bin/env python3
"""Transcription d'un enregistrement par MuScriptor (Kyutai / Mirelo, licence CC BY-NC 4.0), avec les
graphes ONNX (fpp-ableton/muscriptor-onnx) sur le processeur, pour le comparer à Basic Pitch dans le banc.

Le décodage des jetons (vocabulaire MT3, prologue des notes tenues entre deux tranches de 5 s) vient du
code de référence (github.com/muscriptor/muscriptor, licence MIT), passé par --ref.

Usage : python3 muscriptor.py --ref <dépôt muscriptor> --model <dossier small|medium> <wav> <sortie.json> [--max 30]
Sortie : {"model", "secs", "notes": [{"pitch", "start", "end", "inst"}]} (batterie exclue)
"""
import argparse
import json
import math
import sys
import time
import types

import numpy as np
import onnxruntime as ort
import soundfile as sf
from scipy.signal import resample_poly

ap = argparse.ArgumentParser()
ap.add_argument('--ref', required=True)
ap.add_argument('--model', required=True)
ap.add_argument('--max', type=float, default=0, help='secondes à traiter (0 : tout)')
ap.add_argument('--threads', type=int, default=0)
ap.add_argument('wav')
ap.add_argument('out')
a = ap.parse_args()

# le code de référence importe torch par muscriptor/__init__ et utils/beats : on ne prend que le décodage
sys.path.insert(0, a.ref)
pkg = types.ModuleType('muscriptor'); pkg.__path__ = [f'{a.ref}/muscriptor']; sys.modules['muscriptor'] = pkg
utils = types.ModuleType('muscriptor.utils'); utils.__path__ = [f'{a.ref}/muscriptor/utils']; sys.modules['muscriptor.utils'] = utils
beats = types.ModuleType('muscriptor.utils.beats'); beats.BAR_OFFSET_MARKER = 'muscriptor:bar_offset='; sys.modules['muscriptor.utils.beats'] = beats
from muscriptor.events import ChunkBoundary, NoteEndEvent, NoteStartEvent, OpenNoteTracker, decode_model_tokens  # noqa: E402
from muscriptor.tokenizer.mt3 import MT3_FULL_PLUS_GROUP_NAMES, MT3Tokenizer  # noqa: E402
from muscriptor.tokenizer.notes import DRUM_PROGRAM  # noqa: E402

SR, SEG = 16000, 80000
tok = MT3Tokenizer(instrument_vocabulary='MT3_FULL_PLUS', max_shift_steps=1001)
names = {}
for name, gid in MT3_FULL_PLUS_GROUP_NAMES.items():
    if tok.group_program_map.get(gid):
        names[tok.group_program_map[gid][0]] = name
inst_of = lambda p: 'drums' if p == DRUM_PROGRAM else names.get(p, f'program_{p}')

opt = ort.SessionOptions()
if a.threads: opt.intra_op_num_threads = a.threads
cond = ort.InferenceSession(f'{a.model}/cond.onnx', opt, providers=['CPUExecutionProvider'])
lm = ort.InferenceSession(f'{a.model}/lm-int8.onnx', opt, providers=['CPUExecutionProvider'])
pk = next(i for i in lm.get_inputs() if i.name == 'past_k')
L, H, DH = pk.shape[0], pk.shape[3], pk.shape[4]
dim = next(i for i in lm.get_inputs() if i.name == 'prefix').shape[2]
L, H, DH = [x if isinstance(x, int) else None for x in (L, H, DH)]
# tailles connues (README du dépôt ONNX) si les dimensions sont symboliques
CFG = {768: (14, 12, 1393), 1024: (24, 16, 1395)}
card = None
if not isinstance(dim, int):
    dim = cond.get_outputs()[0].shape[2]
if dim in CFG:
    L0, H0, card = CFG[dim]
    L, H = L or L0, H or H0
DH = DH or 64
START = card  # jeton initial = taille du vocabulaire
NV = 1393     # décodage glouton sur les 1393 premiers logits

x, sr = sf.read(a.wav, dtype='float32', always_2d=True)
x = x.mean(1)
g = math.gcd(sr, SR)
x = resample_poly(x, SR // g, sr // g).astype(np.float32)
if a.max: x = x[: int(a.max * SR)]
n_chunks = math.ceil(len(x) / SEG)
print(f'{a.wav} : {len(x) / SR:.1f} s, {n_chunks} tranches, modèle {a.model} (dim {dim}, {L} couches)', file=sys.stderr)


def stream():
    tracker = OpenNoteTracker(tok._vocab, tok.frame_rate)
    for c in range(n_chunks):
        seg = np.zeros((1, SEG), np.float32)
        part = x[c * SEG:(c + 1) * SEG]
        seg[0, :len(part)] = part
        bnd = ChunkBoundary(c * 5.0, (c + 1) * 5.0 if c + 1 < n_chunks else None)
        tracker.feed(bnd)
        forced = tok.tie_section_token_ids(tracker.open_keys()) if c > 0 else []
        yield bnd
        prefix = cond.run(None, {'audio': seg, 'instrument': np.full((1, 1), -1, np.int64), 'dataset': np.full((1, 1), -1, np.int64)})[0]
        past_k = np.zeros((L, 1, 0, H, DH), np.float32)
        past_v = np.zeros((L, 1, 0, H, DH), np.float32)
        feed = [START] + forced
        for t in forced:
            tracker.feed(t)
            yield t
        pre = prefix
        for step in range(2000):
            logits, past_k, past_v = lm.run(None, {'tokens': np.array([feed], np.int64), 'prefix': pre, 'past_k': past_k, 'past_v': past_v})
            pre = np.zeros((1, 0, dim), np.float32)
            t = int(np.argmax(logits[0, :NV]))
            if t == tok.eos_id:
                break
            tracker.feed(t)
            yield t
            feed = [t]
        print(f'  tranche {c + 1}/{n_chunks} : {step + 1} jetons', file=sys.stderr)


t0 = time.time()
notes, open_ = [], {}
for ev in decode_model_tokens(stream(), tok._vocab, inst_of, frame_rate=tok.frame_rate):
    if isinstance(ev, NoteStartEvent):
        open_[ev.index] = ev
    elif isinstance(ev, NoteEndEvent):
        s = ev.start_event
        if s.instrument != 'drums':
            notes.append({'pitch': s.pitch, 'start': round(s.start_time, 4), 'end': round(ev.end_time, 4), 'inst': s.instrument})
secs = time.time() - t0
notes.sort(key=lambda n: (n['start'], n['pitch']))
json.dump({'model': a.model.rstrip('/').split('/')[-1], 'secs': round(secs, 1), 'notes': notes}, open(a.out, 'w'))
from collections import Counter
print(f'{len(notes)} notes en {secs:.0f} s ({secs / (len(x) / SR):.1f} s par seconde de musique) | ' + ', '.join(f'{k} {v}' for k, v in Counter(n['inst'] for n in notes).most_common(8)), file=sys.stderr)
