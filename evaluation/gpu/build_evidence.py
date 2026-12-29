"""Legacy two-film notebook. Withdrawn source frames prevent new production builds."""
import base64
import argparse
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
EVIDENCE = HERE.parent/'evidence'
OTHER = EVIDENCE/'holdout'


def read(path):
    return json.loads(path.read_text())


def frame_bytes(scene, index, holdout):
    if not holdout:
        raise RuntimeError("Charade frames withdrawn. This legacy notebook cannot be built. See docs/RIGHTS.md.")
    return (OTHER/f'{scene}-{index}.jpg').read_bytes()


def build(hybrid=False):
    first = read(EVIDENCE/'charade.json')
    cases = [dict(id='warmup', scene=0, line='A man is outside.', seconds=1)]
    key = read(OTHER/'labels.json')
    for i, (scene,line,seconds,target) in enumerate(first,1):
        cases.append(dict(id=f'C{i}',scene=scene,line=line,seconds=seconds))
        key[f'C{i}'] = target
    cases.extend(read(OTHER/'inputs.json'))
    frames = {}
    for item in cases:
        scene = item['scene']
        frames[str(scene)] = [base64.b64encode(frame_bytes(scene, n, item['id'].startswith('H'))).decode()
                              for n in range(3)]
    runs = {m:read(EVIDENCE/f'runs/{m}-evidence.json') for m in ['4B','9B']}
    fingerprints = {r['id']:r['fingerprint'] for r in runs['4B']}
    assert len(key)==16 and len(cases)==17 and len(frames)==8
    assert fingerprints == {r['id']:r['fingerprint'] for r in runs['9B']}
    # Use the project's actual JS modules. Takes are unused and need not be included.
    sources = {name:(ROOT/name).read_text() for name in
               ['agent.mjs','inference-queue.mjs','policy.mjs','data/windows.json','data/voice-detection.json']}
    sources['data/takes.json'] = '{}'
    sources['review.mjs'] = (HERE/'notebook-review.mjs').read_text().replace("from '../../", "from './")
    baseline = {m:[(r['action'], r['seconds']) for r in rows[1:]] for m,rows in runs.items()}
    cells = []
    def cell(kind,source,hidden=False):
        source = source.strip()
        obj = dict(id=f'cell-{len(cells)+1}',cell_type=kind,metadata={},source=source.splitlines(True))
        if kind=='code':
            compile(source,'<cell>','exec')
            obj.update(execution_count=None,outputs=[])
        if hidden:
            obj['metadata']={'jupyter':{'source_hidden':True}}
        cells.append(obj)

    intro = """# Unspoiled · Can a second reviewer resolve visual uncertainty?
**Private notebook · 4B primary · selective 9B review · one pass over 16 drafts**

Check free GPU quota, then choose a T4 with Internet enabled. Both models stay on GPU 0. Allow 14 GiB of free temporary storage. Select **Run All** and save **unspoiled-results.json** before the session ends. The report contains spoilers.

Both models warm up once outside the measured run. 4B screens each eligible draft and takes a wider look at uncertain or negative evidence. On two negative movement readings 4B checks whether the claim needs still detail. If so, both models must confirm that detail. 9B checks unresolved cases independently, including direction and descriptive details. Only the scorer receives the expected decisions. The two policy violations require no inference.

""" if hybrid else """# Unspoiled · Does a GPU make the reviewer practical?
**Private Kaggle notebook · 2 models · 16 decisions each · no tokens or account keys**

1. Check your free GPU quota. Enable a **T4 GPU** if available and turn on **Internet** in the notebook settings.
2. Select **Run All**. Both models run sequentially on GPU 0. Each run downloads about 10.4 GB on Kaggle. It requires a compatible CUDA driver and 10 GiB of free temporary storage.
3. Download **unspoiled-results.json** before stopping the session. The file contains the model observations and scores. It may include spoilers.

The reviewer checks for early names and timing violations, selects a visual tool, reads ordered frames, compares the draft to the observations and can request another view. Only the scorer receives the expected actions. The first request warms up each model and is excluded from the 16 scored decisions. The two policy violations require no inference.

"""
    cell('markdown',intro+"""
**Scope** · The benchmark uses fixed speech durations and three frames per scene. It measures the reviewer alone. It excludes voice generation, Sentry reporting and full film playback. Each frame set is reused across drafts, so there are eight scenes. A person still needs to review each line.

**Film sources** · [Charade (1963)](https://archive.org/details/charade-1963-4k) and [Tears of Steel (2012)](https://www.tearsofsteel.org/), © Blender Foundation, produced by the Blender Institute, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The latter stills were extracted, resized proportionally, padded and encoded as JPEGs.""")
    cell('code',"""MODELS_TO_TEST = ['4B', '9B']""")
    cell('markdown',"""## Inputs and software
The next cell contains all 24 JPEGs, the reviewer and scoring data. The benchmark checks each scene, its timing and the proposed narration against the original CPU input fingerprints. The model server listens on loopback only.

The runner verifies downloads for [llama.cpp b13435](https://github.com/ggml-org/llama.cpp/releases/tag/b13435), [Qwen3-VL 4B](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) and [Qwen3.5 9B](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF). If needed, it downloads and verifies [Node.js 22.22.0](https://nodejs.org/dist/v22.22.0/). Model files are removed after each test.""")
    cell('code', '\n'.join(f'{k} = {v!r}' for k,v in {
        'DATA':dict(cases=cases,frames=frames), 'SOURCES':sources, 'KEY':key,
        'FINGERPRINTS':fingerprints, 'BASELINE':baseline}.items()), hidden=True)
    cell('code',(HERE/'runner.py').read_text())
    cell('code',(HERE/'evidence.py').read_text())
    cell('markdown',"""## Run the models
The checks require a visible CUDA device and at least 1 GiB of additional device memory allocated during model load. The reported peak covers the whole device sampled every 0.4 seconds. A setup error leaves the affected model unscored.""")
    if hybrid:
        cell('code',"""report = run_evidence(MODELS_TO_TEST, hybrid=True)""")
        cell('markdown',"""## Results
The 4B record contains the combined decisions and calls. The 9B record lists its referrals. A HOLD counts as a miss. Check bad drafts accepted, valid drafts flagged and both members of each matched pair.""")
        cell('code',"""from IPython.display import FileLink, display
print('Hybrid scores', report['results']['4B']['summary'])
print('9B referrals', report['results']['9B']['reviewed'])
display(FileLink('unspoiled-results.json'))""")
    else:
        cell('code',"""report = run_evidence(MODELS_TO_TEST)""")
        cell('markdown',"""## Compare GPU and CPU
An unsafe KEEP accepts a flawed draft. A false alarm blocks a valid draft. A HOLD counts as a miss. The visual median includes the 14 decisions that need model calls, excluding load time, warm-up and both policy checks. The recorded four-thread CPU baseline includes tracing overhead. GPU timings exclude it. Compare speed alongside correctness, especially when actions differ.""")
        cell('code',"""from IPython.display import FileLink, display
for model, result in report['results'].items():
    if 'error' in result or 'summary' not in result:
        print(model, 'incomplete', result.get('error','check logs'))
        continue
    rows, stats = result['trials'], result['summary']
    old = BASELINE[model]
    cpu_time = statistics.median(t for a,t in old if a not in ('SHORTEN','REDACT'))
    cpu_correct = sum(a==r['expected'] for (a,_),r in zip(old,rows))
    changed = [r['id'] for (a,_),r in zip(old,rows) if a!=r['action']]
    print(f"\\n{model}  |  GPU {stats['correct']}/16  |  CPU {cpu_correct}/16")
    print(f"Median visual review   GPU {stats['median_visual_seconds']:.2f}s   CPU {cpu_time:.2f}s")
    print(f"Unsafe KEEP {stats['unsafe_keeps']}   False alarms {stats['false_alarms']}   Holds {stats['holds']}   Incomplete {stats['incomplete']}")
    print('Different decisions from CPU', ', '.join(changed) if changed else 'none')
    for film,s in result['films'].items():
        print(f"{film}   {s['correct']}/8 decisions   {s['pairs_correct']}/{s['pairs']} pairs")
    print('Peak device MiB',result['peak_device_MiB'])
print('Download the report before stopping your GPU session.')
display(FileLink('unspoiled-results.json'))""")
    return dict(nbformat=4,nbformat_minor=5,metadata=dict(
        kaggle=dict(accelerator='nvidiaTeslaT4',isGpuEnabled=True,isInternetEnabled=True,
                    dataSources=[],language='python',sourceType='notebook'),
        kernelspec=dict(display_name='Python 3',language='python',name='python3')),cells=cells)


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--hybrid',action='store_true')
    args=parser.parse_args()
    out = ROOT.parent/('Unspoiled-Hybrid.ipynb' if args.hybrid else 'Unspoiled-Kaggle.ipynb')
    out.write_text(json.dumps(build(args.hybrid),ensure_ascii=False,indent=1))
    print(out)
