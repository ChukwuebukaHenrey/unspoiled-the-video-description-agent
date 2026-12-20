"""Audit the hosted review, continuity and mix traces for isolated replays.

Run from the repository root with python -B evaluation/delivery/rechecks.py.
Use --partial while a replay is in progress or --fresh to bypass the private
cache. Each additional --trial takes a walkthrough/name or continuity/name.
Only the fixed licensed source clips may be exported in this report.
"""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'continuity'))
from validate import audit, read, remote_spans

BASE = Path('.local')
TRIALS = ['walkthrough/retry', 'walkthrough/direction', 'continuity/follow-d',
          'continuity/follow-close', 'continuity/follow-grip', 'continuity/follow-proof']
STAGES = ['review', 'final', 'mix']
REPORT = Path(__file__).with_name('rechecks.json')


def fetch(project, stage, tid, count, fresh):
    path = project/('hosted-'+stage+'.json')
    if not fresh and path.is_file():
        cached = read(path)
        if cached['traceId'] == tid and cached['spanCount'] == count:
            return
    # Large reviews may take a minute to show up with every child span.
    for delay in [0, 5, 10, 20, 30]:
        time.sleep(delay)
        result = subprocess.run(
            ['sentry', 'trace', 'view', 'chukwuebuka-henry/unspoiled/'+tid,
             '--full', '--fresh', '--spans', 'all', '--json'],
            text=True, capture_output=True, timeout=75)
        if result.returncode:
            continue
        remote = json.loads(result.stdout)
        if remote['traceId'] == tid and remote['spanCount'] == count:
            path.write_text(result.stdout)
            return
    raise ValueError('Full hosted '+stage+' trace unavailable')


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def source(project, meta):
    # Verify the exact original and cloned input before copying any text.
    if project.parent.name == 'walkthrough':
        original = (project.parent/'project.private').read_text().strip()
        checksum = digest(project.parent/'Elephants-Dream.mp4')
        assert checksum == '69bc169276c6d64e39ae8ec47088d35dee16405e220bae3915cb63a9facf0c79'
        assert re.fullmatch('[a-f0-9]{32}', original)
        director = read(BASE/original/'proposals.json')['trace']
        reference = read(BASE/original/'suggestions.json')['review']
    else:
        baseline = BASE/'continuity/delivery/d'
        first = read(baseline/'input.json')
        original, checksum = first['id'], first['digest']
        assert checksum == meta['digest'] == '10b05a9d4c8e117e5dcb10295e1c054ac9dfda86bd952a1c134866cb9b030ce2'
        assert re.fullmatch('[a-f0-9]{32}', original)
        director = read(baseline/'drafts.json')['trace']
        reference = read(baseline/'review.json')['trace']
    assert original != meta['id']
    for filename in ['film.mp4', 'source.json', 'survey.json']:
        assert digest(BASE/original/filename) == digest(BASE/meta['id']/filename)
    return checksum, director, reference, original


def attrs(span):
    return {k: v['value'] for k, v in span['attributes'].items()}


def inspect_stage(folder, stage, spans, tid, meta, fresh, private):
    assert spans, 'No local spans for '+stage
    fetch(folder, stage, tid, len(spans), fresh)
    counts = audit(spans, tid, stage, meta['run'], folder, strict=True)
    hosted = read(folder/('hosted-'+stage+'.json'))
    remote = {s['span_id']: s for s in remote_spans(hosted['spans'])}
    payload = json.dumps([spans, hosted]).lower()
    for key in private + ['.m4a', 'authorization', 'bearer ', 'sntryh_', 'sentry_dsn',
                          'kaggle_api_token', '"prompt"', '"messages"']:
        assert key.lower() not in payload, 'Private data detected in spans'
    decisions = []
    for s in spans:
        other = remote[s['span_id']]
        for field in ['start_timestamp', 'end_timestamp']:
            assert abs(float(s[field])-float(other[field])) < .001
        data = other['data']
        a = attrs(s)
        if s.get('is_segment'):
            assert data['story.run'] == meta['run']
            assert data['gen_ai.agent.name'] == {'review': 'Action review', 'final': 'Action continuity',
                                                  'mix': 'Narration timing'}[stage]
        # The trace view omits some numeric story attributes. Check the
        # decision strings on Sentry. Link frame values via local span IDs.
        fields = {}
        for key in ['choice', 'decision', 'contact', 'reason', 'rule', 'role', 'state']:
            name = 'story.'+key
            if name in a and 'gen_ai.tool.name' in a:
                assert a[name] == data[name] and re.fullmatch('[A-Za-z_]+', a[name])
                fields[key] = a[name]
        if fields:
            decisions.append(dict(tool=a['gen_ai.tool.name'], shot=a.get('story.shot'), **fields))
    if decisions:
        counts['decisions'] = decisions
    return counts


def verify(folder, local, fresh):
    meta = read(folder/'input.json')
    assert re.fullmatch('[a-f0-9]{32}', meta['id'])
    checksum, director, baseline, original = source(folder, meta)
    docs = {s: read(folder/(s+'.json')) for s in STAGES}
    review, final, mix = [docs[s] for s in STAGES]
    assert review['director'] == director and review['trace'] != baseline
    assert final['review'] == review['trace']
    assert final == read(BASE/meta['id']/'suggestions.json')
    traces = {}
    private = [original, meta['id']]
    for stage in STAGES:
        tid = docs[stage]['trace']
        assert re.fullmatch('[0-9a-f]{32}', tid) and tid not in private
        traces[stage] = inspect_stage(folder, stage, local[tid], tid, meta, fresh, private)
        if stage != 'mix':
            root, = [attrs(s) for s in local[tid] if s.get('is_segment')]
            assert root['story.proposed'] == sum(bool(e.get('line')) for e in docs[stage]['events'])
    assert len(review['events']) == len(final['events'])
    decisions = []
    proposals = {}
    for i, event in enumerate(final['events']):
        assert event['index'] == i == review['events'][i]['index'] and 'approved' not in event
        decisions.append({k: event[k] for k in ['index', 'reason', 'decision', 'seen', 'recovery'] if k in event})
        if event['decision'] == 'PROPOSE':
            proposals[i, 'main'] = event
            if 'lead' in event:
                proposals[i, 'lead'] = event['lead']
        else:
            assert 'line' not in event and 'lead' not in event
    assert mix['origin'] == 'agent_audition' and mix['mode'] == 'adaptive'
    cues, skipped = mix['cues'], mix['skipped']
    def key(c):
        return c['index'], c.get('phase', 'main')
    assert sorted(proposals) == sorted(map(key, cues+skipped))
    mix_spans = local[mix['trace']]
    root, = [attrs(s) for s in mix_spans if s.get('is_segment')]
    assert root['story.lines'] == len(cues) and root['story.skipped'] == len(skipped)
    assert root['story.added_frames'] == mix['extra'] == sum(c['pause'] for c in cues)
    assert mix['duration'] == (mix['frames']+mix['extra'])/24
    for c in cues:
        e = proposals[key(c)]
        assert all(c[k] == e[k] for k in ['line', 'seen', 'priority']) and 'approved' not in e
        assert e['begin'] <= c['seen'] <= c['at']/24 + 1e-6 and c['end'] <= mix['duration']
        cue_span, = [attrs(s) for s in mix_spans if attrs(s).get('story.at_frame') == c['at']
                     and attrs(s).get('story.index') == c['index']]
        assert cue_span['story.pause_frames'] == c['pause']
        assert cue_span['story.phase'] == key(c)[1]
    result = dict(source=checksum, baselineReview=baseline, reusedDirector=director,
                  traces=traces, decisions=decisions, mix=mix, correctionsByHuman=0)
    if cues:
        report = read(folder/('summary.json' if folder.parent.name == 'walkthrough' else 'provenance.json'))
        assert report['source'] == checksum
        if 'events' in report:
            assert report['events'] == digest(folder/'final.json')
        hashes = report['hashes']
        assert set(hashes) == {'.mp4', '.m4a', '-voice.m4a', '.vtt'}
        for suffix, checksum in hashes.items():
            assert digest(folder/('agent'+suffix)) == checksum
        result['hashes'] = hashes
        if (folder/'audio.json').exists():
            audio = read(folder/'audio.json')
            assert audio['spoken'] == len(cues) and not audio['detectedOverlaps']
            result['audio'] = audio
    exported = json.dumps(result).lower()
    for marker in private + [meta['run'], 'image_url', 'data:image', '"prompt"', '"messages"', 'sntryh_', 'bearer ']:
        assert marker.lower() not in exported, 'Private data in export'
    return result


def main():
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument('--trial', action='append', default=[])
    options.add_argument('--fresh', action='store_true')
    options.add_argument('--partial', action='store_true')
    args = options.parse_args()
    if not __debug__:
        raise SystemExit('Verification requires Python without -O.')
    local = defaultdict(list)
    for line in (BASE/'traces.jsonl').open():
        for _, envelope in json.loads(line)[1]:
            for span in envelope['items']:
                local[span['trace_id']].append(span)
    results = {}
    for label in dict.fromkeys(TRIALS+args.trial):
        assert re.fullmatch(r'(walkthrough|continuity)/[a-z][a-z0-9-]{0,30}', label)
        folder = BASE/label
        complete = 'summary.json' if label.startswith('walkthrough/') else 'audio.json'
        if args.partial and not (folder/complete).exists():
            print(label, 'pending')
            continue
        print(label, flush=True)
        trial = verify(folder, local, args.fresh)
        results[label] = trial
        stages = list(trial['traces'].values())
        print(sum(s['spans'] for s in stages), 'spans,', len(trial['mix']['cues']), 'cues', flush=True)
    ids = [t['trace'] for trial in results.values() for t in trial['traces'].values()]
    assert ids and len(ids) == len(set(ids))
    if REPORT.exists():
        assert set(read(REPORT)) <= set(results), 'Would remove previously verified trials'
    REPORT.write_text(json.dumps(results, indent=2)+'\n')


if __name__ == '__main__':
    main()
