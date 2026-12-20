import test from 'node:test'
import assert from 'node:assert/strict'
import {contactKind,contactFrames} from './story-contact.mjs'
import {reviewContact} from './story-objects.mjs'
import {inspectMovement,movementTask} from './story-movement.mjs'

const notes={
 first:'A worker stands holding a green parcel near another worker.',
 last:'Worker extends parcel toward a colleague, who now holds the parcel.',
 action:'The worker raises the parcel, extending it toward the colleague.'
}
const scene=observation=>({index:0,start:0,end:96,peak:47,frames:[2,21,47,68,90],observation})
const kind=overrides=>contactKind(scene({...notes,...overrides}))

test('A raised prop followed by an outward movement triggers two views through the final pose',()=>{
 assert.equal(kind({}), 'extension')
 assert.equal(kind({last:'The other worker watches.'}),'extension')
 assert.equal(kind({action:'Worker lifts parcel.'}),'extension')
 assert.equal(kind({action:'Worker lifts a green parcel and extends parcel forward.',last:''}),'extension')
 assert.deepEqual(contactFrames(scene(notes),kind({})),[2,47,90])
 // An explicit exchange retains its own prefix and stricter release checks.
 assert.equal(kind({last:'The colleague receives the parcel.'}),'exchange')
 assert.deepEqual(contactFrames(scene(notes),'exchange'),[2,21,47])
})

test('Incidental movement, denied attempts and unrelated objects do not create contact checks',()=>{
 for(const changes of [
  {first:'The worker stands by the parcel.'},
  {first:'The worker holds a pen.'},
  {action:'Worker raises her arm, extending it toward the colleague.'},
  {action:'Worker lifts the parcel, extending her hand forward.',last:''},
  {action:'Worker lifts the parcel, extending a pen forward.',last:''},
  {action:'Worker never raises the parcel, extending it forward.'},
  {action:'Worker tries to lift the parcel, extending it forward.'},
  {action:'Worker raises the parcel.',last:'Worker does not extend parcel forward.'},
  {action:'Worker raises the parcel.',last:'Worker nods.'}
 ])assert.equal(kind(changes),undefined,JSON.stringify(changes))
 assert.equal(contactKind({...scene(notes),frames:[1,4,9]}),undefined)
})

async function check(...states){
 const shot=scene(notes)
 const lines={EXTEND:'A person holds out the parcel.',TRANSFER:'A colleague takes the parcel.',NONE:'A colleague watches.'}
 const record={index:0,kind:contactKind(shot),views:states.map((state,i)=>({
  role:i?'primary':'review',frames:contactFrames(shot,'extension'),seen:3.75,
  facts:{item:'parcel',state,line:lines[state]}}))}
 const event={index:0,begin:0,end:4,seen:3.75,steps:[],line:'A worker lifts a parcel.',decision:'PROPOSE'}
 const ctx={record,shot,event,invoke:async(_,fn)=>fn(),source:{},ask:async()=>null,stop:()=>false,
  sample:async()=>{},images:f=>f}
 return {...ctx,event:await reviewContact(ctx)}
}

test('An ambiguous second holder cannot corroborate a handoff even when both observers report one',async()=>{
 for(const states of [['EXTEND','TRANSFER'],['TRANSFER','TRANSFER'],['EXTEND','NONE']]){
  const {event}=await check(...states)
  assert.equal(event.decision,'HOLD')
  assert.equal(event.line,undefined)
  assert.equal(movementTask(event),undefined)
 }
})

test('An extension merits a separate lift check, and disagreement preserves only the outward action',async()=>{
 const ctx=await check('EXTEND','EXTEND')
 const {event,record}=ctx
 assert.equal(event.contact.state,'EXTEND')
 assert.equal(event.line,'A person holds out the parcel.')
 assert.equal(event.seen,3.75)
 assert.equal(movementTask(event,null,record).kind,'lift')
 const reads=[]
 const revised=await inspectMovement({...ctx,ask:async(req,role)=>{
  reads.push([role,req.stage,req.images])
  return 'ACTOR: PERSON\nMOTION: '+(role==='primary'?'RAISED':'LEVEL')
 }})
 assert.deepEqual(reads.map(([role,stage])=>[role,stage]),[['primary','inspect_lift'],['review','inspect_lift']])
 assert.ok(reads.every(([, ,frames])=>frames.every(f=>f>=0&&f/24<=event.seen)))
 assert.equal(revised.line,event.line)
 assert.equal(revised.seen,event.seen)
 assert.equal(revised.motion.verified,false)
})
