"""Create a presenter-free timeline from the original movie, player and narration stems."""
import csv
from pathlib import Path
import re
import subprocess as sp
import zipfile

root = Path('/workspace/Unspoiled-submission')
out = root.parent / 'Unspoiled-VO'
out.mkdir(mode=0o700, exist_ok=True)
cues = (root/'Unspoiled.vtt').read_text().strip().split('\n\n')[1:]
ranges = [(1,2),(3,3),(11,11),(16,16),(18,18),(20,21),(23,23),(24,25),(26,27),(28,30),(31,33),(34,35),(36,37),(39,40),(41,42)]
lines = [
    'What if you could ask a question halfway through a movie, without spoiling the ending?',
    'Here’s Unspoiled. Listen to the scene by the fire.',
    'I pause and ask, “What did he give her?”',
    '“What did he warn her about traveling?”',
    'Now, a spoiler. “What happens at the end?”',
    'I pick a movie from my device. The conversation resets. I skip ahead and press play.',
    'I decide when audio description starts.',
    'That travel question used to fail. Sentry marked the agent as successful. But inside the trace, the model had timed out after a minute.',
    'I changed the agent to search dialogue we’ve already heard. The same question took just over four milliseconds on the server.',
    'Ask it another way, and the agent can still use the model. Here, it spent two hundred and sixty-seven tokens picking a line we’d already heard.',
    'For longer movies, Unspoiled checks the next few seconds, looks for gaps in the dialogue, and clears future descriptions when I rewind.',
    'The opening scene used edited narration. In our first automatic test, a camera cut caused the agent to miss the handoff.',
    'I tried sampling within a single shot. Sentry showed the model took nearly a hundred and thirty seconds. Here’s what it caught.',
    'It missed who offered the bowl. But it only answered after the action, and when I rewound, it kept quiet again.',
    'Blind viewers deserve to discover each twist at the same moment as everyone else.'
]
def get(i):
    n,t,*body=cues[i-1].splitlines()
    assert n==str(i)
    return (*t.split(' --> '),' '.join(body))
original = [' '.join(get(k)[2] for k in range(i,j+1)).removeprefix('[Guide] ') for i,j in ranges]
assert len(lines)==len(ranges)==15 and not any('[' in s for s in original)
(out/'ElevenLabs.txt').write_text('\n\n'.join(lines)+'\n')
(out/'Original.txt').write_text('\n\n'.join(original)+'\n')
with (out/'Cue-sheet.csv').open('w',newline='',encoding='utf-8-sig') as f:
    writer=csv.writer(f)
    writer.writerow(['Clip','Start','Original end','New presenter copy','Current presenter copy'])
    for k, ((i,j), copy, prev) in enumerate(zip(ranges,lines,original),1):
        writer.writerow([k,get(i)[0],get(j)[1],copy,prev])
(out/'Read-me.txt').write_text("""UNSPOILED / ELEVENLABS EDIT

Generate the 15 paragraphs in ElevenLabs.txt separately. Use a warm, conversational voice. Give questions room to land. Leave the app and the characters their own voices. Original.txt is the exact presenter script if you want to match the existing cut.

Drop each clip into Presenter-free.mp4 at the corresponding start in Cue-sheet.csv. The end column shows the current read. Adjust pacing to keep the film and agent audible. Leave the one-word microphone question and the automatic bowl line alone. They are already in the mix.

The picture and original movie, player and microphone audio are in the video. There is no presenter and there are no hard-coded dialogue subtitles. Regenerate captions for your final pacing. Keep the film credit on the end card. The sample uses edited narration. The automatic description at 02:26 is the agent’s actual wording.
""")
def frames(p):
    return int(sp.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=nb_frames','-of','csv=p=0',p]))
tracks = [Path(line.split("'")[1]) for line in Path('.local/progressive/film/edits.txt').read_text().splitlines()]
assert tracks[1].name=='described.mp4' and tracks[8].name=='observation.mp4'
length=frames(root/'Unspoiled.mp4')
assert sum(map(frames,tracks))==length
mix=bytearray(length*2000*4)
for index in [1,8]:
    offset=sum(map(frames,tracks[:index]))*2000*4
    samples = (tracks[1].parent/'demo.pcm').read_bytes() if index==1 else sp.check_output(['ffmpeg','-v','error','-i',tracks[8],'-f','s16le','-ar','48000','-ac','2','-'])
    samples=samples[:frames(tracks[index])*2000*4]
    mix[offset:offset+len(samples)]=samples
sp.run(['ffmpeg','-nostdin','-y','-v','error','-i',root/'Unspoiled.mp4','-f','s16le','-ar','48000','-ac','2','-i','pipe:0','-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','192k','-movflags','faststart',out/'Presenter-free.mp4'],input=mix,check=True)
assert frames(out/'Presenter-free.mp4')==length
with zipfile.ZipFile(out.with_suffix('.zip'),'w',zipfile.ZIP_DEFLATED) as z:
    for name in ['ElevenLabs.txt','Original.txt','Cue-sheet.csv','Read-me.txt','Presenter-free.mp4']:
        z.write(out/name,name)
print(length, 'frames;', len(lines), 'clips')
