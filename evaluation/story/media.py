"""Check measured voice placement, duration and original dialogue in real AAC exports."""
import json
from pathlib import Path
import subprocess
import numpy as np


def read(path):
    return json.loads(path.read_text())


def audio(path):
    args = ['ffmpeg', '-v', 'error', '-i', str(path), '-vn', '-ar', '48000',
            '-ac', '1', '-f', 'f32le', '-']
    return np.frombuffer(subprocess.check_output(args), '<f4').astype('float64')


def frame(t):
    return round(t * 48000)


def verify(original, speech, plan, movie):
    frames = plan['frames']
    pauses = [(c.get('holdAt', c['at']), c['pause']) for c in plan['cues'] if c['pause']]
    assert frames + sum(n for _, n in pauses) == round(24 * plan['duration'])
    assert plan['mode'] != 'standard' or not pauses
    shifted = []
    for start, end in speech:
        end = min(end, frames / 24)
        assert all(not start <= t / 24 < end for t, _ in pauses)
        shift = sum(n for t, n in pauses if t / 24 <= start) / 24
        shifted.append((start + shift, end + shift))
    cursor = 0
    for cue in plan['cues']:
        assert cue['start'] >= cursor and cue['at'] / 24 >= cue['seen']
        assert cue['end'] <= plan['duration']
        assert all(a >= cue['end'] or b <= cue['start'] for a, b in shifted)
        if plan['mode'] == 'adaptive' and cue['pause']:
            assert cue['priority'] == 'main'
        cursor = cue['end']
    track = audio(movie)
    assert abs(len(track) - frame(plan['duration'])) < 1024
    # Correlate the actual decoded audio after shifting each speech interval.
    # Keep 16 ms off either edge to avoid codec transients at file boundaries.
    correlations = []
    for (a, b), (s, t) in zip(speech, shifted):
        a, b = frame(a) + 768, min(frame(b), frames * 2000) - 768
        x, y = original[a:b], track[frame(s)+768:frame(t)-768]
        if len(x) > 960 and np.std(x) > 0.0001:
            assert len(x) == len(y)
            correlations.append(float(np.corrcoef(x, y)[0, 1]))
    assert correlations and min(correlations) > .94, (movie.name, min(correlations))
    return dict(lines=len(plan['cues']), held=len(pauses), added=round(plan['extra']/24, 3),
                overlaps=0, windows=len(correlations), minCorrelation=round(min(correlations), 5))


results = {}
for film in ['fire', 'phone']:
    folder = Path('.local/story') / film
    private = Path('.local') / read(folder/'upload.json')['id']
    meta = read(private/'source.json')
    original = audio(Path('data/sample/original.mp4') if film == 'fire' else private/'film.mp4')
    for planpath in sorted(folder.glob('*-heart.json')) + sorted(folder.glob('*-michael.json')):
        plan = read(planpath)
        movie = (Path('data/sample/modes') if film == 'fire' else folder)/(planpath.stem+'.mp4')
        result = verify(original, meta['speech'], plan, movie)
        results[film+'-'+planpath.stem] = result
        print(film, planpath.stem, result)
assert len(results) == 9
Path('.local/story/media.json').write_text(json.dumps(results, indent=2))
