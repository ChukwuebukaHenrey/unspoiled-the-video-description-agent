"""Check the audible comparison, retained video, optional captions and privacy."""
from pathlib import Path
from hashlib import sha256
import json
import re
import subprocess
import numpy as np

root = Path(__file__).resolve().parent
new = Path.cwd().parent/'Unspoiled-GPU-walkthrough.mp4'
prior = new.parent/'Unspoiled-walkthrough-updated.mp4'
asset = Path('.local/gpu-short/0/agent.mp4')


def query(media,*args):
    return json.loads(subprocess.check_output(['ffprobe','-v','error',*args,'-of','json',media]))


def packets(media):
    p=query(media,'-select_streams','v','-show_packets','-show_data_hash','sha256','-show_entries','packet=data_hash')
    return [item['data_hash'] for item in p['packets']]


def pcm(path):
    p=subprocess.check_output(['ffmpeg','-v','error','-i',path,'-vn','-ac','1','-ar','48000','-f','f32le','-'])
    return np.frombuffer(p,dtype='<f4').astype(float)


def parse_vtt(raw):
    def seconds(t):
        h,m,s=(['0'] + t.split(':'))[-3:]
        return int(h)*3600+int(m)*60+float(s)
    rows=[]
    for group in raw.strip().split('\n\n')[1:]:
        when,*line=group.splitlines()
        a,b=map(seconds,when.split(' --> '))
        assert b>a and (not rows or a>=rows[-1][1])
        rows.append((a,b,' '.join(line)))
    return rows


left,right=packets(prior),packets(new)
assert left[:2705]==right[:2705]
data=query(new,'-show_streams','-show_format')
v,a,s=data['streams']
assert v['avg_frame_rate']=='24/1' and v['height']==1080 and v['width']==1920
assert int(v['nb_frames'])==len(right)
assert abs(float(v['duration'])-float(a['duration']))<.001
assert s['codec_name']=='mov_text' and s['tags']['language']=='eng' and s['disposition']['default']==0
assert 'creativecommons.org/licenses/by/2.5/' in data['format']['tags']['comment']
recorded=parse_vtt(subprocess.check_output(['ffmpeg','-v','error','-i',new,'-map','0:s:0','-f','webvtt','-'],text=True))
expected=parse_vtt((root/'walkthrough.vtt').read_text())
assert recorded==expected and recorded[-1][1]<len(right)/24
mix,old,take=map(pcm,[new,prior,asset])
start=3140*2000
length=200*2000
clip=mix[start:start+length]
score=np.corrcoef(clip,take[:length])[0,1]
assert score>.999
assert len(right)==4075 and len(right)<24*180
retry=pcm(Path('.local/gpu-structured/0/agent.mp4'))[:203*2000]
rerun=mix[3670*2000:3873*2000]
updated_score=np.corrcoef(retry,rerun)[0,1]
assert updated_score>.999 and abs(20*np.log10(rerun.std()/retry.std()))<.05
assert any(abs(a-158.042)<.001 and text=='The bald figure lifts and holds out the telephone receiver.' for a,b,text in recorded)
reference=old[:2704*2000]
similarity=np.corrcoef(reference,mix[:len(reference)])[0,1]
assert similarity>.999
assert abs(20*np.log10(clip.std()/take[:length].std()))<.05
private = [json.loads(Path(f'.local/gpu-{job}/0/input.json').read_text())['id'] for job in ('short','structured')]
for part in [new,root/'walkthrough.vtt']:
    content=part.read_bytes()
    assert all(key.encode() not in content for key in private) and b'KGAT_' not in content
print('duration',v['duration'],'video frames',len(right),'captions',len(expected))
print('retained frames',2705,'prior correlation',similarity,'first audition correlation',score,'rerun correlation',updated_score)
print('file sha256',sha256(new.read_bytes()).hexdigest())
