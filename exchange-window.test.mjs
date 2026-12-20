import assert from 'node:assert/strict'
import test from 'node:test'
import {inspectExchange} from './story-possession.mjs'

const give='The woman hands one key to the boy.'
const take='The boy takes a key from the woman.'
const report=line=>'GIVER: woman\nRECIPIENT: boy\nITEM: key\nMIDDLE: CONTACT\nEND: ONE\nLINE: '+line

function setup(){
 const event={index:2,begin:1,end:5,seen:4.875,decision:'PROPOSE',priority:'detail',
  line:'A woman bends down.',reason:'second_view',steps:['compare_draft_to_film']}
 const shot={index:2,start:24,end:120,frames:[26,48,72,94,117],observation:{
  first:'A woman holds brass keys near a boy.',last:'Keys now on the ground.',
  action:'The woman bends and keys are dropped.'}}
 const calls=[],samples=[],spans=[]
 const ctx={event,shot,source:{name:'Lucinda',title:'Steel Door',reveal:4},images:f=>[...f],
  sample:async frames=>samples.push(frames),
  ask:async(request,role)=>{
   calls.push({...request,role})
   return report(role==='primary'?give:take)
  },
  invoke:(name,fn,fields)=>{
   const span={name,...fields}
   spans.push(span)
   return fn({setAttributes:attrs=>Object.assign(span,attrs)})
  }}
 return {ctx,calls,samples,spans}
}

test('An early exchange needs two matching visual accounts and keeps a model sentence unchanged',async()=>{
 const {ctx,calls,samples,spans}=setup(),before=structuredClone(ctx.event)
 const result=await inspectExchange(ctx)
 assert.deepEqual(ctx.event,before)
 assert.deepEqual(samples,[[24,40,56,72]])
 assert.deepEqual(calls.map(c=>[c.stage,c.role]),[['inspect_exchange','primary'],['inspect_exchange','review']])
 for(const call of calls){
  assert.deepEqual(call.images,samples[0])
  assert.doesNotMatch(JSON.stringify(call),/woman|\bboy\b|\bkeys?\b|brass|Lucinda|Steel Door|bends/i)
 }
 assert.deepEqual(spans,[{name:'inspect_exchange','story.shot':2,'story.verified':true}])
 assert.equal(result.line,take)
 assert.equal(result.seen,3)
 assert.equal(result.reason,'verified_fact')
 assert.equal(result.decision,'PROPOSE')
 assert.equal(result.priority,'main')
 assert.ok(result.bounded)
 assert.equal(result.approved,undefined)
 assert.deepEqual(result.fact,{action:'TRANSFER',status:'observed',actor:'woman',recipient:'boy',
  item:'key',verified:true,frames:samples[0]})
 assert.equal(await inspectExchange({...ctx,event:result}),result)
 assert.equal(calls.length,2)
})

test('Plural normalization only permits a singular item witnessed in both reads',async()=>{
 const {ctx}=setup()
 ctx.shot.observation={first:'Woman carries cherries beside boy.',last:'Cherries fell to the floor.'}
 ctx.ask=async()=>report(give).replaceAll('key','cherry')
 assert.equal((await inspectExchange(ctx)).fact.item,'cherry')
 ctx.ask=async()=>report(give).replaceAll('key','cherries')
 assert.equal(await inspectExchange(ctx),ctx.event)
})

test('An unverified component or a bad sentence cannot replace the draft',async()=>{
 const full=report(take)
 for(const bad of [
  null,'HOLD',full+'\nLINE: '+give,full.replace('CONTACT','REACH'),full.replace('CONTACT','UNCLEAR'),
  ...['SHARED','DROPPED','ALL','SAME','UNCLEAR'].map(end=>full.replace('END: ONE','END: '+end)),
  full.replace('woman','man'),full.replace('boy','girl'),full.replace('key','card'),
  report('The woman takes a key from the boy.'),report('The boy takes two keys from the woman.'),
  report('The boy takes a knife from the woman.'),report('The boy takes a key from the woman and runs.')
 ]){
  const {ctx,spans}=setup()
  ctx.ask=async(_,role)=>role==='primary'?report(give):bad
  assert.equal(await inspectExchange(ctx),ctx.event,String(bad))
  assert.equal(spans[0]['story.verified'],false)
 }
})

test('A later reveal cannot authorize an earlier line and agreement on invented roles cannot ground them',async()=>{
 for(const change of [
  c=>c.source={name:'Boy',reveal:3.01},
  c=>c.ask=async()=>report(give).replaceAll('boy','man'),
  c=>c.ask=async()=>report(give).replaceAll('key','coin'),
  c=>c.ask=async()=>report(give).replaceAll('woman','girl')
 ]){
  const {ctx}=setup()
  change(ctx)
  assert.equal(await inspectExchange(ctx),ctx.event)
 }
})

test('No relevant loss, separate evidence paths, decisions, approvals and invalid times bypass sampling',async()=>{
 for(const change of [
  c=>c.record={},c=>c.event.fact={},c=>c.event.lead={},c=>c.event.contact={},
  c=>c.event.approved=false,c=>c.event.approved=true,c=>c.event.decision='HOLD',
  c=>c.event.reason='reviewer_edit',c=>c.event.reason='recovered',c=>c.event.seen=2.999,
  c=>c.event.seen=5,c=>c.event.begin=2,c=>c.shot.index++,c=>c.shot.start=-1,
  c=>c.shot.observation.first='A woman holds one key near a boy.',
  c=>c.shot.observation.first='A woman holds keys near a woman.',
  c=>c.shot.observation.first='A woman might hold keys near a boy.',
  c=>c.shot.observation.first='A woman holds keys.',
  c=>Object.assign(c.shot.observation,{last:'Keys still visible.',action:'The woman drops a pen.'})
 ]){
  const {ctx,calls,samples}=setup()
  change(ctx)
  assert.equal(await inspectExchange(ctx),ctx.event)
  assert.deepEqual([calls,samples],[[],[]])
 }
})

test('Sampling failure, missing views and model errors retain the original while cancellation propagates',async()=>{
 for(const key of ['sample','images','ask']){
  const {ctx}=setup()
  ctx[key]=()=>{throw Error('Unavailable')}
  assert.equal(await inspectExchange(ctx),ctx.event)
 }
 for(const limit of [0,1,2]){
  const {ctx,calls}=setup()
  ctx.stop=()=>calls.length>=limit
  await assert.rejects(inspectExchange(ctx),/Stopped/)
  assert.equal(calls.length,limit)
 }
})
