// Package only the licensed excerpts. Reuse the exact bytes from the
// audition and derive the transcript, jumps and durations from its plan.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {time} from '../../public/export.js'
const folder='data/sample/agent/'
const output=process.argv[2]
const moving=process.argv.includes('--movement')
const version=moving?'movement':process.argv.includes('--actions')?'actions':process.argv.includes('--linked')?'linked':'followup'
const tag=version==='followup'?'-agent':'-'+version
const read=p=>fs.readFileSync(p,'utf8')
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex')
const safe=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const clips=[
 ['a','bowl','By the fire','Sintel','af65f4c9b1a694d5dfee3924da46f0aaf14b8e7db9c582725bdfdbf2bdc601df'],
 ['b','telephone','The telephone','Elephants Dream','6e9f3af9179e45914c627a3b18e0d5515e6394bab3bc77d0e72543b75aee53b4']
]
if(moving)clips.push(['c','meadow','In the meadow','Big Buck Bunny','e29a767fd1235bb69cc50914e4c89d4b4aaf030fee6bb037da03741993430655'])
fs.mkdirSync(folder,{recursive:true})
const cards=clips.map(([letter,key,title,film,digest],i)=>{
 const dir='.local/continuity/'+version+'/'+letter+'/'
 const {source,hashes}=JSON.parse(read(dir+'provenance.json'))
 const plan=JSON.parse(read(dir+'mix.json'))
 const {cues,extra,duration}=plan
 const {events}=JSON.parse(read(dir+'final.json'))
 // When the object tracker abstained, offer a jump past a long quiet
 // interval. The generated plan is the only source of jump times.
 const keyAction=cues.find(c=>c.phase==='lead')||cues.find(c=>events[c.index]?.contact)||
  cues.find((c,i)=>i>0&&c.start-cues[i-1].end>=4)
 const jump=keyAction&&keyAction!==cues[0]
  ?'<button type="button" class="jump" data-action-at="'+keyAction.start+'" aria-label="Play from the action, '+title+'"><span>Play from the action</span><span aria-hidden="true">'+time(Math.floor(keyAction.start)).slice(3,8)+'</span></button>':''

 assert.equal(source,digest)
 assert.equal(plan.origin,'agent_audition')
 assert.equal(plan.voice,'heart')
 assert.equal(plan.mode,'adaptive')
 assert.equal(cues.length,JSON.parse(read(dir+'audio.json')).spoken)
 const files=[['.m4a','Mix'],['-voice.m4a','Voice'],['.mp4','Video'],['.vtt','VTT']]
 for(const [suffix] of files){
  const path=dir+'agent'+suffix
  assert.equal(sha(path),hashes[suffix])
  fs.copyFileSync(path,folder+key+suffix)
  if(output)fs.copyFileSync(path,output+'/Unspoiled-'+key+tag+suffix)
 }
 const base='/sample/agent/'+key
 const transcript=cues.map(c=>`<li><button type="button" data-time="${c.start}"><span>${time(Math.floor(c.start)).slice(3,8)}</span>${safe(c.line)}</button></li>`).join('\n')
 return `<section aria-labelledby="${key}">
 <div class="top"><span aria-hidden="true">0${i+1}</span><div><p>${film}</p><h2 id="${key}">${title}</h2></div></div>
 <p class="stats">${duration.toFixed(1)}s · ${cues.length} spoken ${cues.length===1?'line':'lines'} · ${extra?(extra/24).toFixed(1)+'s of pauses':'No added pauses'}</p>
 <audio controls preload="metadata" src="${base}.m4a" aria-label="${title}, film with descriptions"></audio>
 <audio hidden controls preload="metadata" src="${base}-voice.m4a" aria-label="${title}, narration alone"></audio>
 <div class="actions">
  <button role="switch" aria-checked="false" aria-label="Voice only, ${title}">Voice only <b aria-hidden="true">Off</b></button>
  <button data-first="${cues[0].start}" aria-label="Play from first line, ${title}">Play from first line</button>
 </div>
 ${jump}
 <p role="status"></p>
 <details><summary>Read or replay each line</summary><ol>${transcript}</ol></details>
 <div class="save">Download ${files.map(([suffix,label])=>`<a download="Unspoiled-${key}-agent${suffix}" href="${base}${suffix}" aria-label="Download ${label.toLowerCase()}, ${title}">${label}</a>`).join(' ')}</div>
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
 <div class="intro"><h1>Before the edit.</h1><p>${moving?'Three':'Two'} scenes described by the agent using Adaptive timing and the Heart voice. Every line and pause is automatic. You may hear mistakes.</p></div>
 <div class="scenes">
${cards}
 </div>
 <footer><p>Voice only keeps the gaps between lines. Switch it on or off while listening to stay at the same point.</p>
 <p><a href="/listen">Compare the edited version of By the fire</a></p>
 <p>Excerpts from <a href="https://archive.org/details/Sintel">Sintel</a> © 2010 Blender Foundation${moving?', <a href="https://archive.org/details/BigBuckBunny">Big Buck Bunny</a> © 2008 Blender Foundation':''} and <a href="https://archive.org/details/ElephantsDream">Elephants Dream</a> © 2006 Orange Open Movie Project Studio, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>. Unspoiled trimmed and resized the clips and added Kokoro narration and pauses.</p></footer>
</main>
<script src="/agent-listen.js"></script>
</body></html>
`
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
 fs.writeFileSync(output+'/Unspoiled'+tag+'-listener.html',offline)
}
