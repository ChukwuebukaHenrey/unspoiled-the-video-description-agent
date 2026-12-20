import assert from 'node:assert/strict'
import test from 'node:test'
import {selectEvidence} from './voice-choice.mjs'

const ev={time:8,cues:[{start:1,end:2,text:'She opens an umbrella.'},{start:3,end:8.01,text:'The surprise.'}],dialogue:[{start:2,end:3,speaker:'she',text:'It looks wet.'},{start:8,end:10,speaker:'he',text:'The surprise.'}]}
test('the model can only point at eligible evidence, never write a reply or execute an action',async()=>{
 const ask=answer=>selectEvidence({...ev,question:'Which thing does she open?', infer:async({prompt,choices})=>{
  assert.ok(!prompt.includes('surprise'))
  assert.ok(choices.includes('N1')&&choices.includes('D1'))
  assert.ok(!choices.includes('N2'))
  return answer
 }})
 assert.equal((await ask('{"choice":"N1"}')).reply,'She opens an umbrella.')
 for(const value of ['{"choice":"PLAY"}','{"choice":"N2"}','{"choice":"__proto__"}','{"choice":"N1","text":"another claim"}','It is a boat','42','{"choice":"UNKNOWN"}']){
  assert.equal(await ask(value),null)
 }
})
test('semantic help resolves approved read-only capabilities and can safely abstain',async()=>{
 const result=await selectEvidence({...ev,question:'Remind me what this movie is called',item:'bowl',infer:async()=>'{"choice":"TITLE"}'})
 assert.equal(result.source,'app')
 assert.match(result.reply,/fire/i)
 assert.equal(await selectEvidence({...ev,infer:async()=>'{"choice":"UNKNOWN"}',question:'What about his coat?'}),null)
})
test('a model timeout is distinct from missing evidence and does not leak backend errors',async()=>{
 const result=await selectEvidence({...ev,infer:async()=>{throw Error('private offline reason')},question:'What about his coat?'})
 assert.equal(result.outcome,'unavailable')
 assert.equal(result.topic,'evidence_selection')
 assert.match(result.reply,/unavailable|try again/i)
 assert.doesNotMatch(result.reply,/private|offline reason/)
})
