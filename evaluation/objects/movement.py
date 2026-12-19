"""Check direction, time reversal, camera motion and unrelated footage."""
import json
from pathlib import Path
import re
import sys

import measure_height as m

project = json.loads(Path(sys.argv[1]).read_text())['id']
assert re.fullmatch('[a-f0-9]{32}', project)
folder = Path('.local') / project
frames = m.read_frames(str(folder / 'C0.mp4'), 1.903)
assert len(frames) == 45


def check(label, images, direction):
    result = m.measure(images)
    print(label, result, flush=True)
    assert result['direction'] == direction


check('forward', frames, 'LOWER')
check('backward', frames[::-1], 'HIGHER')
check('freeze', [frames[0]] * len(frames), 'UNCLEAR')
pan = [m.cv.warpAffine(frames[0], m.np.array([[1., 0, 0], [0, 1, i]]),
                       (640, 360), borderMode=m.cv.BORDER_REFLECT) for i in range(len(frames))]
check('camera only', pan, 'UNCLEAR')
bowl = m.read_frames(str(folder / 'C2.mp4'), 1.711)
assert len(bowl) == 41
check('bowl', bowl, 'UNCLEAR')
