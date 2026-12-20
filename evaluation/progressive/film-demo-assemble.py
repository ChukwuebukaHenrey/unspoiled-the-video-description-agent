"""Cut waits from CDP's real Chromium capture. Align original film and agent audio."""
from bisect import bisect_right
from functools import lru_cache
from io import BytesIO
import json
from pathlib import Path
import subprocess as sp
import textwrap
from PIL import Image

root = Path(__file__).resolve().parents[2]
out = root / '.local/progressive/demo'
events = json.loads((out/'actions.json').read_text())
states = {e['name']: e for e in events if e['name'] != 'frame'}
frames = sorted((e['t'], e['f']) for e in events if e['name']=='frame')
times = [t for t, _ in frames]
def t(key):
    return states[key]['t']
cuts = []
turns = ['handoff','why','warning','spoiler']
for key in turns:
    start = t(key+'-sent')+900 if key!='why' else t('listen')+2650
    stop = t(key+'-result')-160
    if stop > start: cuts.append((start,stop))
origin=t('start')-600
def at(stamp):
    return (stamp-origin-sum(max(0,min(stamp,b)-a) for a,b in cuts)) / 1000
fps=24
length=round((at(t('end'))+1.5)*fps)
print('Recorded duration', (t('end')-origin)/1000,'s. Edited',length/fps,'s.',flush=True)
for k in ['play','listen','warning-ask','choose','localplay','privacy']:
    print(k, round(at(t(k)),3),flush=True)
sample_rate = 48000
sound=bytearray(length*sample_rate*4//fps)
def place(source,offset,start=0,duration=None):
    cmd=['ffmpeg','-nostdin','-loglevel','error','-threads','1','-ss',str(start),'-i',str(source),'-vn']
    if duration: cmd.extend(['-t',str(duration)])
    pcm=sp.check_output(cmd+['-ar',str(sample_rate),'-ac','2','-acodec','pcm_s16le','-f','s16le','-'])
    idx=4*round(offset*sample_rate)
    assert idx>0 and idx+len(pcm) <= len(sound)
    assert not any(sound[idx:idx+len(pcm)]), 'Audio overlaps after cuts'
    sound[idx:idx+len(pcm)] = pcm
    return len(pcm)/4/sample_rate

caps=[]
def caption(a,b,line):
    caps.append((a,b,textwrap.fill(line,47,break_long_words=False,break_on_hyphens=False)))
play=at(t('play'))-(states['play']['time']-10)
place(root/'data/sample/modes/adaptive-heart.mp4',play,10,12)
for a,b,line in [
    (10,11.359,'[Description] He crouches by the fire.'),
    (11.48,14.45,'[Man] You’re a fool for traveling alone so completely unprepared.'),
    (14.792,16.415,'[Description] He tips a ladle over a bowl.'),
    (16.44,18.52,'[Man] You’re lucky your blood’s still flowing.'),
    (18.625,19.82,'[Description] He offers it to her.'),
    (19.958,21.037,'[Description] She takes the bowl.'),
    (21.2,21.98,'[Woman] Thank you.')]:
    caption(play+a-10,play+b-10,line)
mic=at(t('listen'))+.12
place(out/'input.wav',mic)
caption(mic+.2,mic+1.47,'[Synthetic microphone] Why?')
for k in turns:
    offset=at(t(k+'-playing'))
    d=place(out/(k+'.wav'),offset)
    reply=states[k+'-result']['reply']
    print(k,round(offset,2),round(d,2),reply,flush=True)
    if k=='why' and ' I can' in reply:
        i=reply.index(' I can')
        caption(offset,offset+d*.45,'[Unspoiled] '+reply[:i])
        caption(offset+d*.45,offset+d,reply[i:].strip())
    else:
        caption(offset,offset+d,'[Unspoiled] '+reply)
full=at(t('localplay'))-(states['localplay']['time']-144)
place(root/'.local/transfer/sintel.mp4',full,144,5)
caption(full+.1,full+3.7,'[She sighs. The fire crackles.]')
(out/'demo.pcm').write_bytes(sound)
def stamp(s):
    ms=round(1000*s)
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'
(out/'demo.srt').write_text(''.join(f'{i}\n{stamp(a)} --> {stamp(b)}\n{line}\n\n' for i,(a,b,line) in enumerate(sorted(caps),1)))
@lru_cache(maxsize=4)
def source(name):
    data=(out/name).read_bytes()
    if name.endswith('.png'):
        b=BytesIO()
        Image.open(BytesIO(data)).convert('RGB').save(b,'JPEG',quality=96)
        return b.getvalue()
    return data
cmd=['ffmpeg','-nostdin','-y','-v','error','-threads','2','-f','mjpeg','-framerate',str(fps),'-i','pipe:0',
     '-f','s16le','-ar','48000','-ac','2','-i',str(out/'demo.pcm'),'-filter_threads','1','-vf','scale=in_range=pc:out_range=tv:out_color_matrix=bt709,setsar=1,format=yuv420p',
     '-c:v','libx264','-threads','2','-preset','veryfast','-crf','16','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','192k','-movflags','+faststart',str(out/'demo.mp4')]
with sp.Popen(cmd,stdin=sp.PIPE) as ff:
    for i in range(length):
        stamp=origin+1000*i/fps
        for a,b in cuts:
            if stamp>=a:stamp+=b-a
        j=max(0,bisect_right(times,stamp)-1)
        ff.stdin.write(source(frames[j][1]))
    ff.stdin.close()
    if ff.wait()!=0: raise SystemExit(1)
print('Wrote',out/'demo.mp4')
