import test from 'node:test'
import assert from 'node:assert/strict'
import {eligible} from './context-review.mjs'
import {review} from './review.mjs'
import fs from 'node:fs'
import {after} from 'node:test'
// No visual inference here. The fake stage supplies every observation.
fs.mkdirSync('.local',{recursive:true})
const dir=fs.mkdtempSync('.local/context-review-')
after(()=>fs.rmSync(dir,{recursive:true,force:true}))
const cue={id:'C0',project:dir.split('/').pop()}
for(const index of [0,1,2])fs.writeFileSync(dir+'/C0-'+index+'.jpg','test frame '+index)
function fake(verdicts){
 const calls=[]
 return {calls,stage:async name=>{
  calls.push(name)
  const answer=verdicts.shift()
  if(answer instanceof Error)throw answer
  return typeof answer==='string'?{text:answer,stop:'stop'}:answer
 }}
}
const still='FIRST: stationary\nLAST: stationary\nACTION: motionless'
test('restrict retries to short single claims',()=>{
 assert(eligible('A person looks down.'))
 for(const line of ['','He falls, stumbles.','A man stands and walks.','One. Two.','He waves while running.','This line has more than nine words in its single sentence.'])assert(!eligible(line))
})
test('existing positive and compound conflict do not trigger a wide call',async()=>{
 for(const [line,verdict] of [['She looks down.','YES'],['She smiles and runs.','NO']]){
  const {calls,stage}=fake([still,verdict])
  await review(cue,line,stage)
  assert.deepEqual(calls,['observe','compare'])
 }
})
test('retry uses only affirmative, complete wider evidence',async()=>{
 for(const [broad,answer,expected] of [['She looks down.','YES',true],['Different scene','NO',false],['Text','UNKNOWN',false],['','YES',false],[{text:'She looks',stop:'length'},'YES',false],[Error('offline'),'YES',false]]){
  const {stage}=fake([still,'NO',broad,answer])
  const r=await review(cue,'She looks down.',stage)
  assert.equal(r.status==='supported',expected)
  assert.equal(r.suggestion,null)
 }
})
test('object use and lateral direction cannot be cleared by the wider pass',()=>{
 for(const s of ['A man raises a bottle.','She holds a pen.','The horse faces right.','He sits down.','She smokes a pipe.','People climb a ladder.'])assert(!eligible(s),s)
})
test('identical endpoints require separate evidence for inferred interactions',async()=>{
 for(const answer of ['YES','NO','UNKNOWN']){
  const {stage,calls}=fake([still,'YES',answer])
  const r=await review(cue,'She holds an umbrella.',stage)
  assert.equal(r.status==='supported',answer==='YES')
  assert.deepEqual(calls,['observe','compare','ground'])
 }
})
