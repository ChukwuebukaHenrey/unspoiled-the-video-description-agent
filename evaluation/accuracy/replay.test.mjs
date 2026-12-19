// Replay historical observations through the current decision logic, offline.
// New upload observation prompts require live tests, see evaluation/transfer.
// These fixtures evaluate flagging only. Stop before requesting replacement text.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {eligible} from '../../context-review.mjs'
import {review} from '../../review.mjs'
import {cues} from '../../policy.mjs'
import {createHash} from 'node:crypto'
import {frames} from '../../visual.mjs'
for(const film of ['charade','train','stress','fresh']){
 test(film+' decisions match the application',async()=>{
  const rows=fs.readFileSync(new URL(film+'.jsonl',import.meta.url),'utf8').trim().split('\n').map(JSON.parse)
  assert.equal(rows.length,film==='train'?24:film==='stress'?6:film==='fresh'?8:17)
  // Use a disposable upload, never the demo or user's project files.
  fs.mkdirSync('.local',{recursive:true})
  const tmp=fs.mkdtempSync('.local/verification-')
  try{
   for(const r of rows){
    const cue=r.id.startsWith('V')?cues.find(c=>c.id===r.id):{project:tmp.split('/').pop(),id:'C'+r.id.slice(1)}
    if(cue.project){
     for(let i=0;i<3;i++){
      const filename=r.id.slice(1)+'-'+i+'.jpg'
      fs.copyFileSync(new URL('frames/'+filename,import.meta.url),tmp+'/C'+filename)
     }
    }
    assert.equal(createHash('sha256').update(JSON.stringify(frames(cue))).digest('hex'),r.digest)
    const calls=[['observe',r.notes],['compare',r.first]]
    if(r.confirmation)calls.push(['ground',r.confirmation])
    if(eligible(r.line)&&r.broad)calls.push(['wide',r.broad])
    if(eligible(r.line)&&r.second)calls.push(['compare',r.second])
    const stages=[]
    const result=await review(cue,r.line,async name=>{
     if(name==='repair'||name==='pose')return {stop:'length',text:''}
     stages.push(name)
     return calls[stages.length-1][1]
    })
    assert.deepEqual(stages,calls.map(x=>x[0]))
    assert.equal(result.status,r.candidate,r.line)
    assert.equal(!!result.contextMatch,r.baseline!==r.candidate&&r.candidate==='supported',r.line)
   }
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
 })
}
