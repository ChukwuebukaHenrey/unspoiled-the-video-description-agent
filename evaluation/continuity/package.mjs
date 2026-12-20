// Package only the licensed excerpts. Reuse the exact bytes from the
// audition and derive the transcript, jumps and durations from its plan.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {time} from '../../public/export.js'
const folder='data/sample/agent/'
const output=process.argv.slice(2).find(arg=>!arg.startsWith('--'))
const delivery=process.argv.includes('--delivery')
const rechecks=process.argv.includes('--rechecks')
assert(!rechecks||delivery,'--rechecks requires --delivery')
const moving=delivery||process.argv.includes('--movement')
const version=delivery?'delivery':moving?'movement':process.argv.includes('--actions')?'actions':process.argv.includes('--linked')?'linked':'followup'
const tag=version==='followup'?'-agent':'-'+version
const read=p=>fs.readFileSync(p,'utf8')
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex')
const safe=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const llamigos='10b05a9d4c8e117e5dcb10295e1c054ac9dfda86bd952a1c134866cb9b030ce2'
const clips=[
 ['a','bowl','By the fire','Sintel','af65f4c9b1a694d5dfee3924da46f0aaf14b8e7db9c582725bdfdbf2bdc601df'],
 ['b','telephone','The telephone','Elephants Dream','6e9f3af9179e45914c627a3b18e0d5515e6394bab3bc77d0e72543b75aee53b4']
]
if(moving)clips.push(['c','meadow','In the meadow','Big Buck Bunny','e29a767fd1235bb69cc50914e4c89d4b4aaf030fee6bb037da03741993430655'])
if(delivery)clips.push(['d','llamigos','Llamigos','Caminandes 3',llamigos])
if(rechecks){
 // Only these two trials may be added. A pending or silent retry has no
 // playable files. Never fall back to a different trial or the first pass.
 const trials=[
  ['.local/walkthrough/direction/','short','Short clip replay','Elephants Dream',
   '69bc169276c6d64e39ae8ec47088d35dee16405e220bae3915cb63a9facf0c79','summary.json'],
  ['.local/continuity/follow-proof/','grip','Llamigos replay','Caminandes 3',llamigos,'provenance.json']
 ]
 for(const trial of trials){
  const [dir,key,,,digest,metadata]=trial
  if(!fs.existsSync(dir+metadata)||key==='grip'&&!fs.existsSync(dir+'audio.json')){
   console.log(key,'has no completed recording')
   continue
  }
  const report=JSON.parse(read(dir+metadata))
  assert.equal(report.source,digest,'Unexpected source for '+key)
  if(!JSON.parse(read(dir+'mix.json')).cues.length){
   console.log(key,'has no spoken lines')
   continue
  }
  clips.push(trial)
 }
}
const copies=[]
const cards=clips.map(([location,key,title,film,digest,retryReport],i)=>{
 const dir=retryReport?location:'.local/continuity/'+version+'/'+location+'/'
 const report=JSON.parse(read(dir+(retryReport||'provenance.json')))
 const {source,hashes}=report
 const plan=JSON.parse(read(dir+'mix.json'))
 const {cues,extra,duration}=plan
 const {events}=JSON.parse(read(dir+'final.json'))
 // Present the first-pass assessment separately from the unedited transcript.
 const note=key==='llamigos'?'<p class="warning" id="first-pass"><strong>Inaccurate first pass on a new film.</strong> The agent misidentifies an animal and misses several actions.</p>':
  retryReport?'<p class="retry-note" id="'+key+'-retry"><strong>Unedited retry.</strong> The agent reused observations from an earlier run on this clip.</p>':''
 const noteRef=note?' aria-describedby="'+(retryReport?key+'-retry':'first-pass')+'"':''
 // When the object tracker abstained, offer a jump past a long quiet
 // interval. The generated plan is the only source of jump times.
 const keyAction=cues.find(c=>c.phase==='lead')||cues.find(c=>events[c.index]?.contact)||
  cues.find((c,i)=>i>0&&c.start-cues[i-1].end>=4)
 const actionTime=keyAction&&time(Math.floor(keyAction.start)).slice(3,8)
 const jump=keyAction&&keyAction!==cues[0]
  ?'<button type="button" class="jump" data-action-at="'+keyAction.start+'" aria-label="Play from the action '+actionTime+', '+title+'"'+noteRef+'><span>Play from the action</span> <span>'+actionTime+'</span></button>':''

 assert.equal(source,digest)
 assert.equal(plan.origin,'agent_audition')
 assert.equal(plan.voice,'heart')
 assert.equal(plan.mode,'adaptive')
 assert(cues.length>0,'No automatic recording for '+key)
 if(key==='short'){
  assert.equal(report.edits,0)
  assert.deepEqual(report.cues,cues)
 }
 if(key!=='short'||fs.existsSync(dir+'audio.json')){
  const audio=JSON.parse(read(dir+'audio.json'))
  assert.equal(cues.length,audio.spoken)
  if(retryReport)assert.equal(audio.detectedOverlaps,0)
 }
 if(retryReport){
  if(key==='grip')assert.equal(report.events,sha(dir+'final.json'))
  for(const c of cues){
   const shot=events.find(e=>e.index===c.index)
   const event=c.phase==='lead'?shot.lead:shot
   assert(event?.decision==='PROPOSE'&&!('approved' in event))
   assert.equal(c.line,event.line)
   assert.equal(c.seen,event.seen)
  }
 }
 assert.equal(read(dir+'agent.vtt'),'WEBVTT\n\n'+cues.map(c=>time(c.start)+' --> '+time(c.end)+'\n'+c.line.replaceAll('&','&amp;')).join('\n\n')+'\n')
 const files=[['.m4a','Mix'],['-voice.m4a','Voice'],['.mp4','Video'],['.vtt','VTT']]
 for(const [suffix] of files){
  const path=dir+'agent'+suffix
  assert.equal(sha(path),hashes[suffix])
  // Preserve previously published first-pass files when adding a retry.
  const targets=[folder+key+suffix]
  if(output)targets.push(output+'/Unspoiled-'+key+tag+suffix)
  for(const target of targets){
   if(rechecks&&!retryReport&&fs.existsSync(target))assert.equal(sha(target),hashes[suffix],'First pass changed for '+key)
   else copies.push([path,target])
  }
 }
 const base='/sample/agent/'+key
 const transcript=cues.map(c=>`<li><button type="button" data-time="${c.start}"><span>${time(Math.floor(c.start)).slice(3,8)}</span>${safe(c.line)}</button></li>`).join('\n')
 return `<section aria-labelledby="${key}"${noteRef}>
 <div class="top"><span aria-hidden="true">0${i+1}</span><div><p>${film}</p><h2 id="${key}" tabindex="-1"${noteRef}>${title}</h2></div></div>${note?'\n '+note:''}
 <p class="stats">${duration.toFixed(1)}s · ${cues.length} spoken ${cues.length===1?'line':'lines'} · ${extra?(extra/24).toFixed(1)+'s of pauses':'No added pauses'}</p>
 <button type="button" class="playback" data-playback hidden aria-label="Play from beginning, ${title}"${noteRef}>Play from beginning</button>
 <audio controls preload="metadata" src="${base}.m4a" aria-label="${title}, film with descriptions"${noteRef}></audio>
 <audio hidden controls preload="metadata" src="${base}-voice.m4a" aria-label="${title}, narration alone"${noteRef}></audio>
 <div class="actions">
  <button role="switch" aria-checked="false" aria-label="Voice only, ${title}" aria-describedby="voice-help">Voice only <b aria-hidden="true">Off</b></button>
  <button data-first="${cues[0].start}" aria-label="Play from first line, ${title}"${noteRef}>Play from first line</button>
  <button type="button" data-restart hidden aria-label="Restart from beginning, ${title}"${noteRef}>Restart from beginning</button>
 </div>${jump?'\n '+jump:''}
 <p role="status"></p>
 <details><summary aria-label="Read or replay each line, ${title}">Read or replay each line</summary><ol>${transcript}</ol></details>
 <div class="save">Download ${files.map(([suffix,label])=>`<a download="Unspoiled-${key}${tag}${suffix}" href="${base}${suffix}" aria-label="Download ${label.toLowerCase()}, ${title}">${label}</a>`).join(' ')}</div>
</section>`
}).join('\n')
const html=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Unspoiled · Unedited audio descriptions</title>
<link rel="icon" href="/skydive.svg"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/agent-listen.css">
</head>
<body>
<header><a class="brand" href="/" aria-label="Unspoiled home"><img src="/skydive.svg" alt="" width="40" height="40">Unspoiled</a></header>
<main>
 <div class="intro"><h1>Before the edit.</h1><p>The agent compares frames to spot movement and can pause the film to describe a key action. These recordings are unedited. You may hear mistakes.</p></div>
 <nav aria-label="Skip to a scene">${clips.map(([,key,title])=>`<a href="#${key}">${title}${key==='llamigos'?' (errors)':''}</a>`).join(' ')}</nav>
 <div class="scenes">
${cards}
 </div>
 <footer><p id="voice-help">Voice only keeps the gaps between lines. Switch it on or off while listening to stay at the same point.</p>
 <p><a href="/listen">Compare the edited version of By the fire</a> · <a href="/story">Describe your own clip</a></p>
 <p>Unspoiled trimmed and resized each excerpt and added Kokoro narration using the Heart voice and Adaptive timing.</p>
 <p><a href="https://archive.org/details/Sintel">Sintel</a> (2010) © copyright Blender Foundation | <a href="https://durian.blender.org/">durian.blender.org</a>, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>.</p>
 <p><a href="https://archive.org/details/ElephantsDream">Elephants Dream</a> © copyright 2006, Blender Foundation / Netherlands Media Art Institute / <a href="https://www.elephantsdream.org/">www.elephantsdream.org</a>, <a href="https://creativecommons.org/licenses/by/2.5/">CC BY 2.5</a>.</p>
 ${moving?'<p><a href="https://archive.org/details/BigBuckBunny">Big Buck Bunny</a> © copyright 2008, Blender Foundation / <a href="https://www.bigbuckbunny.org/">www.bigbuckbunny.org</a>, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>.</p>':''}
 ${delivery?'<p><a href="https://archive.org/details/CaminandesLlamigos">Caminandes 3 – Llamigos</a> © 2016 Blender Foundation, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>':''}
 </footer>
</main>
<script src="/agent-listen.js"></script>
</body></html>
`
// Check the complete set before replacing any of the hosted examples.
fs.mkdirSync(folder,{recursive:true})
if(output)fs.mkdirSync(output,{recursive:true})
for(const [path,target] of copies)fs.copyFileSync(path,target)
fs.writeFileSync(folder+'listen.html',html)
if(output){
 const embed=(p,type)=>'data:'+type+';base64,'+fs.readFileSync(p,'base64')
 const css=(read('public/style.css')+read('public/agent-listen.css')).replace('/home/dm-sans.woff2',embed('public/home/dm-sans.woff2','font/woff2'))
 const offline=html.replace(/<link rel="stylesheet".+/,()=>'<style>'+css+'</style>')
  .replace('href="/" aria-label="Unspoiled home"','href="#bowl" aria-label="First scene"')
  .replaceAll('/skydive.svg',embed('public/skydive.svg','image/svg+xml'))
  .replace(/<p><a href="\/listen".*?<\/p>/,'')
  .replace(/\/sample\/agent\/([a-z-]+\.(m4a|mp4|vtt))/g,(_,name,ext)=>embed(folder+name,{m4a:'audio/mp4',mp4:'video/mp4',vtt:'text/vtt'}[ext]))
  .replace('<script src="/agent-listen.js"></script>',()=>'<script>\n'+read('public/agent-listen.js')+'</script>')
 fs.writeFileSync(output+'/Unspoiled'+tag+(rechecks?'-rechecks':'')+'-listener.html',offline)
}
