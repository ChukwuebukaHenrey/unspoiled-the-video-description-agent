"""Corroborate vertical motion of a long, straight prop in a single shot.

No caption, object name or desired direction is an input. This measures a
dominant central edge, so the result cannot establish object identity.
"""
import json
import math
import sys

import cv2 as cv
import numpy as np

cv.setNumThreads(1)
WIDTH, HEIGHT = 640, 360
LUT = (255 * (np.arange(256) / 255) ** (1 / 1.55)).astype('uint8')


def read_frames(path, gap):
    if not 1.5 <= gap <= 6:
        return []
    clip = cv.VideoCapture(path)
    frames = []
    try:
        if abs(clip.get(cv.CAP_PROP_FPS) - 24) > .01:
            return []
        # Only complete frames from the pause, never the three-second tail.
        for _ in range(math.floor(gap * 24)):
            ok, image = clip.read()
            if not ok:
                return []
            small = cv.resize(image, (WIDTH, HEIGHT))
            frames.append(cv.LUT(cv.cvtColor(small, cv.COLOR_BGR2GRAY), LUT))
    finally:
        clip.release()
    return frames


def compensate(previous, current):
    # Align the two frames with the consensus of widely spaced corners.
    points = cv.goodFeaturesToTrack(previous, 350, .01, 8)
    if points is None or len(points) < 30:
        return None
    next_points, valid, error = cv.calcOpticalFlowPyrLK(
        previous, current, points, None, winSize=(17, 17), maxLevel=2)
    ok = (valid.ravel() == 1) & (error.ravel() < 15)
    if ok.sum() < 30:
        return None
    src = points.reshape(-1, 2)[ok]
    dst = next_points.reshape(-1, 2)[ok]
    matrix, inliers = cv.estimateAffinePartial2D(src, dst, ransacReprojThreshold=1.5)
    if matrix is None or inliers.sum() < 25 or inliers.mean() < .35:
        return None
    spread = np.ptp(src[inliers.ravel().astype(bool)], axis=0)
    if spread[0] < .5 * WIDTH or spread[1] < .3 * HEIGHT:
        return None
    if not .92 < np.linalg.norm(matrix[0, :2]) < 1.08:
        return None
    return np.vstack((cv.invertAffineTransform(matrix), [0, 0, 1]))


def central_edge(detector, image, transform):
    segments = detector.detect(image)[0]
    if segments is None:
        return None
    lines = segments.reshape(-1, 4)
    # Keep substantial edges near the image center. Exclude letterbox bars.
    inside = np.all((lines[:, 1::2] > .15 * HEIGHT) & (lines[:, 1::2] < .85 * HEIGHT), axis=1)
    nearby = np.abs(lines[:, 0] + lines[:, 2] - WIDTH) < .45 * WIDTH
    selected = lines[inside & nearby & (np.abs(lines[:, 0] - lines[:, 2]) >= .11 * WIDTH)]
    if not len(selected):
        return None
    edges = []
    for x, y, u, v in cv.transform(selected.reshape(-1, 1, 2), transform[:2]).reshape(-1, 4):
        if abs(u-x) < .1 * WIDTH or abs(v-y) > abs(u-x):
            continue
        slope = (v-y)/(u-x)
        center = y + (WIDTH/2-x)*slope
        if .1 * HEIGHT < center < .9 * HEIGHT:
            edges.append((abs(u-x), center, slope, min(u, x), max(u, x)))
    if not edges:
        return None
    best = max(edges)
    # Two strong edges at different heights give no unique track.
    if any(e[0] > .8 * best[0] and abs(e[1]-best[1]) > .05 * HEIGHT for e in edges):
        return None
    return best


def measure(images):
    unknown = {'direction': 'UNCLEAR'}
    if len(images) < 12:
        return unknown
    transform = np.eye(3)
    detector = cv.createLineSegmentDetector()
    longest, run = [], []
    for index, image in enumerate(images):
        if index:
            step = compensate(images[index-1], image)
            if step is None:
                return unknown
            transform = transform @ step
        edge = central_edge(detector, image, transform)
        if edge is None:
            run = []
            continue
        if run:
            prior = run[-1][1]
            if (abs(edge[1]-prior[1]) > .05*HEIGHT or abs(edge[2]-prior[2]) > .12 or
                    min(edge[4], prior[4])-max(edge[3], prior[3]) < .05*WIDTH):
                run = []
        run.append((index, edge))
        if len(run) > len(longest):
            longest = run
    if len(longest) < .7 * len(images):
        return unknown
    # Compare at a column that lies *inside* every measured segment.
    left = max(e[3] for _, e in longest)
    right = min(e[4] for _, e in longest)
    if right-left < .02 * WIDTH:
        return unknown
    x = (left+right)/2
    ys = [e[1]+e[2]*(x-WIDTH/2) for _, e in longest]
    delta = float(np.median(ys[-3:])-np.median(ys[:3]))
    travel = float(np.abs(np.diff(ys)).sum())
    if abs(delta) < .07 * HEIGHT or abs(delta) < .55 * travel:
        return unknown
    return dict(direction='LOWER' if delta > 0 else 'HIGHER', pixels=round(abs(delta)),
                tracked=len(longest), frames=len(images))


if __name__ == '__main__':
    print(json.dumps(measure(read_frames(sys.argv[1], float(sys.argv[2])))))
