"""Make the private preview of the submission film after the real /watch capture.
Run from the root with PYTHONPATH=.deps. No network, no external publishing.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import subprocess as sp
import hashlib, math, sys, re, wave, textwrap

root=Path('.local/progressive')
demo=root/'demo'
out=root/'film'
out.mkdir(mode=0o700,exist_ok=True)
kit=Path('/workspace/Unspoiled-submission')
kit.mkdir(mode=0o700,exist_ok=True)
chapters=[
 ('opening','Unspoiled lets blind and low vision viewers ask about the movie, without giving away what comes next.'),
 ('01-timeout','The travel question used to fail. In Sentry, the agent looked healthy. Inside the trace, the model timed out after sixty seconds.'),
 ('02-lookup','The fix was to search the completed dialogue first. The same question took just over four milliseconds on the server, with no model call.'),
 ('03-paraphrase','Ask it indirectly and the agent still uses the model. It spent two hundred and sixty seven tokens choosing an existing line. It cannot invent a new quote.'),
 ('long','For full movies, the player reads small portions on demand. It plans ahead, waits for speech gaps, and discards future descriptions when you rewind.'),
 ('limits','Our first live CPU test missed the handoff at a cut. This is an experimental feature. The earlier bowl example used edited narration.'),
 ('06-progressive','Sampling the same shot recovered a line. Sentry shows a hundred and thirty seconds in the model alone. Here is the exact wording.'),
 ('observation','[Unspoiled] A person takes a bowl.'),
 ('replay','It missed the giver. But it answered after the line finished, and withheld the answer before the action and again after a rewind.'),
 ('close','The goal is to let the listener discover the story at the same moment as everyone else.')
]
def run(*args):
    sp.run([str(x) for x in args],check=True)
def ff(*args):
    run('ffmpeg','-loglevel','error','-nostdin','-y','-filter_threads','1','-threads','1',*args)
def audio(text):
    if text.startswith('[Unspoiled]'):
        import json
        line = json.loads((root/'shadow.log').read_text().splitlines()[2])['spoken']
        assert text == '[Unspoiled] '+line['text']
        path=root/'audition-120.wav'
        with wave.open(str(path)) as sample:
            return path,sample.getnframes()/sample.getframerate()
    path=out/(hashlib.sha256(text.encode()).hexdigest()[:16]+'.wav')
    if not path.exists():run(sys.executable,'-B','natural.py',path,text,'michael')
    with wave.open(str(path)) as sample:
        return path,sample.getnframes()/sample.getframerate()
if '--voice' in sys.argv:
    for key,text in chapters: print(key,audio(text)[1],flush=True)
    sys.exit()
sky='#7acaff'
lime='#d4e700'
orange='#ff5c00'
ink='#1d1d1d'
white='#f5f5f2'
lilac='#ccb8eb'
S=2
def font(size,weight):
    f=ImageFont.truetype('public/home/dm-sans.woff2',size*S)
    f.set_variation_by_axes([weight])
    return f
def card(key):
    im=Image.new('RGB',(1280*S,720*S),ink)
    pen=ImageDraw.Draw(im)
    def text(x,y,value,size=26,color=white,weight=550):
        f=font(size,weight)
        assert f.getlength(value)<=S*(1280-x-18),value
        pen.text((x*S,y*S),value,font=f,anchor='lt',fill=color)
    def rect(x,y,w,h,c,r=0):
        pen.rounded_rectangle((x*S,y*S,(x+w)*S,(y+h)*S),r*S,fill=c)
    def label(x,y,title,c):
        width=round(font(21,740).getlength(title)/S)+40
        rect(x,y,width,43,c,22)
        text(x+20,y+13,title,21,ink,740)
    if key[0].isdigit():
        evidence=Image.open('submission/evidence/'+key+'.png').convert('RGB')
        evidence.thumbnail((1220*S,588*S),Image.Resampling.LANCZOS)
        im.paste(evidence,((1280*S-evidence.width)//2,18*S))
        highlights={'01':'Model timeout     /     60.29 seconds','02':'Same question     /     4.24 ms on server','03':'New phrasing     /     256 input + 11 output tokens'}
        highlights['06']='Qwen 4B     /     129.99 seconds in the model'
        label(44,634,highlights[key[:2]],{'01':lilac,'02':lime,'03':sky,'06':lime}[key[:2]])
        text(1008,644,'Sentry CLI  /  '+key[:2],23,white)
    else:
        text(65,50,'UNSPOILED',24,white,800)
        text(935,50,'Sentry Agent Tracing',24,white,550)
        rect(65,103,1148,2,'#535353')
        if key=='opening':
            label(65,156,'AUDIO DESCRIPTION',sky)
            text(54,242,'Unspoiled',158,white,790)
            text(67,445,'Hear the action. Keep the suspense.',51,lime,580)
            text(67,593,'Recorded in Chromium  /  Synthetic microphone input for “Why?”',23)
            text(67,632,'Processing waits shortened. Original film and agent audio.',23)
        elif key=='long':
            text(62,160,'Eight seconds at a time',73,white,750)
            for i,(title,desc,bg) in enumerate([('Playing','Current section',sky),('Checking','Next section',lime),('Waiting','No early reveal',lilac)]):
                x=66+i*390
                rect(x,322,368,167,bg,26)
                text(x+24,356,title,42,ink,780)
                text(x+24,427,desc,25,ink,570)
            text(66,556,'Seeking clears future audio and the previous scene reference.',30)
            text(66,621,'Illustration of the rolling buffer',21,sky)
        elif key=='limits':
            label(65,158,'LIVE CPU TEST',lilac)
            text(62,238,'The missed handoff',77,white,780)
            text(65,354,'8 seconds of film',49,sky,700)
            text(65,430,'140 seconds to check on this CPU',49,white,700)
            text(65,548,'The sampled frames crossed a cut. The agent stayed quiet.',30)
            text(65,611,'The earlier bowl demo used edited narration.',24,lilac)
        elif key=='observation':
            label(65,164,'AGENT OUTPUT',lime)
            text(60,300,'“A person takes a bowl.”',78,white,720)
            text(67,501,'Original wording   /   Voice re-rendered in isolation',31,sky)
        elif key=='replay':
            label(65,160,'REAL BROWSER TEST',sky)
            text(61,235,'“What just happened?”',76,white,740)
            for i,(moment,result) in enumerate([('Before the action','No answer yet'),('After narration','A person takes a bowl.'),('After rewind','No answer yet')]):
                text(70,373+i*68,moment,36,white)
                text(565,373+i*68,result,36,lime if i==1 else lilac,680)
            text(67,626,'One scene tested   /   The agent missed who offered the bowl.',23)
        elif key=='close':
            text(61,165,'Unspoiled',110,white,790)
            text(66,323,'The story, in its own time.',54,lime,660)
            text(67,494,'Sintel  © 2010 Blender Foundation   /   durian.blender.org',26)
            text(67,544,'CC BY 3.0   /   creativecommons.org/licenses/by/3.0',26)
            text(67,595,'Trimmed and adapted with pauses, captions and synthetic narration.',25)
    target=out/(key+'.png')
    im.resize((1280,720),Image.Resampling.LANCZOS).save(target)
    return target
for k,_ in chapters:card(k)
if '--cards' in sys.argv:sys.exit()


def stamp(t):
    millis=round(t*1000)
    return '%02d:%02d:%02d,%03d'%(millis//3600000,millis//60000%60,millis//1000%60,millis%1000)
def seconds(t):
    hh,mm,ss,ms=map(int,re.split('[:,]',t))
    return hh*3600+mm*60+ss+ms/1000
def metadata(path):
    import json
    doc=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(path)]))
    v=next(s for s in doc['streams'] if s['codec_type']=='video')
    assert v['width']==1280 and v['height']==720 and v['r_frame_rate']=='24/1'
    return int(v['nb_frames'])/24
parts=[]
subs=[]
elapsed=0.
for key,text in chapters:
    wav,duration=audio(text)
    video=out/(key+'.mp4')
    frames=math.ceil((duration+1.3)*24)
    length=frames/24
    ff('-loop','1','-framerate','24','-i',out/(key+'.png'),'-i',wav,
       '-vf','fade=in:d=0.18,fade=out:st=%.4f:d=0.18'%(length-.18),
       '-af','adelay=460:all=1,apad,aresample=48000','-c:v','libx264','-preset','veryfast',
       '-pix_fmt','yuv420p','-crf','17','-g','48','-c:a','aac','-b:a','160k','-ar','48000',
       '-ac','2','-t',str(length),'-threads','2',video)
    parts.append(video)
    lines=textwrap.wrap(text,width=37,break_long_words=False)
    chunks=['\n'.join(lines[i:i+2]) for i in range(0,len(lines),2)]
    # Align caption breaks with the measured guide track.
    p=elapsed+.46
    for c in chunks:
        end=p+duration*len(c)/sum(map(len,chunks))
        subs.append((p,end,c))
        p=end
    elapsed+=metadata(video)
    if key=='opening':
        clip=demo/'described.mp4'
        parts.append(clip)
        for block in (demo/'described.srt').read_text().strip().split('\n\n'):
            _,times,*content=block.splitlines()
            t0,t1=map(seconds,times.split(' --> '))
            subs.append((t0+elapsed,t1+elapsed,'\n'.join(content)))
        elapsed+=metadata(clip)
for i,(a,b,line) in enumerate(subs):
    assert 0<=a<b<=elapsed+.05 and (not i or subs[i-1][1]<=a+.02),(a,b,line)
caption=kit/'Unspoiled.srt'
caption.write_text('\n\n'.join(str(i+1)+'\n'+stamp(a)+' --> '+stamp(b)+'\n'+c for i,(a,b,c) in enumerate(subs))+'\n')
with (out/'edits.txt').open('w') as f:
    for path in parts:f.write("file '"+str(path.resolve())+"'\n")
# Decode audio before joining so AAC priming does not introduce cumulative drift.
filters=[]
inputs=[]
for i,path in enumerate(parts):
    inputs.extend(['-threads','1','-i',path])
    filters.append('[%d:v]setsar=1,setpts=PTS-STARTPTS[v%d];[%d:a]aresample=48000,atrim=duration=%.8f,asetpts=PTS-STARTPTS[a%d]'%(i,i,i,metadata(path),i))
filters.append(''.join('[v%d][a%d]'%(i,i) for i in range(len(parts)))+'concat=n=%d:v=1:a=1[v][a]'%len(parts))
ff('-filter_complex_threads','1',*inputs,'-i',caption,'-filter_complex',';'.join(filters),
   '-map','[v]','-map','[a]','-map',str(len(parts))+':s','-c:v','libx264','-preset','veryfast','-crf','19',
   '-pix_fmt','yuv420p','-r','24','-c:a','aac','-b:a','160k','-ar','48000','-ac','2',
   '-c:s','mov_text','-metadata:s:s:0','language=eng','-disposition:s:0','default',
   '-metadata','title=Unspoiled | Sentry Agent Tracing Challenge',
   '-movflags','+faststart','-threads','2',kit/'Unspoiled.mp4')
print('Film',elapsed,'seconds;',len(subs),'captions')
