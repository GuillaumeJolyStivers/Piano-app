import numpy as np, librosa, sys
from swift_f0 import SwiftF0
S=sys.argv[1]; det=SwiftF0()
for n in sys.argv[2:]:
    y=np.fromfile(f'{S}/audio/{n}.vocals.f32',np.float32); y16=librosa.resample(y,orig_sr=44100,target_sr=16000)
    r=det.detect(y16,16000,fmin=65,fmax=1100)
    np.stack([r.pitch_hz,r.confidence,r.loudness_db]).astype(np.float32).tofile(f'{S}/audio/{n}.voicetrack.f32'); print(n, len(r.pitch_hz))
