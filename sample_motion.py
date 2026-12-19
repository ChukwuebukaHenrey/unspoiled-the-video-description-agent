"""Additional wide views inside one shot. No sampling beyond the evidence boundary."""
import json
from pathlib import Path
import sys

import cv2 as cv
import numpy as np


def sample(root, start, stop, frames):
    if not 0 <= start < stop or not 2 <= len(frames) <= 4 or sorted(set(frames)) != frames:
        raise ValueError('Invalid movement window')
    if frames[0] < start or frames[-1] >= stop:
        raise ValueError('Frame outside window')
    cv.setNumThreads(1)
    cap = cv.VideoCapture(str(root / 'film.mp4'))
    lut = np.asarray(255 * (np.arange(256) / 255) ** (1 / 1.45), dtype='uint8')
    try:
        if abs(cap.get(cv.CAP_PROP_FPS) - 24) > .01 or stop > cap.get(cv.CAP_PROP_FRAME_COUNT):
            raise ValueError('Invalid time base')
        # Decode in order to avoid any dependence on the keyframe seek policy.
        for i in range(frames[-1] + 1):
            if not cap.grab():
                raise ValueError('Incomplete timeline')
            if i not in frames or (root / f'frame-{i}.jpg').exists():
                continue
            ok, frame = cap.retrieve()
            if not ok:
                raise ValueError('Frame unavailable')
            view = cv.LUT(cv.resize(frame, (640, 360)), lut)
            out = root / f'frame-{i}.jpg'
            temp = out.with_suffix('.tmp.jpg')
            if not cv.imwrite(str(temp), view):
                raise ValueError('Cannot save view')
            temp.replace(out)
    finally:
        cap.release()


if __name__ == '__main__':
    sample(Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), list(map(int, sys.argv[4:])))
