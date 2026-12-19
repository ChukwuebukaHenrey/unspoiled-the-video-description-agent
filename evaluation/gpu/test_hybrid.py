"""Check frozen results and fail on changed inputs, scores or model routing."""
from pathlib import Path
import tempfile
import unittest

from compare_hybrid import ROOT, verify, read, render

RUNS=Path(__file__).resolve().parent/'runs'


class RecordedHybrid(unittest.TestCase):
    def setUp(self):
        self.raw=read(RUNS/'hybrid.json')
        self.previous=read(RUNS/'individual.json')
        work=tempfile.TemporaryDirectory(dir=ROOT)
        self.addCleanup(work.cleanup)
        self.work=Path(work.name)

    def test_scores_and_shipped_page_match_verified_run(self):
        summary,rows=verify(self.raw,self.previous,self.work)
        self.assertEqual(len(rows),16)
        self.assertEqual(len([r for r in rows if r['calls_4B']]),14)
        self.assertTrue(0<len(summary['referrals'])<14)
        self.assertEqual(summary['hybrid']['all']['correct'],16)
        self.assertEqual(summary['hybrid']['all']['pairs_correct'],6)
        self.assertEqual(summary['scope_changes'],['C4'])
        self.assertEqual(summary['first_combined']['false_alarms'],1)
        self.assertEqual([r['id'] for r in rows if r['scope']=='STILL'],['C4'])
        self.assertTrue(all(r['calls_9B']==0 for r in rows if not r['referred']))
        self.assertEqual((ROOT/'public/hybrid.html').read_text(),render(summary,rows,self.raw,offline=False))

    def test_report_changes_do_not_pass_validation(self):
        # Skip replay of the archived baseline in these negative tests.
        from unittest.mock import patch
        with patch('compare_hybrid.compare',return_value=({},[])):
            trials=self.raw['results']['4B']['trials']
            for key,value,match in [('fingerprint','invented','fingerprint'),('correct',not trials[0]['correct'],'score')]:
                with self.subTest(field=key),patch.dict(trials[0],{key:value}),self.assertRaisesRegex(ValueError,match):
                    verify(self.raw,self.previous,self.work)
            with patch.dict(self.raw['results']['9B'],reviewed=[]),self.assertRaisesRegex(ValueError,'Referral mismatch'):
                verify(self.raw,self.previous,self.work)
            with patch.dict(self.raw['results']['9B'],loaded_gpu_MiB=0),self.assertRaisesRegex(ValueError,'GPU unverified'):
                verify(self.raw,self.previous,self.work)


if __name__=='__main__':
    unittest.main()
