"""Run python -B evaluation/accelerator/audit.py after GPU import and rendering.

Run from the repository root. --partial audits available clips without publishing
a report. --fresh refreshes the private Sentry cache. --offline requires the cache
and never invokes Sentry. Only a complete three-clip audit writes hosted.json.
Use --repeat, --structured, --independent or --targeted for the corresponding gpu-* folder.
These attempts each get a separate report and must use fresh traces.
"""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'continuity'))
from validate import audit, read, remote_spans

BASE = Path('.local')
REPORT = Path('evaluation/next/hosted.json')
TRIALS = ('hosted', 'repeat', 'structured', 'independent', 'targeted')
CHECK_VERDICTS = ('independent', 'targeted')
EVIDENCE_FIELDS = {'inspect_departure': 'story.actions_match', 'inspect_exchange': 'story.verified'}
REVIEW_DECISIONS = {'keep': 'PROPOSE', 'edit': 'PROPOSE', 'quiet': 'QUIET', 'defer': 'HOLD',
                    'protected': 'HOLD', 'malformed': 'HOLD', 'unsupported': 'HOLD'}
BATCHES = {'short': ('telephone',), 'batch': ('llamigos', 'holdout')}
SOURCES = {
    'telephone': ('walkthrough/Elephants-Dream.mp4', '69bc169276c6d64e39ae8ec47088d35dee16405e220bae3915cb63a9facf0c79'),
    'llamigos': ('delivery/reserve.mp4', '10b05a9d4c8e117e5dcb10295e1c054ac9dfda86bd952a1c134866cb9b030ce2'),
    'holdout': ('next/holdout.mp4', 'c655e5b37a27f996019e22235ee4f40c8bb4354d49cabb291ff6d859fd166602'),
}
MODELS = {'Qwen3-VL-4B-Instruct-Q4_K_M': '4B', 'Qwen3.5-9B-Q4_K_M': '9B'}
STAGES = {
    'observed': ('survey', 'Scene observer'), 'contacts': ('ledger', 'Object tracking'),
    'drafts': ('planned', 'Audio description director'), 'recheck': ('contacts', 'Object recheck'),
    'review': ('checked', 'Action review'), 'final': ('suggestions', 'Action continuity'),
}
IDENTITY = ('name', 'span_id', 'trace_id', 'parent_span_id', 'is_segment', 'status',
            'start_timestamp', 'end_timestamp')
ATTRIBUTES = ('gen_ai.agent.name', 'gen_ai.request.model', 'gen_ai.operation.name',
              'gen_ai.usage.input_tokens', 'gen_ai.usage.output_tokens', 'gen_ai.tool.name',
              'cache.hit', 'story.run', 'story.role', 'story.stage', 'story.compute')


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def attrs(span):
    return {k: v['value'] for k, v in span['attributes'].items()}


def seconds(value):
    assert type(value) in (int, float) and math.isfinite(value) and 0 < value <= 3601
    return round(value, 3)


def fetch(path, tid, count, options):
    if not options.fresh and path.is_file():
        cached = read(path)
        if cached['traceId'] == tid and cached['spanCount'] == count:
            return cached
    if options.offline:
        raise ValueError('No matching private cache')
    for delay in (0, 4, 10, 20, 30):
        time.sleep(delay)
        try:
            result = subprocess.run(
                ['sentry', 'trace', 'view', 'chukwuebuka-henry/unspoiled/'+tid,
                 '--full', '--fresh', '--spans', 'all', '--json'],
                text=True, capture_output=True, timeout=75)
            if result.returncode:
                continue
            payload = json.loads(result.stdout)
            if payload['traceId'] == tid and payload['spanCount'] == count:
                return payload
        except (subprocess.TimeoutExpired, json.JSONDecodeError):
            continue
    raise ValueError('Complete hosted trace unavailable')


def check_worker(original, forwarded, independent=False):
    # Check the sanitized SDK record against the original worker clock,
    # parent links and token counters, before checking Sentry's copy.
    records = {s['span_id']: s for s in original}
    assert len(records) == len(original) == len(forwarded)
    for local in forwarded:
        raw = records[local['span_id']]
        assert all(raw.get(k) == local.get(k) for k in IDENTITY)
        before, after = attrs(raw), attrs(local)
        assert after['story.compute'] == 'kaggle'
        assert before['sentry.op'] == after['sentry.op']
        assert all(before.get(k) == after.get(k) for k in ATTRIBUTES if k != 'story.compute')
        if independent:
            selected = EVIDENCE_FIELDS.get(before.get('gen_ai.tool.name'))
            if selected:
                assert type(before[selected]) is bool and before[selected] is after[selected]
            assert ('story.review_result' in before) == ('story.review_result' in after)
            if 'story.review_result' in before:
                result = before['story.review_result']
                assert result == after['story.review_result'] and result in REVIEW_DECISIONS
                assert before['story.decision'] == after['story.decision'] == REVIEW_DECISIONS[result]


def inspect_stage(folder, stage, tid, spans, run, options):
    assert spans and all(s['trace_id'] == tid for s in spans)
    (root,) = [s for s in spans if s['is_segment']]
    if stage == 'input':
        assert root['name'] == 'Prepare narration windows'
    else:
        agent = 'Narration timing' if stage == 'mix' else STAGES[stage][1]
        assert attrs(root)['gen_ai.agent.name'] == agent and attrs(root)['story.run'] == run
    path = folder/('hosted-'+stage+'.json')
    remote = fetch(path, tid, len(spans), options)
    # Only cache fields needed to repeat a strict audit. Project/account
    # metadata and unrelated SDK fields stay out of the evidence files.
    hosted = list(remote_spans(remote['spans']))
    by_id = {s['span_id']: s for s in hosted}
    assert len(by_id) == len(hosted) == len(spans)
    projected, outcomes, evidence = [], Counter(), []
    for span in spans:
        other = by_id[span['span_id']]
        a, data = attrs(span), other['data']
        assert other['project_slug'] == 'unspoiled' and other['op'] == a['sentry.op']
        assert other['description'] == span['name'] and other.get('parent_span_id') == span.get('parent_span_id')
        assert data['span.status'] == span['status']
        for field in ('start_timestamp', 'end_timestamp'):
            assert abs(float(other[field])-span[field]) < .001
        for key in ATTRIBUTES:
            if key in a:
                assert str(data[key]) == str(a[key])
        compact = {k: other.get(k) for k in ['span_id', 'parent_span_id', 'description', 'op',
                                             'start_timestamp', 'end_timestamp', 'project_slug']}
        compact['data'] = {k: data[k] for k in ATTRIBUTES if k in a}
        compact['data']['span.status'] = data['span.status']
        # Earlier caches deliberately omit decision labels. Only the new
        # independent trial checks and retains these two bounded enums.
        if options.trial in CHECK_VERDICTS:
            tool = a.get('gen_ai.tool.name')
            if tool in EVIDENCE_FIELDS:
                field = EVIDENCE_FIELDS[tool]
                assert stage == 'review' and type(a[field]) is bool
                # The CLI can omit custom booleans. The worker and forwarded
                # SDK values were checked separately in check_worker. Never
                # promote that local value to a verified remote measurement.
                evidence.append(dict(tool=tool, field=field, workerValue=a[field], hostedFieldPresent=field in data))
                if field in data:
                    assert str(data[field]).lower() == str(a[field]).lower()
                    compact['data'][field] = a[field]
            assert ('story.review_result' in a) == ('story.review_result' in data)
            if 'story.review_result' in a:
                assert stage == 'review' and a['gen_ai.tool.name'] in ('compare_draft_to_film', 'recover_action', 'read_independent')
                result = a['story.review_result']
                assert result in REVIEW_DECISIONS and result == data['story.review_result']
                assert a['story.decision'] == data['story.decision'] == REVIEW_DECISIONS[result]
                compact['data']['story.review_result'] = result
                compact['data']['story.decision'] = data['story.decision']
                outcomes[a['gen_ai.tool.name']+'.'+result] += 1
        projected.append(compact)
    if not options.offline:
        with tempfile.NamedTemporaryFile('w', dir=folder, delete=False) as tmp:
            json.dump(dict(traceId=tid, spanCount=len(projected), spans=projected), tmp, allow_nan=False)
        Path(tmp.name).replace(path)
    counts = audit(spans, tid, stage, run, folder, strict=True)
    assert counts['models'].keys() <= MODELS.keys()
    counts['seconds'] = round(root['end_timestamp']-root['start_timestamp'], 4)
    if options.trial in CHECK_VERDICTS and stage == 'review':
        counts['reviewResults'] = dict(sorted(outcomes.items()))
        if evidence:
            counts['evidenceChecks'] = evidence
    return counts


def repeat_input(folder, label, meta):
    batch, i = next((batch, labels.index(label)) for batch, labels in BATCHES.items() if label in labels)
    first = BASE/('gpu-'+batch)/str(i)
    initial = read(first/'input.json')
    assert all(meta[k] != initial[k] for k in ('id', 'run', 'trace'))
    assert meta['digest'] == initial['digest'] and meta['normalized'] == initial['normalized']
    assert digest(first/'film.mp4') == meta['normalized']
    assert digest(first/'source.json') == digest(folder/'source.json')
    # The importer ran again even where H.264 produced different bytes.
    # Retain the independent encode privately and compare identical pixels.
    reused = meta.get('reuseNormalizedForComparison', False)
    assert isinstance(reused, bool)
    if reused:
        assert digest(folder/'new-encode.mp4') == meta['repeatedImportNormalized'] != meta['normalized']
    else:
        assert 'repeatedImportNormalized' not in meta and not (folder/'new-encode.mp4').exists()
    return dict(sameNormalizedInput=True, samePolicy=True, reusedNormalizedForComparison=reused)


def verify(folder, label, job, local, options, seen):
    source, checksum = SOURCES[label]
    meta, mix = read(folder/'input.json'), read(folder/'mix.json')
    assert digest(BASE/source) == meta['digest'] == checksum
    assert meta['run'] == job['run'] and meta['forwarded'] is True
    assert digest(folder/'film.mp4') == meta['normalized'] == job['digest']
    assert digest(folder/'source.json') == job['policy']
    assert mix['origin'] == 'agent_audition' and mix['mode'] == 'adaptive'
    provenance = repeat_input(folder, label, meta) if options.trial else {}
    traces = {stage: job[key]['trace'] for stage, (key, _) in STAGES.items()}
    assert list(traces.values()) == job['traces']
    assert job['ledger']['survey'] == job['planned']['survey'] == traces['observed']
    assert job['contacts']['ledger'] == traces['contacts']
    assert job['checked']['director'] == traces['drafts'] and job['suggestions']['review'] == traces['review']
    assert all(s['trace_id'] in job['traces'] for s in job['spans'])
    start = min(s['start_timestamp'] for s in job['spans'])
    end = max(s['end_timestamp'] for s in job['spans'])
    assert abs((end-start)-job['seconds']) < .25
    refs, calls = {}, Counter()
    for stage, tid in {'input': meta['trace'], **traces, 'mix': mix['trace']}.items():
        assert re.fullmatch('[0-9a-f]{32}', tid) and tid != meta['id'] and tid not in seen
        seen.add(tid)
        if stage in traces:
            check_worker([s for s in job['spans'] if s['trace_id'] == tid], local[tid],
                         independent=options.trial in CHECK_VERDICTS)
        ref = refs[stage] = inspect_stage(folder, stage, tid, local[tid], job['run'], options)
        calls.update({MODELS[model]: n for model, n in ref['models'].items()})
        print(label, stage, 'verified', ref['spans'], 'spans', flush=True)
    assert calls['4B'] > 0
    result = dict(source=checksum, importSeconds=seconds(meta['seconds']), analysisSeconds=seconds(job['seconds']),
                  renderSeconds=seconds(mix['renderSeconds']), modelCalls={m: calls[m] for m in MODELS.values()},
                  traces=refs, **provenance)
    exported = json.dumps(result)
    assert meta['id'] not in exported and job['run'] not in exported
    return result


def accelerator(info):
    device = next((k for k in ('T4', 'P100', 'L4', 'A100', 'V100', 'H100')
                   if re.search(r'\b'+k+r'\b', info['gpu'])), None)
    assert device and info['runtime'] == 'llama.cpp b13435, CUDA 12.8'
    job, total = seconds(info['job_seconds']), seconds(info['total_seconds'])
    assert total >= job
    loads = {}
    for model in MODELS.values():
        evidence = info['models'][model]
        delta = evidence['loaded_gpu_MiB'] - evidence['initial_gpu_MiB']
        assert type(delta) is int and delta == evidence['load_delta_MiB'] >= 1024
        assert evidence['gpu_samples'] >= 2 and evidence['peak_device_MiB'] >= evidence['loaded_gpu_MiB']
        loads[model] = delta
    return dict(gpu=device, loadDeltaMiB=loads, jobSeconds=job, totalSeconds=total,
                setupAndTeardownSeconds=round(total-job, 3))


def repeat_timing(info, jobs):
    assert info['image_token_limit'] == 224
    times = {'imageTokenLimit': 224}
    for field in ('preflight', 'cuda_setup', 'model_setup', 'secondary_wait', 'setup', 'cleanup'):
        value = info[field+'_seconds']
        assert type(value) in (int, float) and 0 <= value <= info['total_seconds']
        first, *rest = field.split('_')
        times[first+''.join(x.title() for x in rest)+'Seconds'] = round(value, 3)
    # Setup includes the parallel downloads. Never add both download times
    # to estimate latency. The second model may already be ready after 4B.
    setup, models = times['setupSeconds'], times['modelSetupSeconds']
    assert abs(setup+info['job_seconds']+times['cleanupSeconds']-info['total_seconds']) <= .003
    assert -.003 <= setup-(times['preflightSeconds']+times['cudaSetupSeconds']+models) < .25
    assert sum(job['seconds'] for job in jobs) <= info['job_seconds']+.001
    timers = {}
    for model, key in MODELS.items():
        stats = info['models'][key]
        row = timers[key] = dict(downloadAndCheckSeconds=seconds(stats['download_and_check_seconds']),
                                 startupSeconds=seconds(stats['startup_seconds']))
        assert sum(row.values()) <= models+.003
        calls = [s for job in jobs for s in job['spans'] if attrs(s).get('gen_ai.request.model') == model]
        if calls:
            first = min(calls, key=lambda s: s['start_timestamp'])
            elapsed = round(first['end_timestamp']-first['start_timestamp'], 3)
            assert elapsed == stats['first_call_seconds']
            row['firstCallSeconds'] = seconds(elapsed)
        else:
            assert 'first_call_seconds' not in stats
    assert (timers['4B']['downloadAndCheckSeconds']+timers['4B']['startupSeconds']+
            times['secondaryWaitSeconds']+timers['9B']['startupSeconds'] <= models+.003)
    return dict(modelTiming=timers, **times)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--partial', action='store_true')
    attempts = parser.add_mutually_exclusive_group()
    for trial in TRIALS[1:]:
        attempts.add_argument('--'+trial, dest='trial', action='store_const', const=trial)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--fresh', action='store_true')
    mode.add_argument('--offline', action='store_true')
    options = parser.parse_args()
    if not __debug__:
        raise SystemExit('Run without -O to enable all integrity checks.')
    local = defaultdict(list)
    for line in (BASE/'traces.jsonl').open():
        for _, payload in json.loads(line)[1]:
            for span in payload['items']:
                local[span['trace_id']].append(span)
    clips, batches, seen = {}, {}, set()
    layout = {options.trial: tuple(SOURCES)} if options.trial else BATCHES
    output = REPORT.with_name(options.trial+'.json') if options.trial else REPORT
    for batch, labels in layout.items():
        base = BASE/('gpu-'+batch)
        path = base/'unspoiled-results.json'
        if options.partial and not path.exists():
            continue
        report = read(path)
        assert report['protocol'] == 'unspoiled-story-1' and len(report['jobs']) == len(labels)
        batches[batch] = dict(clips=list(labels), **accelerator(report['accelerator']))
        if options.trial:
            batches[batch].update(repeat_timing(report['accelerator'], report['jobs']))
        for i, label in enumerate(labels):
            job, folder = report['jobs'][i], base/str(i)
            assert job['index'] == i
            if options.partial and not (folder/'mix.json').exists():
                continue
            clips[label] = verify(folder, label, job, local, options, seen)
    print(len(clips), 'clips verified.', len(seen), 'unique hosted traces.')
    if not options.partial:
        assert clips.keys() == SOURCES.keys() and len(seen) == 24
        earlier = set()
        for trial in TRIALS[:TRIALS.index(options.trial or 'hosted')]:
            prior = read(REPORT.with_name(trial+'.json'))['clips']
            ids = {ref['trace'] for c in prior.values() for ref in c['traces'].values()}
            assert len(ids) == 24 and ids.isdisjoint(earlier)
            earlier.update(ids)
        assert seen.isdisjoint(earlier)
        encoded = json.dumps(dict(batches=batches, clips=clips), indent=2, allow_nan=False)+'\n'
        if not output.exists() or output.read_text() != encoded:
            output.write_text(encoded)


if __name__ == '__main__':
    main()
