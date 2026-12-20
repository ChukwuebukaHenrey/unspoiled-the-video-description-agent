import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectDeparture,inspectTrajectory} from './story-facts.mjs'
import {needsIndependent} from './story-review.mjs'
import {buildVisualMemory} from './story-memory.mjs'

const view=(item='moth',first='HAND',last='FLYING')=>'ITEM: '+item+'\nFIRST: '+first+'\nLAST: '+last
const line='The moth flies from the hand.'
function setup(readings=[view(),view()],words=line){
 const shot={index:0,start:0,end:96,frames:[3,20,45,72,92],observation:{
  first:'A moth rests on a hand.',last:'The moth is airborne.',action:'A moth takes flight.'}}
 const event={index:0,begin:0,end:4,seen:3.834,steps:['compare_draft_to_film'],decision:'PROPOSE',
  line:'The child releases the moth.',priority:'detail',reason:'second_view'}
 const calls=[],samples=[]
 const ctx={event,shot,source:{name:'Nell',reveal:4},stop:()=>false,
  invoke:(_,fn)=>fn(),sample:f=>samples.push(f),images:f=>f,
  ask:async(req,role)=>{
   calls.push({req,role})
   return req.stage==='describe_trajectory'?words:readings.shift()
  }}
 return {ctx,calls,samples}
}

test('The extra unprompted view is reserved for consequential changes',()=>{
 for(const line of ['She bends her knees.','A man sits down.','She turns her head toward a window.','The child raises an arm.'])
  assert.equal(needsIndependent(line),false)
 for(const line of ['A person picks up a bag.','He removes the gloves.','She takes the key.','A shape disappears.',
   'She releases the balloon.','A delivery van emerges from a tunnel.','A clerk exchanges boxes.'])
  assert.equal(needsIndependent(line),true)
})
test('A late departure needs two independent observations and a faithful line',async()=>{
 const {ctx,calls,samples}=setup()
 const event=await inspectDeparture(ctx)
 assert.equal(event.line,line)
 assert.equal(event.seen,ctx.event.seen)
 assert.equal(event.fact.action,'DEPART')
 assert.equal(event.approved,undefined)
 assert.equal(event.bounded,true)
 assert.deepEqual(samples,[[72,82,92]])
 assert.deepEqual(calls.map(c=>c.role),['primary','review','primary'])
 for(const {req} of calls.slice(0,2)){
  assert.doesNotMatch(req.prompt,/moth|child|Nell|release/i)
  assert.deepEqual(req.images,samples[0])
 }
 assert.equal(await inspectTrajectory({...ctx,event}),event)
 assert.equal(buildVisualMemory([event]).timeline[0].action,'DEPART')
})
test('A fall, occlusion or noun conflict cannot become flight',async()=>{
 for(const second of [null,'KEEP',view('wasp'),view('moth','SURFACE'),view('moth','HAND','ABSENT'),
  view('moth','HAND','FALLING'),view('moth','HAND','UNCLEAR')]){
  const {ctx,calls}=setup([view(),second])
  const event=await inspectDeparture(ctx)
  assert.equal(event.fact,undefined)
  assert.equal(calls.length,2)
  assert.equal(needsIndependent(event.line),true)
 }
 const {ctx}=setup([view('kite'),view('kite')],'The kite flies from the hand.')
 assert.equal((await inspectDeparture(ctx)).fact,undefined)
})
test('Unseen, disallowed or speculative content cannot acquire verified status',async()=>{
 for(const words of [null,'The moth flies to its home.','The moth flies from the hand of Nell.','HOLD']){
  const {ctx}=setup(undefined,words)
  assert.equal((await inspectDeparture(ctx)).fact,undefined)
 }
 for(const edit of [({event})=>{event.seen=3},({event})=>{event.approved=true},
   ({shot})=>{shot.frames[4]=shot.end},({shot})=>{shot.observation.action='The moth might take flight.'},
   ({shot})=>{shot.observation.last='The moth is still.'},({source})=>{source.name='moth'}]){
  const {ctx,samples}=setup()
  edit(ctx)
  assert.equal(await inspectDeparture(ctx),ctx.event)
  assert.deepEqual(samples,[])
 }
})
test('A stop during the endpoint read cannot publish a suggestion',async()=>{
 const {ctx,calls}=setup()
 ctx.stop=()=>calls.length>0
 await assert.rejects(()=>inspectDeparture(ctx),/Stopped/)
 assert.equal(calls.length,1)
})
test('A verified exchange updates memory only after a supported release',()=>{
 const event={index:0,begin:0,end:5,seen:2.5,decision:'PROPOSE',reason:'verified_fact',priority:'main',
  steps:['inspect_exchange'],line:'The boy takes a key from the woman.',
  fact:{action:'TRANSFER',actor:'woman',recipient:'boy',item:'key',frames:[0,20,40,60],verified:true,status:'observed'}}
 const first=e=>buildVisualMemory([e]).timeline[0]
 assert.equal(first(event).holder,'boy')
 for(const mod of [{steps:[]},{line:'The woman takes a key from the boy.'},{seen:2},{line:'The boy reaches for a key.'}])
  assert.equal(first({...event,...mod}).holder,undefined)
})
