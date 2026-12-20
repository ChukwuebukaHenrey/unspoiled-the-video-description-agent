"""Bundle only the selected submission assets into a local review folder and ZIP."""
from pathlib import Path
import html,json,os,re,shutil,subprocess,zipfile

root=Path(__file__).resolve().parent
repo=root.parent
out=Path(os.environ.get("UNSPOILED_KIT","/workspace/Unspoiled-submission"))
video=out/"Unspoiled.mp4"
captions=out/"Unspoiled.srt"
assert video.is_file() and captions.is_file()
info=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration:stream=codec_name,duration","-of","json",video]))
assert [x["codec_name"] for x in info["streams"]]==['h264','aac','mov_text']
assert abs(float(info["streams"][0]["duration"])-float(info["streams"][1]["duration"]))<.04

def when(s):
    a,b,c,ms=map(int,re.split("[:,]",s))
    return 3600*a+60*b+c+ms*.001

def escape(x):
    return html.escape(str(x),quote=True)

def href(path):
    return escape(path.relative_to(out))

blocks=captions.read_text().strip().split('\n\n')
transcript=[]
previous=0
for i,block in enumerate(blocks):
    seq,stamp,*text=block.splitlines()
    start,end=stamp.split(' --> ')
    assert int(seq)==i+1 and previous<=when(start)<when(end)<float(info["format"]["duration"])+.03
    previous=when(end)
    transcript.append('<p><time>'+escape(start[3:8])+'</time> '+escape(' '.join(text))+'</p>')
vtt=out/'Unspoiled.vtt'
vtt.write_text('WEBVTT\n\n'+re.sub(r'(?<=\d\d:\d\d:\d\d),(?=\d\d\d)', '.',captions.read_text()))
script=out/'Transcript.txt'
script.write_text('\n'.join(block.splitlines()[1][3:8]+'  '+' '.join(block.splitlines()[2:]) for block in blocks)+'\n')
icon=out/'skydive.svg'
shutil.copyfile(repo/'public/skydive.svg',icon)
assets=[video,captions,vtt,script,icon]
for src in (root/'DEV.md',repo/'.local/progressive/observation.m4a',repo/'.local/progressive/feature-listening.m4a'):
    target=out/src.name
    shutil.copyfile(src,target)
    assets.append(target)
evidence=out/'evidence'
evidence.mkdir(exist_ok=True)
draft=(root/'DEV.md').read_text()
inputs=[('DEMO','Public demo video link')]
figures=[]
for image in sorted((root/'evidence').glob('*.png')):
    idx=image.stem[:2]
    tree=image.with_suffix('.txt')
    target=evidence/image.name
    for src in image,tree:
        shutil.copyfile(src,evidence/src.name)
        assets.append(evidence/src.name)
    description=tree.read_text().splitlines()[1]
    alt=re.search(r'!\[(.*?)\]\(REPLACE_'+idx+r'_URL\)',draft)
    if alt:
        inputs.append((idx,'Image '+image.name))
    trace_id=re.search(r'^Trace — ([a-f0-9]{32})$',tree.read_text(),re.MULTILINE)[1]
    hosted='https://chukwuebuka-henry.sentry.io/explore/traces/trace/'+trace_id+'/'
    figures.append('<details><summary>'+idx+' · '+escape(description)+'</summary>'
        '<p><a target="_blank" rel="noreferrer" href="'+hosted+'">Open trace '+idx+' in Sentry</a> (sign-in required) · '
        '<a download href="'+href(target)+'">Download report '+idx+'</a></p>'
        '<img src="'+href(target)+'" alt="'+escape(alt[1] if alt else description)+'"><pre>'+escape(tree.read_text())+'</pre></details>')
assert sorted(k for k,_ in inputs)==sorted(re.findall(r'REPLACE_(\w+)_URL',draft))
fields=''.join('<label>'+escape(label)+'<input required type="url" data-key="'+key+'" autocomplete="off" placeholder="https://"></label>' for key,label in inputs)
document="""<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src 'self' file:; img-src 'self' file:; form-action 'none'">
<link rel="icon" type="image/svg+xml" href="skydive.svg">
<title>Unspoiled · Private review</title>
<style>
:root{color-scheme:dark}body{max-width:900px;margin:auto;padding:22px;background:#1b1b1a;color:#f5f4ef;font:18px/1.55 system-ui}h1{letter-spacing:-.06em;font-size:clamp(48px,8vw,76px);line-height:1;margin:24px 0}h2{margin:1.5em 0 .25em}b,h2{color:#d4e700}a,time{color:#88d0ff}time{font-variant-numeric:tabular-nums;margin-right:10px}video,audio,img,textarea,input{width:100%;box-sizing:border-box}video,img{border-radius:12px}details{margin:12px 0;padding:14px;border:1px solid #666;border-radius:8px}summary,button{font-weight:700;cursor:pointer}pre{overflow:auto;font-size:15px}label{display:block;margin:14px 0}input,textarea,button{padding:12px;border:1px solid #818181;border-radius:8px;font:inherit}textarea{min-height:330px}button{background:#d4e700;color:#151515}*:focus-visible{outline:4px solid #91d0ff;outline-offset:4px}li{margin-bottom:8px}
</style>
<main>
<b>PRIVATE REVIEW &nbsp; / &nbsp; SENTRY AGENT TRACING CHALLENGE</b>
<h1>Unspoiled</h1>
<p>This kit is a private draft. Nothing here publishes a submission. For offline use, extract the ZIP before playing the video.</p>
<p id="download" hidden><a href="Unspoiled-submission.zip" download>Download the complete review kit</a></p>
<video controls playsinline preload="metadata" aria-label="Captioned Unspoiled demo" src="Unspoiled.mp4"><track label="English" kind="captions" src="Unspoiled.vtt" srclang="en" default></video>
<p><a href="Unspoiled.mp4">Video</a> · <a href="Unspoiled.srt">Captions</a> · <a href="Transcript.txt">Transcript</a> · <a href="REPORT.md">Test report</a></p>
<details><summary>Read the walkthrough</summary>"""+''.join(transcript)+"""</details>
<h2>What the agent heard and said</h2>
<h3>His Girl Friday · 43:52 to 44:08</h3>
<p>This is the standard player’s result in a scene with dialogue and movement. We regenerated the voice at the measured time, using the original words. This excerpt leaves out the wait for processing.</p>
<audio controls preload="none" src="feature-listening.m4a" aria-label="Feature film with one automatic description"></audio>
<details><summary>Compare the description with the picture</summary><p>At 5.736 seconds, the agent says “A woman lifts a hand.” She raises her hand near the door. Next the men move to the windows and lean out. The agent misses that change. In the first run, 32.6 seconds of film took 158 seconds to play with waiting enabled.</p></details>
<p><small><a href="https://archive.org/details/HisGirlFriday">His Girl Friday</a>, Columbia Pictures, 1940. US public domain. Short extract with added voice.</small></p>
<h3>Sintel · 1:52 to 2:16</h3>
<p>Listen to a 24-second extract from <em>Sintel</em>. An experimental pass produced just one description. The line was synthesized again from the unedited observation and mixed with the movie.</p>
<audio controls preload="none" src="observation.m4a" aria-label="Bowl scene with the automatic line"></audio>
<p><small>Sintel © 2010 Blender Foundation. CC BY 3.0. Source and adaptation details are in the draft.</small></p>
<h2>Trace evidence</h2><p>These reports show Sentry CLI output. For the safest submission, include matching screenshots from the signed-in Sentry web dashboard as well. Each report has a text version.</p>
<p>Compare the playback deadline <a href="https://chukwuebuka-henry.sentry.io/explore/traces/trace/558d798861f741f99563276524c2fefc/" target="_blank" rel="noreferrer">before the fix</a>, <a href="https://chukwuebuka-henry.sentry.io/explore/traces/trace/c544acb07c824011ab6603dab6bc9f1d/" target="_blank" rel="noreferrer">after the fix</a> and <a href="https://chukwuebuka-henry.sentry.io/explore/traces/trace/9d2f3ab624da465cbdbd7c6f968da0cb/" target="_blank" rel="noreferrer">in the next section</a>. The test report includes the values read back from Sentry.</p>
"""+''.join(figures)+"""
<h2>Before the DEV post</h2>
<ol><li>Check the <a href="README.md">entry checklist</a> for eligibility, rights, original start date and team details. Only one entry counts.</li>
<li>Upload the captioned walkthrough to a host the judges can open. Test it while signed out. A private preview link will fail.</li>
<li>Use the <a href="https://dev.to/challenges/sentry-2026-12-02">official challenge template</a>. Upload each required image to the DEV editor. Insert their public URLs below or edit <a href="DEV.md">the original draft</a> directly.</li>
<li>Preview the post, check tags, credits and links, then publish from your own account when ready. The official deadline is December 28 at 8:59 AM WAT.</li></ol>
<details><summary>Prepare a draft with public links</summary>
<p>Use public HTTPS links only. The fields stay on this page. This helper does not check access or host your files.</p>
<form id="links">"""+fields+"""<button>Insert links into the draft</button></form>
<p role="status" id="feedback"></p></details>
<label for="draft">DEV Markdown</label><textarea id="draft" readonly>"""+escape(draft)+"""</textarea>
<p><button type="button" id="select">Select draft for copying</button></p></main>
<script>
const draft=document.getElementById('draft'),original=draft.value,notice=document.getElementById('feedback')
if(location.protocol!=='file:')document.getElementById('download').hidden=false
document.getElementById('links').addEventListener('submit',event=>{
 event.preventDefault()
 let filled=original
 for(const field of event.target.querySelectorAll('input')){
  const url=new URL(field.value)
  if(url.protocol!=='https:'||url.username||url.password||/^(localhost|127\\.)|\\.preview\\.chatgpt\\.site$|--preview\\.chatgpt\\.site$/i.test(url.hostname)||
     /(^|\\.)sentry\\.io$/i.test(url.hostname)&&url.pathname.includes('/explore/traces/')){
   notice.textContent='Enter a public HTTPS URL without account credentials.';field.focus();return
  }
  filled=filled.replace('REPLACE_'+field.dataset.key+'_URL',()=>url.href.replaceAll('(','%28').replaceAll(')','%29'))
 }
 draft.value=filled
 notice.textContent='Links inserted. Verify access in a signed-out browser before submitting.'
 draft.focus()
})
document.getElementById('select').addEventListener('click',()=>{draft.focus();draft.select()})
</script></html>"""
page=out/'Review.html'
page.write_text(document)
assets.append(page)

# Keep links within the ZIP clickable. Show other files as repository paths
# so the offline copy doesn't ask readers to open nonexistent files.
guides=(root/'README.md',root/'RECORDING.md',repo/'evaluation/progressive/REPORT.md')
included={asset.relative_to(out).as_posix() for asset in assets} | {src.name for src in guides}
def guide_text(src):
    def local_link(match):
        label,path=match.groups()
        if path in included or (path.endswith('/') and any(name.startswith(path) for name in included)):
            return match[0]
        source=(src.parent/path).resolve(strict=True).relative_to(repo)
        return f'{label} (`{source.as_posix()}` in the repository)'
    return re.sub(r'\[([^\]\n]+)\]\(([^:?#\s)]+)\)',local_link,src.read_text())

for src in guides:
    target=out/src.name
    text=guide_text(src)
    if src.name=='REPORT.md' and any((repo/'.local/progressive-gpu').glob('*/unspoiled-results.json')):
        verified=subprocess.check_output(['node','evaluation/progressive/brief.mjs'],cwd=repo,text=True).strip()
        if verified:
            status='GPU status at the last recorded check was **queued for both jobs**.'
            assert status in text
            text=text.replace(status,verified+'\n\n')
    target.write_text(text)
    assets.append(target)
archive=out.parent/(out.name+'.zip')
with zipfile.ZipFile(archive.with_suffix('.tmp'), 'w', compression=zipfile.ZIP_DEFLATED) as writer:
    for asset in assets:
        writer.write(asset,asset.relative_to(out))
with zipfile.ZipFile(archive.with_suffix('.tmp')) as z:
    assert z.testzip() is None and len(z.namelist())==len(assets)
archive.with_suffix('.tmp').replace(archive)
print(len(assets),'verified files in',archive,archive.stat().st_size,'bytes')
