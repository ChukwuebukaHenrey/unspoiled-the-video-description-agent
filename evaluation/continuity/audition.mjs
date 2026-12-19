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
  ['Big-Buck-Bunny','Big Buck Bunny (2008), Blender Foundation | https://archive.org/details/BigBuckBunny'],
 af65f4c9b1a694d5dfee3924da46f0aaf14b8e7db9c582725bdfdbf2bdc601df:
  ['Sintel','Sintel (2010), Blender Foundation | https://archive.org/details/Sintel'],
 '6e9f3af9179e45914c627a3b18e0d5515e6394bab3bc77d0e72543b75aee53b4':
  ['Elephants-Dream','Elephants Dream (2006), Orange Open Movie Project Studio | https://archive.org/details/ElephantsDream']
}
const checksum=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')

try{
 for(const dest of process.argv.slice(2)){
  const {id,digest,run}=read(dest+'/input.json')
  const dir='.local/'+id
  const [title,attribution]=credits[digest]
  const out=dest+'/agent'
  const original=read(dir+'/suggestions.json')
  assert.deepEqual(original,read(dest+'/final.json'))
  const credit=attribution+' | CC BY 3.0 | https://creativecommons.org/licenses/by/3.0/ | Trimmed, resized, with unedited automatic audio description and pauses by Unspoiled.'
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
   if(c.pause)assert(!src.speech.some(([a,b])=>a<=c.at/24&&b>=c.at/24))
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
