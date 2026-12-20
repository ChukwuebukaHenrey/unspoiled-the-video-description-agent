import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectPossession} from './story-possession.mjs'
import {buildVisualMemory} from './story-memory.mjs'

const grip='The girl holds a blue object.'
const reach='The girl reaches out and grips one blue object.'
const report='START: EMPTY\nMOTION: REACH\nEND: SPLIT\nLINE: '+reach

function setup(){
 const event={index:2,begin:1,seen:3.75,end:4,decision:'HOLD',reason:'no_movement',steps:[]}
 const shot={index:2,start:24,end:96,frames:[26,38,60,72,90],observation:{
  first:'A woman holds blue cards near a girl.',last:'The girl now holds a card.',
  action:'The girl receives a card from the woman.'}}
 const views=['primary','review'].map((role,i)=>({role,frames:[26,38,60],seen:2.5,
  facts:{item:i?'blue cards':'blue card',state:i?'NONE':'TRANSFER',line:'The girl holds a card.'}}))
 const record={index:2,kind:'exchange',views,attempts:[[],views]}
 const calls=[],samples=[],spans=[]
 const ctx={event,shot,record,source:{},images:(frames,view)=>({frames,view}),
  sample:async frames=>samples.push(frames),
  invoke:async(stage,fn,attrs)=>fn({setAttributes:data=>spans.push({stage,...attrs,...data})}),
  ask:async(request,role)=>{
   calls.push({...request,role})
   return request.stage==='inspect_possession'?grip:report
  }}
 return {ctx,calls,samples,spans}
}

test('Two independent views can add a visible reach, without inferring a handover or changing the clock',async()=>{
 const {ctx,calls,samples,spans}=setup()
 const result=await inspectPossession(ctx)
 assert.equal(result.line,reach)
 assert.equal(result.seen,ctx.event.seen)
 assert.equal(result.reason,'verified_reach')
 assert.ok(result.bounded&&!result.contact&&result.approved===undefined)
 assert.deepEqual(samples,[[26,32,38,60]])
 assert.deepEqual(result.motion,{kind:'reach',frames:samples[0],verified:true})
 assert.deepEqual(calls.map(c=>[c.stage,c.role]),[
  ['inspect_possession','primary'],['inspect_possession','review'],
  ['inspect_reach','primary'],['inspect_reach','review']])
 for(const call of calls.slice(2)){
  assert.deepEqual(call.images,{frames:samples[0],view:undefined})
  assert.doesNotMatch(call.prompt+call.responseGrammar,/girl|blue|card|woman/i)
 }
 assert.equal(spans.at(-1)['story.verified'],true)
 assert.doesNotMatch(JSON.stringify(spans),/girl|blue|card|woman/i)
 assert.deepEqual(buildVisualMemory([result]).timeline,[{
  index:2,seen:3.75,phase:'main',action:'HOLD',status:'observed',holder:'girl',actor:'girl',item:'blue object'}])
})

test('Unrelated items, inconsistent roles and unavailable or out-of-window frames buy no further calls',async()=>{
 for(const change of [
  c=>c.record.views[1].facts.item='blue card',
  c=>c.shot.observation.first='A woman holds blue paper.',
  c=>c.shot.observation.first='A girl holds blue cards.',
  c=>c.shot.observation.action='The woman receives the card from the girl.',
  c=>c.shot.observation.action='The girl takes the card from the boy.',
  c=>c.shot.observation.action='The girl takes a green card from the woman.',
  c=>c.shot.observation.action='The girl takes another card from the woman.',
  c=>c.shot.frames[0]=23,c=>c.event.seen=3,c=>c.event.begin=1.5,
  c=>c.shot.frames[3]=97,
  c=>c.record.views[1].frames[0]++,c=>delete c.sample
 ]){
  const {ctx,calls,samples}=setup()
  change(ctx)
  const result=await inspectPossession(ctx)
  assert.equal(result.line,grip)
  assert.equal(calls.length,2)
  assert.deepEqual(samples,[])
 }
})

test('Shared contact, stillness, pre-existing ownership and conflicting descriptions retain the verified grip',async()=>{
 for(const wrong of [report.replace('SPLIT','SHARED'),report.replace('SPLIT','ALL'),
  report.replace('REACH','STILL'),report.replace('REACH','UNCLEAR'),report.replace('EMPTY','HELD'),
  report.replace('girl','woman'),report.replace('blue','pink'),report.replace('grips','receives'),
  report+' She keeps it.','HOLD',null]){
  const {ctx,spans}=setup()
  const ask=ctx.ask
  ctx.ask=(req,role)=>req.stage==='inspect_reach'&&role==='review'?wrong:ask(req,role)
  const result=await inspectPossession(ctx)
  assert.equal(result.reason,'verified_possession')
  assert.equal(result.line,grip)
  assert.ok(!result.motion&&!result.contact)
  assert.equal(spans.at(-1)['story.verified'],false)
 }
})

test('A protected word, missing images, or one failed read keeps the fallback and saves the second call',async()=>{
 for(const change of [
  c=>c.source={name:'One',reveal:5},
  c=>c.sample=async()=>{throw Error('Video unavailable')},
  c=>c.images=(frames,view)=>{if(!view)throw Error('Missing frame');return frames},
  c=>{const ask=c.ask;c.ask=(req,role)=>req.stage==='inspect_reach'?'HOLD':ask(req,role)},
  c=>{const ask=c.ask;c.ask=(req,role)=>{if(req.stage==='inspect_reach')throw Error('Offline');return ask(req,role)}}
 ]){
  const {ctx,calls,spans}=setup()
  change(ctx)
  const result=await inspectPossession(ctx)
  assert.equal(result.line,grip)
  assert.ok(calls.length<=3)
  assert.equal(spans.at(-1)['story.verified'],false)
 }
})

test('A disputed endpoint never triggers a reach and cancellation during sampling propagates',async()=>{
 const {ctx,samples}=setup()
 ctx.ask=async(_,role)=>role==='primary'?grip:'HOLD'
 assert.equal((await inspectPossession(ctx)).decision,'HOLD')
 assert.deepEqual(samples,[])
 const fresh=setup()
 fresh.ctx.stop=()=>fresh.samples.length>0
 await assert.rejects(inspectPossession(fresh.ctx),/Stopped/)
 assert.equal(fresh.calls.length,2)
})

function liftDispute(){
 const c=setup()
 const {shot,event,record}=c.ctx
 event.reason='different_state'
 shot.observation={
  first:'A woman stands near the girl, offering blue cards.',
  last:'The woman steps back, the girl now holds cards in her hand, both looking away.',
  action:'The woman turns, the girl receives cards.'}
 record.views[0].facts={state:'TRANSFER',other:'girl',item:'blue card',
  line:'A woman holds out a blue card and the girl takes it.'}
 record.views[1].facts={state:'LIFT',other:'girl',item:'blue cards',
  line:'The girl lifts a blue card from a stack.'}
 return c
}

test('A disputed lift and receipt open a grip check without settling the source of the item',async()=>{
 for(const reverse of [false,true]){
  const {ctx,calls}=liftDispute()
  if(reverse)ctx.record.views.reverse()
  const result=await inspectPossession(ctx)
  assert.equal(result.line,reach)
  assert.equal(result.fact.action,'HOLD')
  assert.equal(result.contact,undefined)
  assert.equal(result.seen,ctx.event.seen)
  assert.equal(calls.length,4)
  assert.equal(buildVisualMemory([result]).timeline[0].action,'HOLD')
  for(const request of calls)assert.doesNotMatch(request.prompt,/girl|stack|woman|blue|card/i)
 }
})

test('Actor, action, item, shared contact and timing conflicts block the disputed lift path',async()=>{
 for(const change of [
  c=>c.record.views[0].facts.other='woman',
  c=>c.record.views[1].facts.line='The woman lifts a blue card near a girl.',
  c=>c.record.views[0].facts.line='A woman offers a blue card and the girl takes a pen.',
  c=>c.record.views[1].facts.line='The girl lifts a yellow card.',
  c=>c.record.views[1].facts.state='SHARE',
  c=>c.shot.observation.action='The girl steps back, the woman receives cards.',
  c=>c.shot.observation.first='A woman faces the girl near blue cards.',
  c=>c.shot.observation.last='The girl holds cards, both gripping them.',
  c=>c.shot.observation.last='The girl holds cards, both sharing them.',
  c=>c.shot.observation.last='The woman holds cards in her hand.',
  c=>c.shot.observation.last='The girl possibly holds cards in her hand.',
  c=>c.event.seen=3,c=>c.record.views[0].frames[0]++
 ]){
  const {ctx,calls}=liftDispute()
  change(ctx)
  assert.equal(await inspectPossession(ctx),ctx.event,String(change))
  assert.equal(calls.length,0)
 }
})

test('Disagreement on grip keeps the hold. A later abstention can preserve only the independent grip.',async()=>{
 for(const stage of ['inspect_possession','inspect_reach']){
  const {ctx,calls}=liftDispute(),ask=ctx.ask
  ctx.ask=(request,role)=>role==='review'&&request.stage===stage?'HOLD':ask(request,role)
  const result=await inspectPossession(ctx)
  assert.equal(result.contact,undefined)
  assert.equal(result.motion,undefined)
  assert.equal(result.line,stage==='inspect_possession'?undefined:grip)
  assert.equal(calls.length,stage==='inspect_possession'?1:3)
 }
})
