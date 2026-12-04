#!/usr/bin/env python3
"""Entraîne le classifieur de notes de mélodie (petit réseau, une couche cachée ReLU) sur les données de
melfeat.mjs et l'exporte en JSON pour l'app (src/melody-model.json, lu par melody-features.ts).

Validation croisée par morceau (aucun morceau à la fois en entraînement et en test).
Usage : python3 train_melody.py <données.jsonl>[,autre.jsonl] <sortie.json> [--hidden 16] [--test banc.jsonl]
--test : AUC morceau par morceau sur des données jamais vues (par exemple Chinese Tea), pour mesurer
le transfert.
"""
import argparse
import json

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import GroupKFold
from sklearn.neural_network import MLPClassifier
from sklearn.preprocessing import StandardScaler

ap = argparse.ArgumentParser()
ap.add_argument('data')
ap.add_argument('out')
ap.add_argument('--hidden', type=int, default=16)
ap.add_argument('--test')
a = ap.parse_args()

rows = [json.loads(l) for f in a.data.split(',') for l in open(f)]
X = np.array([r['f'] for r in rows], np.float64)
y = np.array([r['y'] for r in rows])
g = np.array([r['s'] for r in rows])
print(f'{len(set(g))} morceaux, {len(y)} notes, {y.mean() * 100:.0f} % de mélodie')

def mlp():
    return MLPClassifier(hidden_layer_sizes=(a.hidden,), alpha=1e-3, max_iter=400, early_stopping=True, random_state=0)

for name, make in [('logistique', lambda: LogisticRegression(max_iter=2000)), (f'réseau {a.hidden}', mlp)]:
    aucs = []
    for tr, te in GroupKFold(n_splits=5).split(X, y, g):
        sc = StandardScaler().fit(X[tr])
        m = make().fit(sc.transform(X[tr]), y[tr])
        aucs.append(roc_auc_score(y[te], m.predict_proba(sc.transform(X[te]))[:, 1]))
    print(f'{name} : AUC {np.mean(aucs):.3f} ± {np.std(aucs):.3f}')

sc = StandardScaler().fit(X)
m = mlp().fit(sc.transform(X), y)
std = np.where(sc.scale_ > 1e-9, sc.scale_, 1.0)
model = {
    'mean': [round(float(v), 6) for v in sc.mean_],
    'std': [round(float(v), 6) for v in std],
    'W1': [[round(float(v), 6) for v in row] for row in m.coefs_[0].T],
    'b1': [round(float(v), 6) for v in m.intercepts_[0]],
    'W2': [round(float(v), 6) for v in m.coefs_[1][:, 0]],
    'b2': round(float(m.intercepts_[1][0]), 6),
}
if a.test:
    trows = [json.loads(l) for l in open(a.test)]
    Xt = np.array([r['f'] for r in trows], np.float64)
    yt = np.array([r['y'] for r in trows])
    gt = np.array([r['s'] for r in trows])
    for s in sorted(set(gt)):
        k = gt == s
        print(f'  test {s} : AUC {roc_auc_score(yt[k], m.predict_proba(sc.transform(Xt[k]))[:, 1]):.3f} ({k.sum()} notes, {yt[k].mean() * 100:.0f} % mélodie)')
json.dump(model, open(a.out, 'w'))
print('modèle écrit :', a.out)
