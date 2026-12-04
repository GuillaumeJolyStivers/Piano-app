#!/usr/bin/env python3
"""Reprise piano d'un enregistrement par Pop2Piano (Choi & Lee 2023, transformers), sur le processeur,
pour le banc (source P, mode « expert »). Poids sweetcocoa/pop2piano (licence non indiquée : test privé).

Usage : python pop2piano.py <wav> <sortie sans extension> [--composer composer1] [--max 0]
Sorties : <sortie>.mid (reprise brute) et <sortie>.json ({"composer", "secs", "notes": [{pitch, start, end, vel}]})
Dépendances (venv) : torch, transformers, librosa, essentia, pretty_midi, resampy, soundfile
"""
import argparse
import json
import time

import librosa
import torch
from transformers import Pop2PianoFeatureExtractor, Pop2PianoForConditionalGeneration, Pop2PianoProcessor, Pop2PianoTokenizer

ap = argparse.ArgumentParser()
ap.add_argument('wav')
ap.add_argument('out')
ap.add_argument('--composer', default='composer1')
ap.add_argument('--max', type=float, default=0)
a = ap.parse_args()

torch.set_num_threads(max(1, torch.get_num_threads()))
model = Pop2PianoForConditionalGeneration.from_pretrained('sweetcocoa/pop2piano').eval()
# Pop2PianoProcessor.from_pretrained est cassé dans transformers 5.x : on l'assemble à la main
proc = Pop2PianoProcessor(feature_extractor=Pop2PianoFeatureExtractor.from_pretrained('sweetcocoa/pop2piano'),
                          tokenizer=Pop2PianoTokenizer.from_pretrained('sweetcocoa/pop2piano'))

audio, sr = librosa.load(a.wav, sr=44100)
if a.max:
    audio = audio[: int(a.max * sr)]
t0 = time.time()
inputs = proc(audio=audio, sampling_rate=sr, return_tensors='pt')
with torch.no_grad():
    out = model.generate(input_features=inputs['input_features'], composer=a.composer)
midi = proc.batch_decode(token_ids=out, feature_extractor_output=inputs)['pretty_midi_objects'][0]
secs = time.time() - t0
midi.write(f'{a.out}.mid')
notes = [{'pitch': int(n.pitch), 'start': round(float(n.start), 4), 'end': round(float(n.end), 4), 'vel': int(n.velocity)} for i in midi.instruments for n in i.notes]
notes.sort(key=lambda n: (n['start'], n['pitch']))
json.dump({'composer': a.composer, 'secs': round(secs, 1), 'notes': notes}, open(f'{a.out}.json', 'w'))
print(f'{a.wav} : {len(notes)} notes en {secs:.0f} s ({secs / (len(audio) / sr):.2f} s par seconde de musique), {a.composer}')
