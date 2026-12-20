"""Generate the guide in one offline Python process, separate from the film."""
from pathlib import Path
import json
import sys
import wave

sys.path.insert(0, str(Path.cwd()))
from natural import synthesize

root = Path(__file__).resolve().parent
build = root/'build'
build.mkdir(exist_ok=True)
for key, *lines in json.loads((root/'guide.json').read_text()):
    if len(sys.argv)>1 and key not in sys.argv[1:]:
        continue
    spoken = ' '.join(lines).replace('107', 'one hundred and seven').replace('GPU','G P U')
    output = build/(key+'.wav')
    pcm = synthesize(spoken, 'michael')
    with wave.open(str(output),'wb') as writer:
        writer.setparams((1,2,24000,0,'NONE',''))
        writer.writeframes(pcm.tobytes())
    print(key,len(pcm)/24000,flush=True)
