// Metadata and input checks live here. There are no cue lists, spoken lines,
// trial-specific frame ranges or per-film output preferences in this path.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as S from '@sentry/node'
import '../../pipeline.mjs'
import {read,save,withRun} from '../../story-tools.mjs'
import {auditionAgent} from '../../story-render.mjs'
import {actionBeats} from '../../story-movement.mjs'
import {time} from '../../public/export.js'

const credits={
 e29a767fd1235bb69cc50914e4c89d4b4aaf030fee6bb037da03741993430655:
  ['Big-Buck-Bunny','Big Buck Bunny © copyright 2008, Blender Foundation / www.bigbuckbunny.org | https://archive.org/details/BigBuckBunny','3.0'],
 af65f4c9b1a694d5dfee3924da46f0aaf14b8e7db9c582725bdfdbf2bdc601df:
  ['Sintel','Sintel (2010) © copyright Blender Foundation | durian.blender.org | https://archive.org/details/Sintel','3.0'],
 '6e9f3af9179e45914c627a3b18e0d5515e6394bab3bc77d0e72543b75aee53b4':
  ['Elephants-Dream','Elephants Dream © copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org | https://archive.org/details/ElephantsDream','2.5'],
 '10b05a9d4c8e117e5dcb10295e1c054ac9dfda86bd952a1c134866cb9b030ce2':
  ['Caminandes-3-Llamigos','Caminandes 3 – Llamigos (2016) © Blender Foundation | https://archive.org/details/CaminandesLlamigos','4.0']
}
const checksum=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')

try{
 const delivery=process.argv.includes('--delivery')
 const targets=process.argv.slice(2).filter(arg=>arg!=='--delivery')
 if(delivery&&!targets.length)targets.push('a','b','c','d')
 for(const target of targets){
  const dest=delivery&&/^[abcd]$/.test(target)?'.local/continuity/delivery/'+target:target
  if(delivery)assert(/^\.local\/continuity\/delivery\/[abcd]$/.test(dest),'Choose delivery clip a, b, c or d')
  const {id,digest,run}=read(dest+'/input.json')
  const dir='.local/'+id
  assert(Object.hasOwn(credits,digest),'No licensed excerpt matches this input')
  const [title,attribution,license]=credits[digest]
  const out=dest+'/agent'
  const original=read(dir+'/suggestions.json')
  assert.deepEqual(original,read(dest+'/final.json'))
  const credit=attribution+' | CC BY '+license+' | https://creativecommons.org/licenses/by/'+license+'/ | Trimmed, resized, with unedited automatic audio description and pauses by Unspoiled.'
  const plan=await withRun(run,()=>auditionAgent(dir,out,credit))
  save(dest+'/mix.json',plan)
  const proposed=actionBeats(original.events).filter(e=>e.decision==='PROPOSE')
  const key=e=>e.index+'-'+(e.phase||'main')
  const indices=[...plan.cues,...plan.skipped].map(key)
  assert.deepEqual(indices.sort(),proposed.map(key).sort())
  const src=read(dir+'/source.json')
  let last=0,extra=0
  for(const c of plan.cues){
   const matched=proposed.find(e=>key(e)===key(c))
   assert(matched)
   if(matched.bounded)assert(c.at<Math.round(matched.end*24))
   for(const key of ['line','priority','seen'])assert.equal(c[key],matched[key])
   assert(c.at>=c.seen*24-1e-6&&c.start>=last&&c.end<=plan.duration)
   const hold=(c.holdAt??c.at)/24
   if(c.pause)assert(!src.speech.some(([a,b])=>a<=hold&&b>=hold))
   extra+=c.pause
   last=c.end
  }
  assert.equal(extra,plan.extra)
  if(!plan.cues.length){console.log(title,'no audio selected');continue}
  const vtt=fs.readFileSync(out+'.vtt','utf8')
  const lines=plan.cues.map(c=>time(c.start)+' --> '+time(c.end)+'\n'+c.line.replaceAll('&','&amp;'))
  assert.equal(vtt,'WEBVTT\n\n'+lines.join('\n\n')+'\n')
  const hashes={}
  for(const suffix of ['.mp4','.m4a','-voice.m4a','.vtt'])hashes[suffix]=checksum(out+suffix)
  save(dest+'/provenance.json',{source:digest,events:checksum(dir+'/suggestions.json'),hashes})
  console.log(title,plan.trace,plan.duration,'seconds')
  console.log(vtt)
 }
}finally{await S.flush(10000)}
