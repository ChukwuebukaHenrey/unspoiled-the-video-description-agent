"""Run from the repository root with Python 3.10 or later."""
import base64,json
from pathlib import Path
from build_evidence import frame_bytes
here = Path(__file__).resolve().parent
root = here.parents[1]
windows=json.loads((root/'data/windows.json').read_text())
data={}
for scene in [0,7,8,9]:
    start,end,_,_,reveal,*_=windows[scene]
    data[str(scene)] = dict(gap=round(end-start,3),names='hidden' if start<reveal else 'allowed',
        frames=[base64.b64encode(frame_bytes(scene, i, holdout=False)).decode() for i in range(3)])

def notebook():
    cells=[]
    def add(kind,source):
        cell=dict(cell_type=kind,id=f'cell-{len(cells)+1}',metadata={},source=source.strip().splitlines(True))
        if kind=='code':
            compile(source,'<cell>','exec')
            cell.update(execution_count=None,outputs=[])
        cells.append(cell)
    add('markdown',"""# Unspoiled · GPU feasibility test
**Private notebook · 4 scenes · 8 decisions per model · no API keys**

In Kaggle, choose a GPU (prefer T4), enable Internet and run all cells. No need to upload your movie. The frames come from [Charade (1963)](https://archive.org/details/charade-1963-4k). This notebook includes spoilers. Keep private.

The two 4-bit models run one at a time on GPU 0. The notebook fetches around 10.4 GB on the **cloud machine**, checks SHA-256 hashes and removes temporary binaries and weights after the run. Each rerun downloads them again. Use the account quota display to check remaining GPU time first. Stop the session when done.

Runs the same bounded decision task on both models. The model receives only three frames in chronological order, a draft, a name-visibility flag, a known gap and an example spoken duration. It chooses one action. Labels stay outside the model request. Durations are test inputs. No audio is synthesized here. No Sentry data is sent.""")
    add('code',"""# Optional quick trial with just the smaller model: MODELS_TO_TEST = ['4B']
MODELS_TO_TEST = ['4B', '9B']
REPEATS = 1  # Set to 3 for timing stability. These are the same eight cases.
import shutil
if not shutil.which('nvidia-smi'):
    raise RuntimeError('Choose a GPU accelerator in notebook settings. No downloads started.')""")
    add('markdown',"""## 1 · Prepare the inputs and scorer
First run one unscored warm-up. Measure full request latency including image processing. Report invalid output separately. An unsafe KEEP lets a flawed draft through. A false alarm rejects a correct line.""")
    add('code',(here/'probe.py').read_text())
    add('code',"# Embedded JPEG frames from four previously labelled film windows\nDATA = "+json.dumps(data))
    cells[-1]['metadata']={'jupyter':{'source_hidden':True}}
    add('markdown',"""## 2 · Check the runtime and run sequentially
Pinned [llama.cpp b13435](https://github.com/ggml-org/llama.cpp/releases/tag/b13435) with CUDA 12.8, [Qwen3-VL 4B](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) and [Qwen3.5 9B](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF). GPU memory is sampled every 0.4 seconds for the whole device. Short spikes can be missed. Runtime incompatibility is a setup failure, not a model score.""")
    add('code',(here/'runner.py').read_text())
    add('code','report = benchmark(MODELS_TO_TEST, REPEATS)')
    add('markdown',"""## 3 · Compare with the four-thread CPU baseline
Look first at incorrect KEEP decisions, then overall accuracy and false alarms. Compare median and slowest warm requests separately from load time. Timing reflects this short decision task only. Do not multiply it by film length to predict a full production run.""")
    add('code',"""cpu = """+repr(json.loads((here/'cpu.json').read_text())["summary"])+"""
def display_result(label, s):
    print(f"{label:<12} {s['correct']}/{s['decisions']} correct | {s['unsafe_keeps']} unsafe KEEP | "
          f"{s['false_alarms']} false alarms | median {s['median_seconds']:.2f}s | max {s['slowest_seconds']:.2f}s")
display_result('4B CPU', cpu)
for key,row in report['results'].items():
    if 'summary' in row:
        display_result(key+' GPU',row['summary'])
    else:
        print(key,'incomplete',row.get('error','see logs'))
from IPython.display import FileLink, display
display(FileLink('unspoiled-results.json'))""")
    add('markdown',"""Download **unspoiled-results.json** from the output before ending the session. If both models struggle, inspect raw actions before buying more compute. This is a small model selection exercise. It does not certify an autonomous tool loop, whole-film spoiler awareness or accessibility. A second stage needs a real clip with tool calls, synthesis, timing checks, Sentry traces and listener review.""")
    doc=dict(nbformat=4,nbformat_minor=5,metadata=dict(kernelspec=dict(display_name='Python 3',language='python',name='python3')),cells=cells)
    (root.parent/'Unspoiled-GPU.ipynb').write_text(json.dumps(doc,ensure_ascii=False,indent=1))

if __name__=='__main__':
    notebook()
