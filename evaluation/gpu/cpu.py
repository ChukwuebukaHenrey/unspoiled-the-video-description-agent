"""Run a CPU comparison with an already running llama.cpp server."""
from argparse import ArgumentParser
from pathlib import Path
import json

from build import data
from probe import probe

parser = ArgumentParser()
parser.add_argument('--port', type=int, default=18742)
parser.add_argument('--output', type=Path, default=Path('cpu-result.json'))
args = parser.parse_args()
if args.output.exists():
    parser.error('Choose a new output path')
record = {'device':'local CPU'}
probe(data, args.port, record, lambda: args.output.write_text(json.dumps(record,indent=2)))
