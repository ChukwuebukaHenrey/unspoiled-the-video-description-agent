"""Check the exported speech against original sound and the emitted timeline."""
from pathlib import Path
import json
import subprocess
import sys
import numpy as np


def read(path):
    return json.loads(path.read_text())


def decode(path):
    args = ['ffmpeg', '-v', 'error', '-i', str(path), '-vn', '-ar', '48000',
            '-ac', '1', '-f', 'f32le', '-']
    return np.frombuffer(subprocess.check_output(args), '<f4').astype(float)


def sample(t):
    return round(t * 48000)


def verify(folder):
    raw = Path('.local')/read(folder/'input.json')['id']
    plan, speech = read(folder/'mix.json'), read(raw/'source.json')['speech']
    original, mixed, voice = map(decode, [raw/'film.mp4', folder/'agent.mp4', folder/'agent-voice.m4a'])
    n = sample(plan['duration'])
    assert all(abs(len(wav)-n) < 1024 for wav in (mixed, voice))
    holds = [(c.get('holdAt', c['at'])/24, c['pause']/24) for c in plan['cues'] if c['pause']]
    correlations = []
    # Check encoded speech windows after accounting for each inserted hold.
    for start, end in speech:
        end = min(end, plan['frames']/24)
        assert not any(start <= at < end for at, _ in holds)
        delay = sum(duration for at, duration in holds if at <= start)
        assert not any(c['start'] < end+delay and c['end'] > start+delay for c in plan['cues'])
        a, b = sample(start)+768, sample(end)-768
        if b-a < 960:
            continue
        x, y = original[a:b], mixed[a+sample(delay):b+sample(delay)]
        if np.std(x) > .0001:
            correlations.append(float(np.corrcoef(x, y)[0, 1]))
    # A nonverbal soundtrack may have no detected dialogue. In that case,
    # compare half-second stretches outside all narration and pause edges.
    if not speech:
        for i in range(0, plan['frames'] - 12, 12):
            start, end = i/24, (i+12)/24
            if any(start <= when <= end for when, _ in holds):
                continue
            delay = sum(duration for when, duration in holds if when < start)
            if any(c['start'] < end+delay and c['end'] > start+delay for c in plan['cues']):
                continue
            a, b = sample(start)+768, sample(end)-768
            x, y = original[a:b], mixed[a+sample(delay):b+sample(delay)]
            if np.std(x) > .001:
                correlations.append(float(np.corrcoef(x, y)[0, 1]))
    assert correlations and min(correlations) > .94, correlations
    # Each isolated take must occur in the final soundtrack, with no
    # additional spoken lines between the recorded take intervals.
    mask = np.zeros(len(voice), dtype=bool)
    voice_corr = []
    for c in plan['cues']:
        start, end = sample(c['start']), sample(c['end'])
        mask[max(start-1024, 0):end+1024] = True
        x, y = voice[start:end], mixed[start:end]
        assert np.max(np.abs(x)) > .04
        voice_corr.append(float(np.corrcoef(x, y)[0, 1]))
    assert np.abs(voice[~mask]).max(initial=0) < .003
    assert min(voice_corr) > .5, voice_corr
    result = dict(spoken=len(voice_corr), holds=len(holds), detectedSpeech=len(speech),
                  detectedOverlaps=0, sourceCorrMin=round(min(correlations), 5),
                  voiceCorrMin=round(min(voice_corr), 5))
    (folder/'audio.json').write_text(json.dumps(result))
    print(folder.name, result)


for arg in sys.argv[1:]:
    verify(Path(arg))
