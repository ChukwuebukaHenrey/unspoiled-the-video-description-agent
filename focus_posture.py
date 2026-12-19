"""Find a shared crop around the most local change, with room for the floor."""
import sys
import json
from pathlib import Path
import base64

import cv2 as cv
import numpy as np
from measure_height import compensate, WIDTH, HEIGHT

cv.setNumThreads(1)


def moving_box(images):
    if len(images) < 2 or any(img is None or img.shape != images[0].shape for img in images):
        return
    gray = [cv.GaussianBlur(cv.cvtColor(im, cv.COLOR_BGR2GRAY), (5, 5), 0) for im in images]
    h, w = gray[0].shape
    if (w, h) != (WIDTH, HEIGHT):
        return
    deltas = []
    for frame in gray[1:]:
        matrix = compensate(gray[0],frame)
        if matrix is None:
            return
        aligned = cv.warpAffine(frame,matrix[:2],(w,h),borderMode=cv.BORDER_REPLICATE)
        deltas.append(cv.absdiff(gray[0],aligned))
    motion = (np.maximum.reduce(deltas) > 24).astype(np.uint8)
    if not .007 < motion.mean() < .32:
        return
    grouped = cv.morphologyEx(motion, cv.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    _, _, stats, _ = cv.connectedComponentsWithStats(grouped)
    # Exclude the thin horizontal bands left by stabilizing letterboxed footage.
    candidates = sorted((s for s in stats[1:] if s[3] >= .12*h), key=lambda s: -int(s[-1]))
    if not candidates:
        return
    x, y, width, height, size = map(int, candidates[0])
    if size < w*h*.005 or (len(candidates)>1 and candidates[1][-1] > size*.72):
        return
    if width > .64*w or height < .12*h:
        return
    # Keep framing and scale constant across time, even as the person moves.
    margin = round(width*.2)
    left, right = max(0,x-margin), min(w,x+width+margin)
    top, bottom = max(0,y-round(h*.13)), min(h,y+height+round(h*.22))
    if right-left < .19*w or bottom-top < .38*h:
        return
    return left, top, right, bottom


def activity_band(images):
    """Keep the floor under the dominant moving person in a wider shot.
    Only select a region if the camera is stable and one half accounts
    for substantially more change than the rest of the picture."""
    if len(images)!=3 or any(im is None or im.shape!=images[0].shape for im in images):
        return
    base,*later = [cv.GaussianBlur(cv.cvtColor(im,cv.COLOR_BGR2GRAY),(5,5),0) for im in images]
    h,w = base.shape
    deltas = []
    for image in later:
        transform = compensate(base,image)
        if transform is None or np.linalg.norm(transform[:2,2])>w*.04:
            return
        corrected = cv.warpAffine(image,transform[:2],(w,h),borderMode=cv.BORDER_REPLICATE)
        deltas.append(cv.absdiff(corrected,base))
    activity = (np.maximum.reduce(deltas)>24)
    if not .01<activity.mean()<.25:
        return
    width = w//2
    mass = activity.sum(axis=0)
    windows = np.convolve(mass,np.ones(width),mode='valid')
    x = int(np.argmax(windows))
    if windows[x] < .68*mass.sum():
        return
    return max(0,x-w//20),0,min(w,x+width+w//20),h


def focus(root, frames, subject=False):
    if len(frames)!=3 or frames[0]<0 or frames!=sorted(set(frames)):
        raise ValueError('Expected three ordered frames')
    images = [cv.imread(str(root / f'frame-{i}.jpg')) for i in frames]
    box = activity_band(images) if subject else moving_box(images)
    if not box:
        return {}
    x,y,r,b = box
    encoded = []
    for image in images:
        view = image[y:b,x:r]
        scale = 480 / max(view.shape)
        view = cv.resize(view,None,fx=scale,fy=scale,interpolation=cv.INTER_CUBIC)
        ok, data = cv.imencode('.jpg',view)
        if not ok:
            raise ValueError('Unable to encode the movement crop')
        encoded.append(base64.b64encode(data).decode())
    return {'images':encoded,'box':box}


if __name__ == '__main__':
    subject = sys.argv[-1]=='--subject'
    print(json.dumps(focus(Path(sys.argv[1]), list(map(int,sys.argv[2:-1] if subject else sys.argv[2:])),subject)))
