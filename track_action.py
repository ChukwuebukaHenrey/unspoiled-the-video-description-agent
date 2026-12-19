"""Find a close view of coordinated movement using only two input frames."""
import sys
import json
import base64
from pathlib import Path

import cv2 as cv
import numpy as np

cv.setNumThreads(1)


def track(a, b):
    height, width = a.shape
    corners = cv.goodFeaturesToTrack(a, 400, .007, 8, blockSize=7)
    if corners is None:
        return None
    end, forward, error = cv.calcOpticalFlowPyrLK(a, b, corners, None)
    back, reverse, _ = cv.calcOpticalFlowPyrLK(b, a, end, None)
    # Reject occlusions and tracks which drift on a round trip. Motion is
    # used for attention only. It cannot establish identity or a transfer.
    keep = (forward.ravel() > 0) & (reverse.ravel() > 0) & (error.ravel() < 14)
    keep &= np.linalg.norm((corners-back)[:, 0], axis=1) < 1.5
    keep &= np.linalg.norm((corners-end)[:, 0], axis=1) > width/160
    if keep.sum() < 6:
        return None
    centers = []
    for points in (corners, end):
        xy = points[keep, 0, :]
        center = np.median(xy, axis=0)
        if not np.all(np.isfinite(center)):
            return None
        # Dispersed points often represent a cut or a pan. A wider view
        # is preferable to an arbitrary close-up in that case.
        radius = np.linalg.norm(xy-center, axis=1)
        if np.median(radius) > width*.24:
            return None
        centers.append(center)
    return centers, int(keep.sum())


def focus(directory, indices):
    if len(indices) != 2 or not 0 <= indices[0] < indices[1]:
        raise ValueError('Expected two ordered source frames')
    frames = [cv.imread(str(directory/f'frame-{i}.jpg')) for i in indices]
    if any(frame is None for frame in frames):
        raise ValueError('Missing image')
    result = track(*(cv.cvtColor(im, cv.COLOR_BGR2GRAY) for im in frames))
    if not result:
        return {'tracks': 0}
    centers, count = result
    encoded = []
    for frame, center in zip(frames, centers):
        h, w = frame.shape[:2]
        width, height = round(w*.36), round(h*.40)
        x, y = np.clip(np.rint(center-[width/2, height/2]).astype(int), 0, [w-width, h-height])
        crop = frame[y:y+height, x:x+width]
        ok, jpg = cv.imencode('.jpg', cv.resize(crop, (512, 320), interpolation=cv.INTER_CUBIC))
        if not ok:
            raise ValueError('Could not encode detail')
        encoded.append(base64.b64encode(jpg).decode())
    return {'tracks': count, 'images': encoded}


if __name__ == '__main__':
    print(json.dumps(focus(Path(sys.argv[1]), list(map(int, sys.argv[2:])))))
