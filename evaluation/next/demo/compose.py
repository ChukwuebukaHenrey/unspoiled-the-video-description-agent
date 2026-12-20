"""Assemble the existing introduction, a new GPU chapter and updated credits."""
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import subprocess
import wave

root = Path(__file__).resolve().parent
work = root/'build'
prior = Path('.local/walkthrough/updated').resolve()
clip = Path('.local/gpu-short/0/agent.mp4').resolve()
rerun = Path('.local/gpu-structured/0/agent.mp4').resolve()
assert sha256(rerun.read_bytes()).hexdigest() == '8ba43420c85170aaba5196f8d4cf17a1ad3700ca466a5524de0cf12b7cc9f7ad'
assert rerun.with_name('film.mp4').read_bytes() == clip.with_name('film.mp4').read_bytes()
out = Path.cwd().parent/'Unspoiled-GPU-walkthrough.mp4'
credit = 'Elephants Dream © copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org. CC BY 2.5 https://creativecommons.org/licenses/by/2.5/. Unspoiled trimmed and resized the excerpt and added synthetic narration and pauses.'
assert sha256(clip.read_bytes()).hexdigest() == '030ba742b3d8def83a572649d5d1d09ea26d54c997b7931da2306bddae07eced'
assert sha256((out.parent/'Unspoiled-walkthrough-updated.mp4').read_bytes()).hexdigest() == '4c741befc1a56e06055118d7a83f8cf2e4c90b0188f7f9e211d2c8a887bed0c0'
guide = json.loads((root/'guide.json').read_text())
parts = [(name, frames, prior/name/'part.mov') for _,name,frames in json.loads((prior/'chapters.json').read_text())[:-1]]
prefix = sum(n for _,n,_ in parts)
assert prefix == 2705
captions = (prior/'walkthrough.vtt').read_text().strip().split('\n\n')[:-2]
assert captions[-1].endswith('The bald figure lifts and holds out the telephone receiver.')


def ff(*args):
    subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-filter_threads','1',
                    '-filter_complex_threads','1','-threads','2',*args],check=True)


def probe(f):
    return json.loads(subprocess.check_output(['ffprobe','-v','error','-show_entries',
        'stream=codec_type,duration,time_base,nb_frames:stream_disposition=default,forced','-of','json',f]))['streams']


def clock(t):
    ms = round(t*1000)
    return f'00:{ms//60000:02d}:{ms//1000%60:02d}.{ms%1000:03d}'


def chapter(key, source, frames, words, lead=0):
    start = sum(f for _,f,_ in parts)/24
    print(key,clock(start),frames,flush=True)
    lines = []
    movie = key in ('film','rerun')
    art = 'rerun' if key=='rerun' else 'clip'
    for i, (a,b,text) in enumerate(words):
        captions.append(f'{clock(start+a)} --> {clock(start+b)}\n{text}')
        if not movie and i:
            continue
        pic = work/(f'{art}-{i}.png' if movie else key+'.png')
        count = frames if not movie else ((round(b*24) if i+1<len(words) else frames)-round(a*24))
        lines.append(f"file '{pic}'\noption framerate 24\nduration {count/24:.9f}")
    lst = work/(key+'.ffconcat')
    lst.write_text("ffconcat version 1.0\n"+'\n'.join(lines)+f"\nfile '{pic}'\noption framerate 24\n")
    target = work/(key+'.mov')
    base = f'[0:v]fps=24,trim=end_frame={frames},setpts=N/(24*TB),format=yuv420p'
    picture = base+('[card];[1:v]scale=1536:864:flags=lanczos,setsar=1,format=yuv420p[clip];[card][clip]overlay=192:80:shortest=1' if movie else '')+'[image]'
    speech = '' if movie else f',volume=-5.5dB,adelay={round(lead*48000)}S:all=1'
    sound = '[1:a]aresample=48000,aformat=channel_layouts=stereo'+speech+f',apad=whole_len={frames*2000},atrim=end_sample={frames*2000},asetpts=PTS-STARTPTS[a]'
    ff('-f','concat','-safe','0','-i',lst,'-i',source,'-filter_complex',picture+';'+sound,
       '-map','[image]','-map','[a]','-c:v','libx264','-threads','2','-crf','16','-preset','veryfast',
       '-r','24','-video_track_timescale','24000','-movie_timescale','48000','-c:a','pcm_s16le','-map_metadata','-1',target)
    video,audio = probe(target)
    assert int(video['nb_frames'])==frames and int(audio['nb_frames'])==frames*2000
    parts.append((key,frames,target))


for key,*sentences in guide:
    wav = work/(key+'.wav')
    with wave.open(str(wav)) as recording:
        duration = recording.getnframes()/recording.getframerate()
    words=[]
    lead=.28
    elapsed=lead
    for sentence in sentences:
        end = elapsed+duration*len(sentence)/sum(map(len,sentences))
        words.append((elapsed,end,sentence))
        elapsed=end
    chapter(key,wav,max(168 if key=='credits' else 0,math.ceil((duration+lead+.45)*24)),words,lead)
    if key == 'listen':
        dialogue=json.loads((work/'clip.json').read_text())
        chapter('film',clip,200,dialogue)
    elif key=='recovered':
        dialogue=json.loads((work/'rerun.json').read_text())
        chapter('rerun',rerun,203,dialogue)


def gain(f):
    level=subprocess.run(['ffmpeg','-hide_banner','-i',f,'-vn','-af','ebur128=peak=true','-f','null','-'],capture_output=True,check=True,text=True)
    loudness=float(re.search(r'\n\s+I:\s+(-?[\d.]+) LUFS',level.stderr)[1])
    peak=float(re.search(r'\n\s+Peak:\s+(-?[\d.]+) dBFS',level.stderr)[1])
    return min(7,-24-loudness,-3-peak)


def disable_default(path):
    # Keep English selectable. The picture already contains open captions.
    tracks=probe(path)
    if not tracks[2]['disposition']['default']:
        return
    data=bytearray(path.read_bytes())
    def boxes(region,kind):
        pos,end=region
        while pos<end:
            n=int.from_bytes(data[pos:pos+4],'big')
            assert n>=8 and pos+n<=end
            if data[pos+4:pos+8]==kind:
                yield pos+8,pos+n
            pos+=n
    def one(region,kind):
        result,=boxes(region,kind)
        return result
    movie=one((0,len(data)),b'moov')
    tracks=list(boxes(movie,b'trak'))
    assert len(tracks)==3
    h=one(one(tracks[-1],b'mdia'),b'hdlr')[0]
    assert data[h+8:h+12] in (b'sbtl',b'subt',b'text')
    tk=one(tracks[-1],b'tkhd')[0]
    data[tk+3]&=254
    path.write_bytes(data)


manifest = work/'movie.ffconcat'
manifest.write_text('ffconcat version 1.0\n'+''.join(f"file '{f}'\nduration {n/24:.9f}\n" for _,n,f in parts))
vtt = root/'walkthrough.vtt'
vtt.write_text('\n\n'.join(captions)+'\n')
inputs=['-f','concat','-safe','0','-i',manifest,'-i',vtt]
filters=[]
for i,(name,frames,f) in enumerate(parts):
    inputs.extend(['-i',f])
    adjust = 'anull' if name in ('source','result','retry','film','rerun') else f'volume={gain(f):.1f}dB'
    filters.append(f'[{i+2}:a]{adjust}[a{i}]')
filters.append(''.join(f'[a{i}]' for i in range(len(parts)))+f'concat=n={len(parts)}:v=0:a=1[sound]')
ff(*inputs,'-filter_complex',';'.join(filters),'-map','0:v','-map','[sound]','-map','1:s','-map_metadata','-1',
   '-c:v','copy','-c:a','aac','-b:a','192k','-c:s','mov_text','-disposition:s:0','0','-metadata:s:s:0','language=eng',
   '-metadata:s:a:0','language=eng','-metadata','title=Unspoiled | Listen first | GPU follow-up','-metadata','comment='+credit,
   '-movflags','+faststart','-movie_timescale','48000',out)
disable_default(out)
total=sum(n for _,n,_ in parts)
assert total < 24*180
v,a,s=probe(out)
assert int(v['nb_frames'])==total and abs(float(a['duration'])-total/24)<.005
assert s['codec_type']=='subtitle' and not s['disposition']['default'] and not s['disposition']['forced']
print(total,'frames',clock(total/24),'chapter',(total-prefix)/24,'seconds',len(captions)-1,'cues')
print(sha256(out.read_bytes()).hexdigest())
