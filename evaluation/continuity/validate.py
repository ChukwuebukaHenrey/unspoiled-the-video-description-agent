"""Check Sentry's copy of the traces and export only public clip results."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
import sys

folder = Path('.local/continuity')
all_stages = 'input observed detail contacts drafts recheck review final mix'.split()
dest = Path('evaluation/continuity')
quick = '--partial' in sys.argv
first = '--first' in sys.argv
linked = '--linked' in sys.argv
actions = '--actions' in sys.argv
movement = '--movement' in sys.argv
wide = movement and '--wide' in sys.argv
delivery = '--delivery' in sys.argv
if delivery:
    folder = folder/'delivery'
    dest = Path('evaluation/delivery')
elif movement:
    folder = folder/'movement'
    dest = Path('evaluation/movement')
elif actions:
    folder = folder/'actions'
    dest = Path('evaluation/actions')
elif not first:
    folder = folder/('linked' if linked else 'followup')


def read(path):
    return json.loads(path.read_text())


def remote_spans(nodes):
    for node in nodes:
        yield node
        yield from remote_spans(node.get('children', []))


def check_delivery_spans(spans, hosted):
    # A cache read is an observation reused by a tool, never a model call.
    by_id = {s['span_id']: s for s in hosted}
    for s in spans:
        other = by_id[s['span_id']]
        assert s.get('parent_span_id') == other.get('parent_span_id')
        assert s['name'] == other['description']
        attrs = s['attributes']
        data = other['data']
        hit = attrs.get('cache.hit', {}).get('value') is True
        assert hit == (data.get('cache.hit') is True) == (other['op'] == 'cache.get')
        if s['name'].startswith('chat '):
            assert other['op'] == 'gen_ai.chat'
            assert attrs['gen_ai.request.model']['value'] == data['gen_ai.request.model']
            for key in ['gen_ai.usage.input_tokens', 'gen_ai.usage.output_tokens']:
                assert int(attrs[key]['value']) == int(data[key])
        if s['name'].startswith('execute_tool '):
            assert other['op'] == 'gen_ai.execute_tool'
            assert attrs['gen_ai.tool.name']['value'] == data['gen_ai.tool.name']


def audit(spans, tid, name, run, project, *, strict=delivery):
    segment, = [s for s in spans if s.get('is_segment')]
    ids = {s['span_id'] for s in spans}
    assert len(ids) == len(spans)
    assert all(s is segment or s.get('parent_span_id') in ids for s in spans)
    attrib = segment['attributes']
    if name != 'input':
        assert attrib['story.run']['value'] == run
    calls = [s['attributes'] for s in spans if s['name'].startswith('chat ')]
    tokens = {}
    for kind in ['input', 'output']:
        counts = [int(c['gen_ai.usage.'+kind+'_tokens']['value']) for c in calls]
        assert all(n > 0 for n in counts)
        tokens[kind] = sum(counts)
    remote = read(project/('hosted-'+name+'.json'))
    hosted = list(remote_spans(remote['spans']))
    assert remote['traceId'] == tid and remote['spanCount'] == len(hosted) == len(spans), (tid, len(hosted), len(spans))
    assert ids == {s['span_id'] for s in hosted}
    if strict:
        check_delivery_spans(spans, hosted)
    for kind, total in tokens.items():
        assert sum(int(s['data'].get('gen_ai.usage.'+kind+'_tokens', 0)) for s in hosted) == total
    payload = json.dumps([spans, hosted]).lower()
    for marker in ['input_messages', 'output_messages', 'data:image', '.mp4', 'sintel', 'elephants dream',
                   'young person', 'the hammer', 'telephone receiver', 'a woman reaches', 'a ladle',
                   'a bowl', 'big buck bunny', 'the rabbit', 'the butterfly', 'the man lifts',
                   'the man brings', 'the man sits', 'caminandes', 'llamigos', 'the llama', 'the penguin',
                   '.wav', 'image_url', read(project/'input.json')['id']]:
        assert marker not in payload, (tid, 'unexpected media, text or project key')
    return dict(trace=tid, remoteMatched=True, spans=len(spans),
                seconds=round(segment['end_timestamp']-segment['start_timestamp'],2),
                models=dict(Counter(c['gen_ai.request.model']['value'] for c in calls)),
                tokens=tokens, cacheHits=sum(s['attributes'].get('cache.hit',{}).get('value') is True for s in spans),
                tools=sum(s['name'].startswith('execute_tool ') for s in spans))


def check_delivery(letter, trials, refs):
    meta = trials['input']
    assert trials['contacts']['survey'] == trials['drafts']['survey'] == refs['observed']['trace']
    assert trials['observed']['frames'] == trials['mix']['frames']
    if 'detail' in trials:
        assert trials['detail']['frames'] == trials['observed']['frames']
    assert len({r['trace'] for r in refs.values()}) == len(refs)
    assert all(refs[stage]['models'] or refs[stage]['cacheHits'] for stage in ['drafts', 'review'])
    memory = trials['final']['memory']
    assert all(isinstance(memory[key], list) for key in ['timeline', 'recent', 'flags'])
    if letter == 'd':
        assert meta['digest'] == '10b05a9d4c8e117e5dcb10295e1c054ac9dfda86bd952a1c134866cb9b030ce2'
        assert refs['observed']['models'] and not refs['observed']['cacheHits']
        for prior in 'abc':
            earlier = read(folder/prior/'input.json')
            assert all(earlier[key] != meta[key] for key in ['run', 'id', 'digest'])
        return []

    # The private project directory is cloned to isolate the new decisions.
    # It must have the same input and observations as the recorded baseline.
    baseline = folder.parent/'movement'/letter
    original = read(baseline/'input.json')
    assert {**original, 'id':meta['id']} == meta
    for file in ['film.mp4', 'source.json']:
        assert (Path('.local')/meta['id']/file).read_bytes() == (Path('.local')/original['id']/file).read_bytes()
    reused = ['input', 'observed', 'detail', 'contacts', 'recheck']
    for stage in reused[1:]:
        assert trials[stage] == read(baseline/(stage+'.json'))
    for stage in ['drafts', 'review', 'final', 'mix']:
        assert refs[stage]['trace'] != read(baseline/(stage+'.json'))['trace']
    return reused


if __name__ == "__main__":
    local = {}
    for line in Path('.local/traces.jsonl').open():
        for _, envelope in json.loads(line)[1]:
            for span in envelope['items']:
                local.setdefault(span['trace_id'], []).append(span)
    result = {}
    diagnostics = {}
    clips = [('a', 'bowl'), ('b', 'telephone')]
    if movement or delivery:
        clips.append(('c', 'meadow'))
    if delivery:
        clips.append(('d', 'llamigos'))
    if wide:
        clips = [('a', 'bowl'), ('b', 'telephone')]
        folder = folder.parent/'movement-wide'
    for k, label in clips:
        project = folder/k
        if quick and not (project/'input.json').exists():
            continue
        meta = read(project/'input.json')
        refs = {}
        stages = all_stages
        if delivery and k == 'd' and not (project/'detail.json').exists():
            stages = [s for s in all_stages if s != 'detail']
        for name in stages:
            if quick and not (project/('hosted-'+name+'.json')).exists():
                continue
            tid = read(project/(name+'.json'))['trace']
            refs[name] = audit(local[tid], tid, name, meta['run'], project)
        print(label, len(refs), 'verified traces',
              sum(x['spans'] for x in refs.values()), 'spans',
              sum(sum(x['models'].values()) for x in refs.values()), 'model calls',
              sum(x['cacheHits'] for x in refs.values()), 'cache hits')
        if quick:
            continue
        if movement and (project/'diagnose.json').exists():
            diag = read(project/'diagnose.json')
            tid = diag['trace']
            diagnostics[label] = dict(rejected=diag['rejected'],
                                      trace=audit(local[tid],tid,'diagnose',meta['run'],project))
        trials = {name: read(project/(name+'.json')) for name in stages}
        if delivery:
            reused = check_delivery(k, trials, refs)
        elif movement:
            assert len(refs) == 9
            assert refs['observed']['models'] and refs['drafts']['models'] and refs['review']['models']
            assert not refs['observed']['cacheHits']
            if k in ['a', 'b']:
                baseline = folder.parent/'actions'/k
                assert meta['digest'] == read(baseline/'input.json')['digest']
                assert meta['id'] != read(baseline/'input.json')['id']
                assert all(trials[step]['trace'] != read(baseline/(step+'.json'))['trace'] for step in stages)
            else:
                assert meta['digest'] == 'e29a767fd1235bb69cc50914e4c89d4b4aaf030fee6bb037da03741993430655'
        elif actions:
            baseline = folder.parent/k
            assert trials['input']['digest'] == read(baseline/'input.json')['digest']
            assert trials['input']['id'] != read(baseline/'input.json')['id']
            assert all(trials[step]['trace'] != read(baseline/(step+'.json'))['trace'] for step in stages)
            assert refs['observed']['models'] and refs['drafts']['models']
            if not refs['review']['models']:
                # A later writing-only pass can reuse the entire visual review
                # if the control had no qualifying rewrites. Require its first
                # live, verified two-model review of the same frames and plan.
                original = read(dest/'initial.json')[label]
                assert original['hashes']['source'] == trials['input']['digest']
                assert all(original['traces'][s]['trace'] == refs[s]['trace'] for s in stages[:6])
                previous = original['traces']['review']
                assert previous['remoteMatched'] and len(previous['models']) == 2
                assert refs['review']['cacheHits'] >= previous['cacheHits'] + sum(previous['models'].values())
                assert original['rendered']['cues'] == trials['mix']['cues']
                for ext in ['.m4a','-voice.m4a','.vtt']:
                    assert original['hashes']['hashes'][ext] == read(project/'provenance.json')['hashes'][ext]
        elif not first:
            for stage in stages[:6]:
                assert trials[stage] == read(folder.parent/k/(stage+'.json'))
        assert all(len(trials[s]['events']) == len(trials['observed']['shots']) for s in ['drafts', 'review', 'final'])
        assert trials['recheck']['ledger'] == refs['contacts']['trace']
        assert trials['review']['director'] == refs['drafts']['trace']
        assert trials['final']['review'] == refs['review']['trace']
        mix = trials['mix']
        assert mix['origin'] == 'agent_audition' and mix['mode'] == 'adaptive' and mix['voice'] == 'heart'
        assert all('approved' not in e for e in trials['final']['events'])
        proposals = {}
        for e in trials['final']['events']:
            if e['decision'] != 'PROPOSE':
                assert 'lead' not in e
                continue
            if 'lead' in e:
                lead = e['lead']
                assert lead['seen'] < e['seen'] and lead['end'] == e['seen']
                assert e['contact']['previousIndex'] == e['index'] - 1
                assert e['contact']['state'] == 'TRANSFER' and e['contact']['history']
                assert 'approved' not in lead and lead['decision'] == 'PROPOSE'
                proposals[e['index'], 'lead'] = lead
            proposals[e['index'], 'main'] = e
        def beat_key(c):
            return c['index'], c.get('phase', 'main')
        assert sorted(proposals) == sorted(map(beat_key, mix['cues'] + mix['skipped']))
        for c in mix['cues']:
            event = proposals[beat_key(c)]
            assert all(c[k] == event[k] for k in ['line', 'seen', 'priority'])
            assert event['begin'] <= event['seen'] <= c['at']/24 + 1e-6
            if event.get('bounded'):
                assert c['at'] < round(event['end'] * 24)
            if delivery and event.get('fact'):
                path = event['trajectory']
                assert event['fact']['verified'] and path['verified']
                assert len(path['views']) == 2
                a,b = path['views']
                if path.get('height'):
                    assert a['invalidLabel'] and b['action'] == event['fact']['action'] == 'FALL'
                    assert a['action'] in ['STILL','UNCLEAR'] and path['support'] == 'FREE'
                    assert path['height'] == path['direction'] == 'DOWN' and path['travel'] >= 45
                else:
                    assert a['action'] == b['action']
                assert path['frames'][-1]/24 <= c['seen']
            if delivery and event.get('speaker',{}).get('verified'):
                speaker = event['speaker']
                assert speaker['label'] in c['line']
                assert all(max(frames)/24 <= c['seen'] for frames in speaker['frames'].values())
                if 'appearance' in speaker:
                    assert max(speaker['appearance']['frames'])/24 <= c['seen']
            if delivery and event.get('posture'):
                pose = event['posture']
                assert pose['frame']/24 <= c['seen'] and len(pose['views']) == 2
                assert 'read_opening_posture' in event['steps']
            if event.get('reason') in ['observed_posture', 'observed_approach', 'observed_lift']:
                movement_read = trials['final']['events'][c['index']]['motion']
                assert movement_read['verified']
                assert movement_read['frames'][-1] / 24 <= c['seen']
        audio = read(project/'audio.json')
        assert audio['spoken'] == len(mix['cues']) and audio['detectedOverlaps'] == 0
        proven = read(project/'provenance.json')
        assert proven['source'] == meta['digest']
        assert proven['events'] == sha256((project/'final.json').read_bytes()).hexdigest()
        for suffix, digest in proven['hashes'].items():
            assert sha256((project/('agent'+suffix)).read_bytes()).hexdigest() == digest
        frames = trials['observed']['frames']
        decisions = []
        fields = ['line','seen','reason','contact','decision','steps','motion','lead','bounded']
        if delivery:
            fields += ['fact','trajectory','speaker','investigation','posture']
        for s in trials['observed']['shots']:
            i = s['index']
            item = dict(shot=i, start=s['start']/24, end=s['end']/24,
                        initialObservation=s.get('observation', {}).get('action', s.get('issue')))
            for step in ['drafts', 'review', 'final']:
                e = trials[step]['events'][i]
                item[step] = {key:e[key] for key in fields if key in e}
            decisions.append(item)
        print(label, 'spoken', [c['index'] for c in mix['cues']], 'skipped', mix['skipped'])
        result[label] = dict(sourceSeconds=frames/24, decisions=decisions, objects=trials['recheck']['records'],
                             correctionsByHuman=0, rendered=mix, audioCheck=audio, hashes=proven, traces=refs)
        if delivery:
            result[label].update(memory=trials['final']['memory'], reusedStages=reused)
            payload = json.dumps(result[label])
            for marker in [meta['id'], meta['run'], 'data:image', 'image_url', '"prompt"', '"messages"']:
                assert marker not in payload, (label, 'private data in export')
    if not quick:
        if delivery:
            trace_ids = [r['trace'] for clip in result.values() for r in clip['traces'].values()]
            assert len(set(trace_ids)) == len(trace_ids)
        if diagnostics:
            (dest/'writer-checks.json').write_text(json.dumps(diagnostics,indent=2)+'\n')
        (dest/('wide.json' if wide else 'first.json' if first else 'linked.json' if linked else 'results.json')).write_text(json.dumps(result, indent=2, ensure_ascii=False)+'\n')
