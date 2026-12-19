"""Scan every decoded frame, including speech. Only selected frames go to Qwen."""
from pathlib import Path
import sys
import json
import cv2 as cv
import numpy as np

cv.setNumThreads(1)
root = Path(sys.argv[1])
meta = json.loads((root / 'source.json').read_text())
cap = cv.VideoCapture(str(root / 'film.mp4'))
if abs(cap.get(cv.CAP_PROP_FPS)-24) > .01:
    raise ValueError('Expected 24 fps')
cuts = {round(t*24) for t in meta['cuts']}
previous = None
motion = []
while True:
    ok, image = cap.read()
    if not ok:
        break
    small = cv.cvtColor(cv.resize(image, (160, 90)), cv.COLOR_BGR2GRAY)
    # Measure change over a quarter second. No optical event crosses a cut.
    if len(motion) in cuts or previous is None:
        history = []
    delta = cv.absdiff(history[0], small) if history else np.zeros_like(small)
    motion.append(round(float((delta > 17).mean()), 4))
    history = history[-5:] + [small]
    previous = small
cap.release()
n = len(motion)
if n < 20 or abs(n/24-meta['duration']) > .25:
    raise ValueError('Incomplete decode')
boundaries = [0, *sorted(t for t in cuts if 0 < t < n), n]
shots = []
for start, end in zip(boundaries, boundaries[1:]):
    # Bound long shots. Keep very short cuts visible in the coverage ledger.
    parts = int(np.ceil((end-start)/120))
    edges = np.linspace(start, end, parts+1, dtype=int).tolist()
    for a, b in zip(edges, edges[1:]):
        length = b-a
        times = [a+round((length-1)*f) for f in (.04, .25, .5, .75, .96)]
        peak = max(range(a, b), key=motion.__getitem__)
        if length >= 16 and a+.20*length < peak < a+.80*length:
            times[2] = peak
        times = sorted(set(times))
        shots.append(dict(index=len(shots), start=a, end=b, peak=peak,
                          change=max(motion[a:b]), frames=times))
wanted = {frame for shot in shots for frame in shot['frames']}
lut = np.asarray(255 * (np.arange(256)/255)**(1/1.45), dtype='uint8')
cap = cv.VideoCapture(str(root/'film.mp4'))
for i in range(n):
    if not cap.grab():
        raise ValueError('Incomplete timeline')
    if i in wanted:
        ok, frame = cap.retrieve()
        if not ok or not cv.imwrite(str(root/f'frame-{i}.jpg'), cv.LUT(cv.resize(frame, (640,360)),lut)):
            raise ValueError('Frame unavailable')
        # A second view for object tracking. Center on the working area
        # below face height and leave enough width for a second hand.
        height, width = frame.shape[:2]
        roi = frame[int(.29*height):int(.89*height), int(.2*width):int(.8*width)]
        if not cv.imwrite(str(root/f'detail-{i}.jpg'), cv.LUT(cv.resize(roi,(640,360)),lut)):
            raise ValueError('Detail unavailable')
cap.release()
print(json.dumps(dict(frames=n, shots=shots)))
