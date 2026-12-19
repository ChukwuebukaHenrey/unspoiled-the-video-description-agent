"""Synthetic patches with known positions. No movie or inference required."""
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from trace_prop import candidate, patches
from focus_posture import activity_band
from unittest.mock import patch
import cv2 as cv
import numpy as np


class Paths(unittest.TestCase):
    @patch('focus_posture.compensate',return_value=np.eye(3))
    def test_pose_crop_keeps_the_ground_and_rejects_distributed_movement(self, transform):
        still = np.zeros((360,640,3),np.uint8)
        motion = still.copy()
        motion[100:300,455:555]=200
        x,top,end,bottom=activity_band([still,motion,motion])
        self.assertTrue(x<=455 and end>=555)
        self.assertEqual((top,bottom),(0,360))
        motion[100:300,85:185]=200
        self.assertIsNone(activity_band([still,motion,motion]))
        self.assertIsNone(activity_band([still]*3))
        transform.return_value[0,2]=60
        self.assertIsNone(activity_band([still,motion,motion]))

    def test_fall(self):
        track = {i:(101, y, 90) for i,y in enumerate([10,49,112,139,141,142,144,143])}
        _, result = candidate(track)
        self.assertEqual(result['direction'],'DOWN')
        self.assertEqual(result['frames'][0],0)
        self.assertLess(result['frames'][-1],8)

    def test_lift(self):
        heights = [150]*7+[133,118,101,84,67]+[56]*6
        track = {i:(45,y,130) for i,y in enumerate(heights)}
        _, result = candidate(track)
        self.assertEqual(result['direction'],'UP')
        del track[9]
        self.assertIsNone(candidate(track))

    def test_discontinuity_and_stillness(self):
        for heights in [[64]*21,[12,141]+[141]*10,[12,23,128,134]+[134]*10,[80,91,116,149]]:
            self.assertIsNone(candidate({i:(22,y,50) for i,y in enumerate(heights)}))
        self.assertIsNone(candidate({i:(10+i*24,10+i*10,50) for i in range(10)}))

    def test_different_colour_match_in_the_lead_or_tail_is_not_the_same_track(self):
        path = [(270,y,80) for y in (135,116,94,71,45)]
        self.assertIsNone(candidate(dict(enumerate([(12,135,110)]*5+path+[(12,45,110)]*4))))
        self.assertIsNone(candidate(dict(enumerate(path[::-1]+[(12,135,110)]*4))))

    def test_small_colour_patch_against_a_dominant_background(self):
        im=np.zeros((180,320,3),np.uint8)
        im[:]=(0,200,0)
        cv.circle(im,(124,88),7,(255,0,0),-1)
        keys=dict(patches(im))
        self.assertEqual(list(keys),[6])
        self.assertEqual(keys[6][:2],(124,88))


if __name__=='__main__':
    unittest.main()
