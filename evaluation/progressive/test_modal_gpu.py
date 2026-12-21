"""Offline only. No Modal account, movie, network or GPU necessary."""
import hashlib
import json
import time
import unittest
from unittest.mock import patch
import modal_gpu as runner


def sample():
    return json.dumps([dict(start=8*i, end=8*i+8,
                            frames=[dict(at=8*i+n, image=f'dummy-frame-{8*i+n}') for n in (0, 2, 4)])
                       for i in range(6)]).encode()


class Stream(unittest.TestCase):
    def test_refuse_unconfirmed_spend(self):
        with patch.object(runner, 'application') as app, self.assertRaises(ValueError):
            runner.run(['full'], False)
        app.assert_not_called()

    def test_no_unpinned_data(self):
        for job in runner.INPUTS:
            with self.assertRaises(ValueError):
                runner.check_input(job, sample())

    def test_operator_deadline(self):
        with self.assertRaises(TimeoutError):
            runner.run_stream(sample(), lambda *_: self.fail(), 0)

    def test_transport_failure_stops_process(self):
        def fail(*_):
            raise ConnectionError()
        with self.assertRaises(ConnectionError):
            runner.run_stream(sample(), fail, time.monotonic()+20)

    def test_private_pipe(self):
        calls = []
        def infer(model, body):
            calls.append(model)
            request = json.loads(body)
            self.assertEqual(request['temperature'], 0)
            self.assertEqual(request['max_tokens'], 48)
            self.assertEqual(len(request['messages'][0]['content']), 4)
            decision = {1: 'check', 2: 'say'}.get(len(calls), 'quiet')
            answer = dict(decision=decision)
            if decision != 'quiet':
                answer.update(actor='man', action='lifts', object='bowl')
            return dict(choices=[dict(finish_reason='stop', message=dict(content=json.dumps(answer)))],
                        usage=dict(prompt_tokens=500, completion_tokens=12))

        job = runner.run_stream(sample(), infer, time.monotonic()+20)['jobs'][0]
        self.assertEqual(calls, ['4B', '9B']+['4B']*5)
        self.assertTrue(job['windows'][0]['reviewed'])
        self.assertEqual(job['digest'], hashlib.sha256(sample()).hexdigest())
        self.assertEqual(len(job['traces']), 6)
        self.assertNotIn('dummy-frame', json.dumps(job))
        self.assertNotIn('bowl', json.dumps(job['spans']))
        self.assertEqual(job['windows'][-1]['deadline'], 56)
