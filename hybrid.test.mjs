import test from 'node:test'
import assert from 'node:assert/strict'
import {decide} from './agent.mjs'
import {cues} from './policy.mjs'

const cue=cues.find(c=>c.id==='V0')
const images=['start','middle','end']
const draft='A young woman opens a door.'
const narrow='FIRST: Hands resting.\nLAST: Hands out of view.\nACTION: Hands disappear.'
const scene='FIRST: A woman in front of a closed door.\nLAST: A woman beside an open door.\nACTION: She opens the door.'
const fresh='FIRST: A young adult woman in a hall.\nLAST: She faces the opening.\nACTION: She swings the door open.'
async function review(primary,secondary=[],line=draft,seconds=1){
 const tools=[],calls=[]
 const stub=(model,values)=>req=>{
  calls.push({model,...req})
  assert.ok(values.length,'unexpected '+model+' '+req.stage)
  if(req.images){
   assert.doesNotMatch(req.prompt,/opens a door|Peter|Joshua|Hands disappear|hallway/)
   assert.deepEqual(req.images.filter(v=>typeof v==='string'),images)
   if(req.images.length>3)assert.deepEqual(req.images.filter(v=>v.type==='text').map(v=>v.text),['First frame','Middle frame','Last frame'])
  }
  return values.shift()
 }
 const result=await decide({cue,line,seconds,images:()=>images,chat:stub('4B',primary),
  secondOpinion:stub('9B',secondary),runTool:(key,fn)=>{tools.push(key);return fn()}})
 assert.deepEqual(tools,[...result.steps,'safety_check'])
 assert.equal(primary.length+secondary.length,0)
 return {result,calls}
}
test('Hybrid hard limits and positive first reads never spend the secondary model',async()=>{
 for(const [line,seconds,expected] of [['Peter moves.',1,'REDACT'],[draft,4,'SHORTEN'],['She opens',1,'HOLD']]){
  const {result,calls}=await review([],[],line,seconds)
  assert.equal(result.action,expected)
  assert.equal(calls.length,0)
 }
 const {result,calls}=await review(['detail',scene,'YES'])
 assert.equal(result.action,'KEEP')
 assert.deepEqual(calls.map(r=>r.model),['4B','4B','4B'])
})
test('Only a corroborated negative ends a hybrid review after the wide view',async()=>{
 const {result,calls}=await review(['motion',narrow,'NO',scene,'NO','SEQUENCE'],[],'She closes the door.')
 assert.equal(result.action,'REWRITE')
 assert.deepEqual(result.steps,['limits','motion','wide'])
 assert.deepEqual(result.inspections.map(i=>i.verdict),['UNKNOWN','NO'])
 assert.equal(calls.length,6)
})
test('A stationary scene needs detail evidence when movement cannot establish the claim',async()=>{
 for(const opinion of ['YES','NO','UNKNOWN']){
  const primary=['motion',narrow,'NO',scene,'NO','STILL',scene,opinion]
  const {result,calls}=await review(primary,opinion==='YES'?[fresh,'YES','YES']:[fresh,'YES'],'The woman stands in a doorway.')
  assert.equal(result.action,opinion==='YES'?'KEEP':'HOLD')
  assert.equal(result.inspections[1].sequence,'NO')
  assert.equal(result.inspections[1].scope,'STILL')
  assert.equal(calls[5].stage,'scope')
  assert.equal(calls[6].prompt,calls[8].prompt)
  assert.notEqual(calls[6].model,calls[8].model)
  assert.deepEqual(result.steps,['limits','motion','wide','detail','second_opinion'])
 }
 const {result}=await review(['motion',narrow,'NO',scene,'NO','bad scope'])
 assert.equal(result.action,'HOLD')
})
test('The second observer is independent and must verify the event and its qualifiers',async()=>{
 const {result,calls}=await review(['motion',narrow,'NO',scene,'YES'],[fresh,'YES','YES'])
 assert.equal(result.action,'KEEP')
 assert.equal(result.inspections[0].screen,'NO')
 assert.equal(result.inspections[1].event,'YES')
 assert.equal(result.inspections[2].qualifiers,'YES')
 assert.deepEqual(calls.slice(5).map(r=>[r.model,r.stage]),[['9B','second_opinion'],['9B','event'],['9B','qualifiers']])
 for(const req of calls.slice(5)){
  assert.ok(!req.prompt.includes('closed door')&&!req.prompt.includes('Hands resting'))
 }
 assert.ok(calls.at(-1).prompt.includes('swings the door'))
})
test('Unconfirmed directions, disputed actions, partial matches and invalid responses fail closed',async()=>{
 for(const [event,secondary,action] of [
  ['UNKNOWN',[fresh,'UNKNOWN'],'HOLD'],['YES',[fresh,'NO'],'REWRITE'],
  ['YES',[fresh,'YES','NO'],'REWRITE'],['YES',[fresh,'YES','UNKNOWN'],'HOLD'],
  ['NO',[fresh,'YES'],'HOLD'],['YES',[fresh,'YES','KEEP'],'HOLD'],
  ['YES',['bad notes'],'HOLD'],['YES',[fresh,'bad verdict'],'HOLD'],['bad',[],'HOLD']
 ]){
  const {result}=await review(['detail',narrow,'UNKNOWN',scene,event],secondary)
  assert.equal(result.action,action)
 }
 const {result}=await review(['detail',narrow,'NO','invalid'])
 assert.equal(result.action,'HOLD')
 assert.equal(result.reason,'incomplete')
})
test('The editor uses separate endpoints and holds when the secondary is offline',async t=>{
 delete process.env.SENTRY_DSN
 delete process.env.UNSPOILED_AGENT_MODEL
 const {agentReview}=await import('./pipeline.mjs')
 const {flush}=await import('@sentry/node')
 const urls=[],calls=[],answers=['motion',narrow,'UNKNOWN',scene,'YES']
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  urls.push(new URL(url).port)
  const body=JSON.parse(opts.body)
  if(!answers.length)throw new TypeError('Service unavailable')
  assert.match(body.model,/4B/)
  return Response.json({choices:[{message:{content:answers.shift()},finish_reason:'stop'}],
   usage:{prompt_tokens:11,completion_tokens:2,total_tokens:13}})
 })
 const result=await agentReview(cue,draft,1,{images:()=>images,onCall:c=>calls.push(c)})
 assert.deepEqual(urls,['18821','18821','18821','18821','18821','18742'])
 assert.equal(result.action,'HOLD')
 assert.equal(result.reason,'unavailable')
 assert.equal(calls.at(-1).unavailable,true)
 assert.match(calls.at(-1).modelName,/9B/)
 assert.equal(calls.at(-1).role,'secondary')
 await flush(5000)
})
