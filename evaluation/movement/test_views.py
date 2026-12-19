"""Test sampling and the second camera view without using any movie footage."""
from pathlib import Path
import sys
import tempfile
import unittest
import cv2 as cv
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from sample_motion import sample
from focus_posture import moving_box, focus


class MotionViews(unittest.TestCase):
    def test_reject_unordered_or_future_indices(self):
        for fs in ([8,8,9], [6,4], [0,6,8], [7,10,11], [7], [3,4,5,6,7]):
            with self.assertRaises(ValueError):
                sample(Path('/unused'),2,11,fs)

    def test_decode_by_frame_number_and_keep_existing_views(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            writer=cv.VideoWriter(str(root/'film.mp4'),cv.VideoWriter_fourcc(*'mp4v'),24,(128,72))
            self.assertTrue(writer.isOpened())
            for i in range(12):
                writer.write(np.full((72,128,3),15+i*17,np.uint8))
            writer.release()
            sample(root,1,10,[1,4,9])
            levels=[cv.imread(str(root/f'frame-{i}.jpg')).mean() for i in (1,4,9)]
            self.assertTrue(levels[0]<levels[1]<levels[2])
            self.assertFalse((root/'frame-10.jpg').exists())
            (root/'frame-4.jpg').write_bytes(b'existing')
            sample(root,1,10,[1,4,9])
            self.assertEqual((root/'frame-4.jpg').read_bytes(),b'existing')

    def test_static_or_panning_background_is_not_a_person(self):
        rng=np.random.default_rng(33)
        bg=rng.integers(40,180,(360,640,3),np.uint8)
        self.assertIsNone(moving_box([bg]*3))
        self.assertIsNone(moving_box([np.roll(bg,i,axis=0) for i in [0,3,6]]))
        self.assertIsNone(moving_box([np.zeros_like(bg)]*3))

    def test_same_box_follows_local_change_with_camera_movement(self):
        rng=np.random.default_rng(88)
        bg=rng.integers(45,115,(360,640,3),np.uint8)
        frames=[]
        for i,y in enumerate([50,110,145]):
            pic=bg.copy()
            cv.rectangle(pic,(116,y),(272,300),(220,220,220),-1)
            frames.append(np.roll(pic,3*i,axis=0))
        box=moving_box(frames)
        self.assertIsNotNone(box)
        self.assertTrue(box[0]<116 and box[2]>272 and box[1]<50 and box[3]>145)
        with tempfile.TemporaryDirectory() as d:
            for n,frame in enumerate(frames):
                cv.imwrite(str(Path(d)/f'frame-{n}.jpg'),frame)
            self.assertEqual(len(focus(Path(d),[0,1,2])['images']),3)


if __name__=='__main__':
    unittest.main()
