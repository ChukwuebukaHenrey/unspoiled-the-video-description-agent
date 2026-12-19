import test from 'node:test'
import assert from 'node:assert/strict'
import {wordBudget,draftRequest,previewFilter} from './narration.mjs'
import {corroborate} from './review.mjs'
import {oneAtATime} from './inference-queue.mjs'
import {decide} from './agent.mjs'
const cue={id:'C0',gap:3.5,speech:1.9,project:'private',name:'Hidden',reveal:4,start:1,takes:{}}
test('Budget uses the earlier limit and both drafts see every image without the hidden name',()=>{
 assert.equal(wordBudget(cue),4)
 assert.equal(wordBudget(cue,true),3)
 const images=[{index:1},{index:2},{index:3}]
 for(const retry of [true,false]){
  const request=draftRequest(cue,images,retry)
  assert.deepEqual(request.filter(v=>v.index),images)
  assert.match(request[0].text,new RegExp('at most '+wordBudget(cue,retry)))
  assert.doesNotMatch(JSON.stringify(request),/private|Hidden/)
 }
 assert.match(previewFilter(1.9),/1.7800/)
 assert.throws(()=>previewFilter(NaN))
})
test('Same-witness rewrite needs a separate reading and an explicit match',async()=>{
 const read=()=>({text:'A man holds a cane.',stop:'stop'})
 const text='He holds a cane.'
 for(const answer of ['UNKNOWN','NO','Yesman','']){
  assert.equal(await corroborate(cue,text,read,()=>({text:answer})),false)
 }
 assert.equal(await corroborate(cue,text,()=>{throw Error()},()=>({text:'YES'})),false)
 assert.equal(await corroborate(cue,text,()=>({...read(),stop:'length'}),()=>({text:'YES'})),false)
 assert.equal(await corroborate(cue,'He leans forward on his cane.',read,()=>({text:'YES'})),false)
 assert.equal(await corroborate(cue,text,read,()=>({text:'YES'})),true)
})
test('Inference is serialized across models and a failed call releases the slot',async()=>{
 const enqueue=oneAtATime(),calls=[]
 const first=enqueue(async()=>{calls.push('start');await new Promise(r=>setTimeout(r,10));calls.push('end');throw Error('fail')})
 const second=enqueue(()=>{calls.push('next');return 42})
 await assert.rejects(first,/fail/)
 assert.equal(await second,42)
 assert.deepEqual(calls,['start','end','next'])
})
test('A generic object description cannot settle a disputed handoff direction',async()=>{
 const notes='FIRST: Hands open.\nLAST: A hand holds an object.\nACTION: A hand closes around it.'
 for(const [vote,direction,want] of [['NO','OPPOSITE','REWRITE'],['NO','COMPATIBLE','HOLD'],['NO','UNCLEAR','HOLD'],['NO','invalid','HOLD'],['YES',null,'HOLD'],['UNKNOWN',null,'HOLD']]){
  const primary=['motion',notes,'NO',notes,'NO','SEQUENCE']
  const second=[notes,vote,direction]
  const r=await decide({cue,line:'She grabs a cup.',seconds:1,images:()=>[1,2,3],chat:()=>primary.shift(),
   secondOpinion:req=>{
    if(req.images)assert.doesNotMatch(req.prompt,/cup|grabs/)
    return second.shift()
   }})
  assert.equal(r.action,want)
  assert.equal(r.steps.at(-1),'second_opinion')
  assert.equal(r.inspections[1].objectUnclear,true)
 }
})
import {repeatsNearby} from './public/export.js'
test('Repeated narration in neighboring pauses needs confirmation, even with punctuation changes',()=>{
 const list=[{start:0,gap:2,id:'a'},{start:4,gap:2,id:'b'},{start:14,gap:1.5,id:'c'}]
 const lookup=()=> 'She looks down, then up.'
 assert(repeatsNearby(list,1,'She looks down then up!',lookup))
 assert(repeatsNearby(list,0,'SHE LOOKS DOWN THEN UP.',lookup))
 assert(!repeatsNearby(list,2,'She looks down, then up.',lookup))
 assert(!repeatsNearby(list,1,'She looks up, then down.',lookup))
 assert(!repeatsNearby(list,1,'She looks down then up.',()=>undefined))
})
