"""Exercise the optical attention tool on texture, not the study films."""
import base64
from pathlib import Path
import sys
import tempfile
import unittest

import cv2 as cv
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from track_action import focus, track  # noqa: E402


class AttentionTest(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(71)
        self.patch = rng.integers(40, 246, size=(78, 95), dtype=np.uint8)

    def frame(self, x=123, y=180):
        image = np.zeros((360, 640), dtype=np.uint8)
        image[y:y+78, x:x+95] = self.patch
        return image

    def test_motion_at_either_edge(self):
        for x, y, dx in [(4, 26, 11), (526, 141, -10), (249, 226, 18)]:
            with self.subTest(x=x):
                centers, tracks = track(self.frame(x, y), self.frame(x+dx, y+3))
                self.assertGreaterEqual(tracks, 6)
                self.assertAlmostEqual(centers[0][0], x+47, delta=15)
                self.assertAlmostEqual(centers[0][1], y+39, delta=14)
                self.assertAlmostEqual(centers[1][0]-centers[0][0], dx, delta=1.5)

    def test_no_texture_or_stationary_tool(self):
        image = self.frame()
        self.assertIsNone(track(image, image))
        self.assertIsNone(track(image*0, image*0))

    def test_prefix_independent_of_future(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            for f, x in [(31, 69), (42, 82)]:
                assert cv.imwrite(str(folder/f'frame-{f}.jpg'), self.frame(x))
            result = focus(folder, [31, 42])
            assert cv.imwrite(str(folder/'frame-60.jpg'), self.frame(392))
            self.assertEqual(result, focus(folder, [31, 42]))
            self.assertEqual(len(result['images']), 2)
            for data in result['images']:
                image = cv.imdecode(np.frombuffer(base64.b64decode(data), dtype=np.uint8), 1)
                self.assertEqual(image.shape, (320, 512, 3))
                self.assertGreater(float(image.max()), 150)
            for bad in [[31], [42, 31], [31, 31], [-1, 31]]:
                with self.assertRaises(ValueError):
                    focus(folder, bad)


if __name__ == '__main__':
    unittest.main()
