// Test an alternate tool decision on the exact failed browser upload. Never
// overwrite the original project, change a line or check an approval box.
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {flush} from '@sentry/node'
import '../../../pipeline.mjs'
import {read,save,withRun} from '../../../story-tools.mjs'
import {reviewStory} from '../../../story-review.mjs'
import {finalizeStory} from '../../../story-final.mjs'
import {auditionAgent} from '../../../story-render.mjs'

const original='.local/walkthrough'
const id=fs.readFileSync(original+'/project.private','utf8').trim()
assert(/^[a-f0-9]{32}$/.test(id))
const hash=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex')
assert.equal(hash(original+'/Elephants-Dream.mp4'),'69bc169276c6d64e39ae8ec47088d35dee16405e220bae3915cb63a9facf0c79')
const from='.local/'+id
const old=read(from+'/suggestions.json')
assert(old.events.every(e=>e.decision==='HOLD'&&!e.line))
const trial=process.argv[2]||'retry'
assert(/^[a-z0-9-]+$/.test(trial))
const root=original+'/'+trial
fs.mkdirSync(root,{mode:0o700})
const newID=randomBytes(16).toString('hex'),dir='.local/'+newID
fs.mkdirSync(dir,{mode:0o700})
for(const name of fs.readdirSync(from)){
 if(!/^(?:source\.json|survey\.json|film\.mp4|(?:detail|frame)-\d+\.jpg|observation-[a-f0-9]{64}\.json)$/.test(name))continue
 assert(fs.lstatSync(from+'/'+name).isFile())
 fs.copyFileSync(from+'/'+name,dir+'/'+name,fs.constants.COPYFILE_EXCL)
}
// Optionally reuse exact visual requests from the first recorded retry.
// Only the same clip and the same model/request hash may hit this cache.
if(trial!=='retry'){
 const previous=read(original+'/retry/input.json')
 assert(/^[a-f0-9]{32}$/.test(previous.id))
 const cache='.local/'+previous.id
 assert.equal(hash(cache+'/film.mp4'),hash(dir+'/film.mp4'))
 for(const name of fs.readdirSync(cache)){
  if(!/^observation-[a-f0-9]{64}\.json$/.test(name)||fs.existsSync(dir+'/'+name))continue
  assert(fs.lstatSync(cache+'/'+name).isFile())
  fs.copyFileSync(cache+'/'+name,dir+'/'+name,fs.constants.COPYFILE_EXCL)
 }
}
const survey=read(dir+'/survey.json'),drafts=read(from+'/proposals.json'),contacts=read(from+'/disputes.json')
const run=randomUUID()
save(root+'/input.json',{id:newID,run})
const credit='Elephants Dream © copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org | https://archive.org/details/ElephantsDream | CC BY 2.5 https://creativecommons.org/licenses/by/2.5/ | Trimmed, resized, with automatic narration and pauses by Unspoiled.'
try{
 await withRun(run,async()=>{
  const checked=await reviewStory(dir,survey,drafts,{contacts})
  const final=await finalizeStory(dir,survey,drafts,checked)
  save(root+'/review.json',checked)
  save(root+'/final.json',final)
  const plan=await auditionAgent(dir,root+'/agent',credit)
  save(root+'/mix.json',plan)
  const report={
   baseline:old.review,source:hash(original+'/Elephants-Dream.mp4'),
   reused:['source','survey','contacts','director','disputes'],
   traces:{review:checked.trace,final:final.trace,mix:plan.trace},
   decisions:final.events.map(({index,steps,decision,reason,line,seen})=>({index,steps,decision,reason,line,seen})),
   cues:plan.cues,skipped:plan.skipped,edits:0
  }
  if(plan.cues.length){
   report.hashes=Object.fromEntries(['.m4a','-voice.m4a','.mp4','.vtt'].map(ext=>[ext,hash(root+'/agent'+ext)]))
   for(const c of plan.cues){
    const e=final.events[c.index]
    assert.equal(e.line,c.line)
    assert.equal(e.approved,undefined)
    assert(c.at/24>=e.seen)
   }
  }
  save(root+'/summary.json',report)
  console.log(report)
 })
}finally{await flush(10000)}
