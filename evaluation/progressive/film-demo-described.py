"""Describe visible actions and typed prompts without overwriting player audio."""
import sys
import re
import textwrap
import subprocess as sp
import wave
from pathlib import Path
import numpy as np

root = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root))
import natural
out = root/'.local/progressive/demo'
sections = [
 (0.35,4.9,'In the voice player, I skip ten seconds into By the Fire.'),
 (17.65,21.80,'I pause and type, “What did he give her?”'),
 (34.3,39.7,'I type, “What did he warn her about traveling?”'),
 (45.3,50.9,'I try a spoiler. I type, “What happens at the end?”'),
 (56.3,63.95,'I choose the full movie from this device. The conversation resets. I skip ahead and press play.'),
 (69.95,74.3,'I pause. Audio description is off until I turn it on.'),
]
source=np.fromfile(out/'demo.pcm',dtype='<i2').reshape(-1,2)
presenter=np.zeros_like(source)
def as_ms(hours):
    h,m,s,ms=map(int,re.split(r'[:,]',hours))
    return (3600*h+60*m+s)*1000+ms
def stamp(ms):
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'
cues=[]
for block in (out/'demo.srt').read_text().strip().split('\n\n'):
    _,timing,line=block.split('\n',2)
    a,b=map(as_ms,timing.split(' --> '))
    cues.append((a,b,line))
for i,(start,stop,line) in enumerate(sections):
    f=out/f'presenter-{i}.wav'
    text=line.replace('“','').replace('”','')
    if not f.exists() or not f.with_suffix('.txt').exists() or f.with_suffix('.txt').read_text()!=text:
        samples=natural.synthesize(text,'michael')
        with wave.open(str(f),'wb') as wav:
            wav.setparams((1,2,natural.rate,0,'NONE',''))
            wav.writeframes(samples.tobytes())
        f.with_suffix('.txt').write_text(text)
    with wave.open(str(f),'rb') as wav:
        d=wav.getnframes()/wav.getframerate()
    speed=max(1.,d/(stop-start)+.008)
    print(i,line,round(d,3),'s, rate',round(speed,3),flush=True)
    if speed>1.17: raise ValueError('Shorten spoken cue')
    raw=sp.check_output(['ffmpeg','-nostdin','-v','error','-i',str(f),'-af',f'atempo={speed},volume=-2dB','-ar','48000','-ac','2','-f','s16le','-'])
    samples=np.frombuffer(raw,dtype='<i2').reshape(-1,2)
    pos=round(start*48000)
    end=pos+len(samples)
    assert end<=round(stop*48000) and not np.any(source[pos:end,:]),'Narrator overlaps film or answer'
    presenter[pos:end,:]=samples
    first=round(start*1000)
    last=round(end/48)
    if i==4:
        mid=round((first+last)/2)
        cues.append((first,mid,'[Guide] I choose the full movie\nfrom this device.'))
        cues.append((mid,last,'The conversation resets.\nI skip ahead and press play.'))
    else:
        cues.append((first,last,textwrap.fill('[Guide] '+line,44)))
with wave.open(str(out/'presenter.wav'),'wb') as wav:
    wav.setparams((2,2,48000,0,'NONE',''))
    wav.writeframes(presenter.tobytes())
cues.sort()
assert all(cues[i-1][1]<=cues[i][0] for i in range(1,len(cues)))
(out/'described.srt').write_text(''.join(f'{i}\n{stamp(a)} --> {stamp(b)}\n{line}\n\n' for i,(a,b,line) in enumerate(cues,1)))
sp.run(['ffmpeg','-v','error','-nostdin','-y','-i',str(out/'demo.mp4'),'-f','s16le','-ar','48000','-ac','2','-i','pipe:0','-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',str(out/'described.mp4')],input=(source+presenter).tobytes(),check=True)
