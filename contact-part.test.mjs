import assert from 'node:assert/strict'
import test from 'node:test'
import {reviewContact} from './story-objects.mjs'
import {describeParticipants} from './story-actions.mjs'
import {inspectMovement,movementTask} from './story-movement.mjs'

function context(){
 const prior={index:0,start:0,end:24,frames:[1,4,12,18,22],observation:{first:'A person stands next to a camera.'}}
 const shot={index:1,start:24,end:120,peak:50,frames:[27,49,70,92,115],observation:{
  first:'A person is holding an object.',last:'Another hand is now gripping the object.',
  action:'A person raises the object, extending it toward the other person.'}}
 const seen=4.792
 const event={index:1,begin:1,end:5,seen,steps:[],decision:'PROPOSE',line:'An unverified draft.'}
 const views=['review','primary'].map((role,i)=>({role,seen,frames:[22,49,70,115],
  facts:i?{state:'LIFT',item:'camera',line:'A person lifts a camera lens toward the viewer.'}:
   {state:'EXTEND',item:'camera lens',line:'A person holds a camera lens out toward the camera.'}}))
 const record={index:1,kind:'extension',initialIssue:'missing_observer',views,
  attempts:[[{facts:null},{facts:null}],views]}
 return {prior,shot,shots:[prior,shot],event,record,source:{},invoke:(_,fn)=>fn(),
  images:f=>f,sample:async()=>{},ask:async()=>null,stop:()=>false}
}

test('A shared moving part survives whole-device disagreement without accepting a lift or any transfer',async()=>{
 for(const reverse of [false,true]){
  const ctx=context()
  if(reverse)ctx.record.views.reverse()
  const original=structuredClone(ctx.record)
  const result=await reviewContact(ctx)
  assert.equal(result.line,'A person holds a camera lens out toward the camera.')
  assert.equal(result.seen,ctx.event.seen)
  assert.equal(result.contact.state,'EXTEND')
  assert.equal(result.contact.item,'lens')
  assert.equal(result.contact.action,undefined)
  assert.deepEqual(movementTask(result,null,ctx.record),{kind:'lift',item:'lens',label:'camera lens'})
  assert.deepEqual(original,ctx.record)
 }
})

test('A destination person, mismatched nouns, competing reports and invalid frame bounds block part recovery',async()=>{
 for(const change of [
  c=>c.record.views[0].facts.line='A person holds a camera lens out toward the woman.',
  c=>c.record.views[1].facts.line='A person lifts a camera case toward the viewer.',
  c=>c.record.views[1].facts.line='A person hands a camera lens to the viewer.',
  c=>c.record.views[1].facts.item='projector',
  c=>c.record.views[1].facts.state='TRANSFER',
  c=>c.record.attempts[0][0].facts={state:'TRANSFER'},
  c=>c.shot.observation.action='A person raises the object, almost extending it toward a visitor.',
  c=>c.shot.observation.last='The other person receives it.',
  c=>c.prior.observation.first='A person stands beside a bag.',
  c=>c.prior.end--,c=>c.record.views[0].frames[1]++,
  c=>c.record.views[1].frames[3]++,c=>c.event.seen=4.5,
  c=>c.source={name:'Lens',reveal:5}
 ]){
  const ctx=context()
  change(ctx)
  const result=await reviewContact(ctx)
  assert.equal(result.decision,'HOLD',String(change))
  assert.equal(movementTask(result,null,ctx.record),undefined)
 }
})

test('A plausible lift needs independent movement agreement even after holder identification',async()=>{
 for(const second of ['LEVEL','UNCLEAR','RAISED']){
  const ctx=context(),calls=[]
  ctx.event=await reviewContact(ctx)
  ctx.ask=async(req,role)=>{
   calls.push({req,role})
   if(req.stage==='identify_participants')return 'HOLDER: PERSON\nRECIPIENT: UNKNOWN\nSTATE: LIFT_EXTEND'
   if(req.stage==='inspect_lift')return 'ACTOR: PERSON\nMOTION: '+(role==='review'?second:'RAISED')
   if(req.stage==='narrate_action')return req.prompt.includes('LIFT_EXTEND')?
    'The person lifts and holds out the camera lens.':'The person holds out the camera lens.'
  }
  ctx.event=await describeParticipants(ctx)
  assert.equal(ctx.event.contact.action,'EXTEND')
  const result=await inspectMovement(ctx)
  const checks=calls.filter(c=>c.req.stage==='inspect_lift')
  assert.deepEqual(checks.map(c=>c.role),['primary','review'])
  assert.ok(checks.every(c=>c.req.prompt.includes('camera lens')))
  assert.equal(result.contact.state,'EXTEND')
  assert.equal(result.contact.action,second==='RAISED'?'LIFT_EXTEND':'EXTEND')
  assert.equal(result.motion.verified,second==='RAISED')
  assert.equal(result.seen,ctx.event.seen)
 }
})
