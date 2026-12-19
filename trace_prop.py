"""Find a compact colour patch moving vertically against a stable background.

Coordinates are candidate frame selectors only. A track is never authority
for what the object is, who has it or whether it was released.
"""
import json
from pathlib import Path
import sys

import cv2 as cv
import numpy as np


COLOURS = ('red', 'orange', 'yellow-green', 'green', 'green', 'blue', 'blue', 'purple', 'pink')


def patches(img):
    h, s, v = cv.split(cv.cvtColor(img, cv.COLOR_BGR2HSV))
    visible = (s > 125) & (v > 100)
    hue = h.astype(np.int16)
    for k in np.unique(((hue[visible] + 10) // 20) % 9):
        diff = np.abs(hue - int(k) * 20)
        mask = ((diff <= 13) | (diff >= 167)) & visible
        if not 30 <= mask.sum() <= 1800:
            continue
        n, _, stats, centres = cv.connectedComponentsWithStats(mask.astype(np.uint8))
        ix = max(range(1, n), key=lambda i: stats[i, 4])
        _, _, w, height, area = stats[ix]
        if area >= 30 and max(w, height) < 62 and area > w*height*.35:
            yield int(k), (*map(float, centres[ix]), int(area))


def candidate(track):
    """Require a continuous track, travel through intermediate heights and
    support before/after. Return only frames through the last witness."""
    best = None
    for start, (x, y, area) in track.items():
        if start+1 not in track:
            continue
        for length in range(2, 26):
            stop = start + length
            if stop not in track:
                break
            ex, ey, _ = track[stop]
            dy = ey - y
            if abs(dy) < 38 or abs(ex-x) > abs(dy)*.48:
                continue
            path = [track[i] for i in range(start, stop+1)]
            if any(abs(px-x) > 29 or not .25 <= size/area <= 4 for px, _, size in path):
                continue
            if any(abs(a[0]-b[0]) > 15 or abs(a[1]-b[1]) > 78 for a,b in zip(path,path[1:])):
                continue
            heights = [(pt[1]-y)/dy for pt in path]
            if sum(abs(a-b) for a,b in zip(heights,heights[1:])) > 1.18:
                continue
            mid = min(range(len(path)), key=lambda i: abs(heights[i]-.5))
            if not .20 < heights[mid] < .80:
                continue
            if dy < 0 and not all(i in track and abs(track[i][1]-y)<6 for i in range(start-5,start)):
                continue
            if not all(i in track and abs(track[i][1]-ey)<22 for i in range(stop+1,stop+5)):
                continue
            before = start if dy>0 else start-5
            witnesses = [track[i] for i in range(before,stop+5)]
            if any(abs(px-x)>29 or not .25 <= size/area <= 4 for px,_,size in witnesses):
                continue
            if any(abs(a[0]-b[0])>15 or abs(a[1]-b[1])>78 for a,b in zip(witnesses,witnesses[1:])):
                continue
            score = abs(dy) - length*.8
            if best is None or score > best[0]:
                # Look back far enough to see an initial resting position.
                frames = [before, start+mid, stop+4]
                x0,y0,_ = witnesses[0]
                best = score, dict(frames=frames, direction='DOWN' if dy>0 else 'UP',
                                   travel=round(dy), x=round(x0/3.2), y=round(y0/1.8))
    return best


def scan(root, start, stop):
    if not 0 <= start < stop or stop-start > 240:
        raise ValueError('Invalid track range')
    cv.setNumThreads(1)
    cap = cv.VideoCapture(str(root / 'film.mp4'))
    tracks, background = {}, {}
    try:
        if abs(cap.get(cv.CAP_PROP_FPS) - 24) > .01 or stop > cap.get(cv.CAP_PROP_FRAME_COUNT):
            raise ValueError('Invalid clip')
        cap.set(cv.CAP_PROP_POS_FRAMES, start)
        for i in range(start,stop):
            ok, frame = cap.read()
            if not ok:
                raise ValueError('Missing frame')
            tiny = cv.resize(frame,(320,180))
            background[i] = cv.cvtColor(tiny, cv.COLOR_BGR2GRAY)
            for key, patch in patches(tiny):
                tracks.setdefault(key,{})[i] = patch
    finally:
        cap.release()
    options = []
    for k,track in tracks.items():
        result = candidate(track)
        if result:
            score, data = result
            a, _, b = data['frames']
            if np.mean(cv.absdiff(background[a],background[b]) > 25) < .28:
                options.append((score, {**data, 'colour': COLOURS[k]}))
    return max(options, key=lambda pair:pair[0])[1] if options else None


if __name__ == '__main__':
    print(json.dumps(scan(Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]))))
