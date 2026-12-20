// node evaluation/next/listen.mjs [output-directory] [--partial] [--structured | --independent | --targeted] [--site]
// Keep the browser page self-contained and offer a flat archive for phones
// whose file viewers disable embedded players. No account or run IDs travel.
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync, readFileSync, writeFileSync, copyFileSync, unlinkSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join, resolve} from 'node:path'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('../../',import.meta.url))
const args=process.argv.slice(2)
const latest=['targeted','independent','structured'].find(name=>args.includes('--'+name))
const site=args.includes('--site')
if(site)assert(latest&&!args.includes('--partial'),'Use a verified complete trial for the site')
const base=resolve(args.find(arg=>!arg.startsWith('--'))||join(root,'..'),latest?'Unspoiled-agent-check':'Unspoiled-GPU-listen')
const read=path=>readFileSync(join(root,path),'utf8')
const dream=['Elephants Dream © copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org','https://archive.org/details/ElephantsDream','2.5']
const sources=[
 ['GPU 1','gpu-short/0',127,dream],
 ['GPU 2','gpu-batch/0',504,['Caminandes 3 – Llamigos © 2016 Blender Foundation, directed by Pablo Vazquez','https://archive.org/details/CaminandesLlamigos','4.0']],
 ['GPU 3','gpu-batch/1',384,['Sprite Fright © 2021 Blender Foundation, produced by Blender Studio, directed by Matthew Luhn and co-directed by Hjalti Hjálmarsson','https://archive.org/details/sprite-fright-2021','4.0']],
 ['Replay 1','next-audio/gain/a',960,['Sintel (2010) © copyright Blender Foundation | durian.blender.org','https://archive.org/details/Sintel','3.0']],
 ['Replay 2','next-audio/gain/b',360,dream]
]
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const none='The agent produced no spoken description. There is no listening track for this run.'
const pending='No result was available for this run when the pack was made.'
const creditsNote='Unspoiled used trimmed, resized excerpts and mixed in synthesized narration with automatic timing, volume changes and pauses. Where a run has no recording, this pack includes no audio from that run. The licenses below cover the original films.'
const prompt='Listen once at a comfortable volume before opening the notes. After each clip, tell the scene in your own words. What happened first and next? What was hard to follow or hear? It’s fine to be unsure.'
const groups=[
 ['GPU runs','These tests use a cloud GPU for visual analysis. The recordings keep the agent’s words exactly as generated.'],
 ['Earlier replays','These use earlier observations and narration. They let you hear the updated audio mix.']
]
const evidenceNote='Each line comes from the unedited mix plan. Times are in playback seconds, including pauses. These are the agent’s claims. They can be wrong or incomplete.'
const files={},proof=[]
const tracks=sources.slice(0,site?3:5).map(([name,dir,frames,[credit,url,version]],i)=>{
 const folder=join(root,'.local',latest&&i<3?'gpu-'+latest+'/'+i:dir)
 const track={name,credit:`${name} · ${credit}\n${url}\nCC BY ${version} · https://creativecommons.org/licenses/by/${version}/`}
 const unavailable=reason=>({...track,reason,evidence:name+'\n'+reason})
 const plan=join(folder,'mix.json')
 if(args.includes('--partial')&&!existsSync(plan))return unavailable(pending)
 const mix=JSON.parse(readFileSync(plan,'utf8'))
 if(site){
  const example=['telephone','llamigos','holdout'][i]
  const verified=JSON.parse(read('evaluation/next/'+latest+'.json')).clips[example]
  const saved=JSON.parse(read('data/sample/gpu/'+example+'/example.json'))
  assert.equal(saved.attempt,latest)
  assert.equal(verified.traces.mix.trace,mix.trace)
  assert.equal(verified.traces.mix.remoteMatched,true)
  assert.deepEqual(saved.traces,Object.values(verified.traces).slice(0,7).map(s=>s.trace))
  for(const c of mix.cues){
   const e=saved.events[c.index]
   assert([e,e?.lead].some(v=>v?.decision==='PROPOSE'&&v.line===c.line&&v.seen<=c.start),
    'An audition must use the unchanged proposal at or after its evidence time')
  }
  proof.push({example,trial:latest,trace:mix.trace,lines:mix.cues.length,
   sha256:mix.cues.length?createHash('sha256').update(readFileSync(join(folder,'agent.m4a'))).digest('hex'):null})
 }
 assert(Array.isArray(mix.cues),name+' has no mix plan')
 assert.equal(mix.origin,'agent_audition',name+' needs a raw audition')
 if(!mix.cues.length)return unavailable(none)
 assert.equal(mix.frames,frames,name+' has the wrong source length')
 const path=join(folder,'agent.m4a')
 const info=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',path]))
 assert.equal(info.streams.length,1)
 assert.equal(info.streams[0].codec_type,'audio')
 assert(Math.abs(Number(info.format.duration)-mix.duration)<.03,name+' duration mismatch')
 // Preserve the original M4A bytes including their public credit comment.
 const metadata=JSON.stringify([info.format.tags,info.streams[0].tags])
 assert(!/private|trace|sentry|kaggle|[a-f\d]{24,}|"title"|\/workspace\//i.test(metadata),name+' needs a metadata review')
 const lines=mix.cues.map(({start,end,line})=>{
  assert(start>=0&&end>start&&end<=mix.duration+.03&&typeof line==='string')
  return `${start.toFixed(2)}–${end.toFixed(2)} s   ${line}`
 })
 const filename=name.replace(' ','-')+'.m4a'
 files[filename]=path
 const src=site?'/sample/gpu/'+filename:'data:audio/mp4;base64,'+readFileSync(path).toString('base64')
 return {...track,filename,duration:mix.duration.toFixed(1),src,evidence:[name,...lines].join('\n')}
})
const evidence=[evidenceNote,...tracks.map(t=>t.evidence)].join('\n\n')
const credits=[creditsNote,...tracks.map(t=>t.credit)].join('\n\n')
const outline=(heading,desc,index)=>[heading,desc,...tracks.slice(index?3:0,index?5:3).map(t=>t.filename||t.name+' · '+t.reason)].join('\n')
const start=['Unspoiled · Listening check',prompt,...groups.map(([title,desc],index)=>outline(title,desc,index)),
 'Write down the track label with each response. Open Evidence.txt and Credits.txt after listening. They reveal the narration and film titles.'].join('\n\n')
const section=([heading,desc],i)=>`
<section class="group" aria-labelledby="section-${i}">
<h2 id="section-${i}">${heading}</h2><p>${desc}</p>
${tracks.slice(i?3:0,i?5:3).map(t=>`
<article>
<h3>${t.name}${t.src?` <span>${t.duration} seconds</span>`:''}</h3>
${t.src?`<button type="button" hidden aria-controls="track-${t.filename}">Play ${t.name}</button>
<audio id="track-${t.filename}" aria-label="${t.name}" controls preload="metadata" src="${t.src}"></audio>
<p role="status" aria-atomic="true"></p>
<a hidden download="${t.filename}">Download ${t.name}</a>`:`<p>${t.reason}</p>`}
</article>`).join('')}
</section>`
const icon=read('public/skydive.svg').replace('<svg ','<svg aria-hidden="true" width="34" height="34" ')
const html=`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; ${site?"script-src 'self'; media-src 'self'":"script-src 'unsafe-inline'; media-src data:"}; base-uri 'none'; form-action 'none'">
<title>Unspoiled · Listening check</title>
<style>
*{box-sizing:border-box}html{color-scheme:dark;background:#1d1d1d;color:#fafafa;font:112.5%/1.5 system-ui,sans-serif}
body{max-width:38rem;margin:auto;padding:clamp(1rem,5vw,2.5rem);overflow-wrap:anywhere}
header,h3{display:flex;align-items:center;gap:.55rem;flex-wrap:wrap}
header{font-size:1.2rem;font-weight:700;letter-spacing:-.04em}
a{display:inline-block;color:#d4e700;padding:.65rem 0}
h1,h2,h3{line-height:1.12;letter-spacing:-.04em;margin:0}
h1{font-size:clamp(2.15rem,7vw,3.5rem);margin-top:1.7rem;text-wrap:balance}
h2{font-size:1.75rem;color:#d4e700}
h3{font-size:1.18rem;justify-content:space-between;margin-bottom:.65rem}
span{font-size:.92rem;letter-spacing:0;color:#d4d4d4;font-weight:450;font-variant-numeric:tabular-nums}
main>p{margin-top:.8rem}section,footer{margin-top:2rem}
section>p,footer{color:#d6d6d6;font-size:1rem}
article{border:1px solid #626262;border-radius:1rem;background:#2a2a2a;padding:1rem;margin:.75rem 0}
article p{margin-bottom:0}
article p:empty{margin:0}
button{font:inherit;font-weight:650;border:2px solid transparent;border-radius:2rem;background:#d4e700;color:#1d1d1d;padding:.55rem 1rem;min-height:48px;cursor:pointer;margin-bottom:.75rem;max-width:100%}
[hidden]{display:none}
audio{display:block;width:100%;min-width:0}
.group+.group h2{color:#7acaff}
details{border-top:1px solid #626262}
details p{white-space:pre-line}
summary{cursor:pointer;padding:.85rem 0;font-weight:650;color:#fff}
:focus-visible,audio:focus-within{outline:3px solid #ffd193;outline-offset:4px}
</style></head>
<body>
<header>${icon}Unspoiled</header>
<main>
<h1>What did you hear?</h1>
<p>${prompt}</p>
${groups.slice(0,site?1:2).map(section).join('')}
</main>
<footer>
<p>Keep your responses in your own notes. ${site?'This page does not record your answers.':'This page sends nothing and works offline.'}</p>
<details><summary>After listening · Narration and timing</summary><p>${escape(evidence)}</p></details>
<details><summary>Film credits and licenses · Reveals titles</summary><p>${escape(credits)}</p></details>
${site?'<a href="/story">Review the scenes in the editor</a>':''}
</footer>
${site?'<script src="/listen-check.js"></script>':'<script>'+read('public/listen-check.js')+'</script>'}
</body></html>`

if(site){
 const directory=join(root,'data/sample/gpu')
 for(const name of ['GPU-1.m4a','GPU-2.m4a','GPU-3.m4a']){
  const target=join(directory,name)
  if(files[name])copyFileSync(files[name],target)
  else if(existsSync(target))unlinkSync(target) // No stale audio for a silent run.
 }
 writeFileSync(join(directory,'listen.html'),html)
 writeFileSync(join(directory,'recordings.json'),JSON.stringify(proof,null,2)+'\n')
 console.log(latest+' · '+Object.keys(files).length+' verified recordings for the editor.')
 process.exit(0)
}

// The ZIP contains only the neutral filenames and three plain-text guides.
const guides={'Start.txt':start,'Credits.txt':credits,'Evidence.txt':evidence}
execFileSync('python3',['-c',`
import json,sys,zipfile
files,guides=json.load(sys.stdin)
with zipfile.ZipFile(sys.argv[1],'w') as archive:
    archive.writestr('Start.txt',guides.pop('Start.txt'))
    for name,path in files.items():
        archive.write(path,name)
    for name,text in guides.items():
        archive.writestr(name,text)
`,base+'.zip'],{input:JSON.stringify([files,guides])})
writeFileSync(base+'.html',html)
console.log(base+' · '+Object.keys(files).length+' listening tracks')
