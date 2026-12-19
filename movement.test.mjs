import {test} from 'node:test'
import assert from 'node:assert/strict'
import {movementTask,movementFrames,inspectMovement,parseMotion,motionFacts,movementRequest,actionBeats} from './story-movement.mjs'
import {actionRequest,faithfulLine} from './story-actions.mjs'
import {reconcileScene} from './story-continuity.mjs'
import {reviewed} from './story-http.mjs'
import {scheduleProposals,schedule} from './story-timing.mjs'

const prior={begin:0,end:5,seen:1,index:0,steps:[],decision:'PROPOSE',priority:'main',
 contact:{state:'USE',actor:'woman',action:'CUT',other:'knife',item:'cake'},line:'The woman cuts the cake with a knife.'}
const transfer={begin:5,end:9,seen:7,index:1,steps:[],decision:'PROPOSE',priority:'main',
 contact:{state:'TRANSFER',history:true,actor:'woman',item:'cake',recipient:'man'},line:'The woman hands the cake to the man.'}
const lift={...transfer,seen:8.8,contact:{state:'EXTEND',item:'book'},line:'A person holds out the book.'}
const sit={...transfer,seen:8.8,contact:undefined,line:'The woman sits down and waves.'}
const shot={start:120,end:216,frames:[124,145,170,191,211],peak:166}
const source={frames:240,speech:[],duration:10,name:'Taylor',reveal:9}
const before='The woman brings the cake closer.'
const view=(action,actor='WOMAN')=>'ACTOR: '+actor+'\nMOTION: '+action
function context(event,action,line,extra={}){
 return {event,source,shot,invoke:(_name,fn)=>fn(),stop:()=>false,sample:async()=>{},
  images:ids=>ids.map(f=>({id:f})),ask:async r=>r.stage==='narrate_action'?line:view(action),...extra}
}
test('A transfer can have a distinct lead-in with no future frames or direction of release in its prompt',async()=>{
 const calls=[]
 const event=await inspectMovement(context(transfer,null,null,{ask:async(req,role)=>{
  calls.push([req,role])
  if(req.images){
   assert(req.images.every(({id})=>id>=shot.start&&id/24<transfer.seen))
   assert(!req.prompt.includes(transfer.line))
   assert(!req.prompt.includes('recipient'))
   return view('NEARER')
  }
  assert(!req.prompt.includes(before))
  return before
 }}),prior)
 assert.deepEqual(calls.map(c=>c[1]),['primary','review','review'])
 assert.equal(event.lead.line,before)
 assert.equal(event.line,transfer.line)
 assert.equal(event.lead.end,transfer.seen)
 assert.equal(event.lead.seen,Math.ceil(event.motion.frames.at(-1)*1000/24)/1000)
 assert(event.lead.seen<event.seen)
 assert.deepEqual(actionBeats([event]).map(e=>e.line),[before,transfer.line])
 const {events}=reconcileScene({shots:[{},shot]},{events:[]},{events:[prior,event]},source)
 assert.equal(events[1].lead.line,before)
 const without=reconcileScene({shots:[{},shot]},{events:[]},{events:[{...prior,decision:'HOLD'},event]},source)
 assert(!without.events[1].lead)
})
test('A reaching hand alone, ambiguous movement or a contradictory holder cannot create an approach',async()=>{
 for(const opinion of [view('REACH_ONLY'),view('STILL'),view('NEARER','MAN'),view('AWAY'),null]){
  const e=await inspectMovement(context(transfer,null,null,{ask:async(req,role)=>{
   assert(req.images)
   return role==='primary'?view('NEARER'):opinion
  }}),prior)
  assert(!e.lead)
  assert.equal(e.line,transfer.line)
 }
 for(const change of [{history:false},{actor:'man'},{item:'plate'}]){
  assert(!movementTask({...transfer,contact:{...transfer.contact,...change}},prior))
 }
 assert(!movementTask(transfer,{...prior,end:3}))
 assert(!movementTask(transfer,undefined))
})
test('A lift preserves the time of full extension and cannot turn into an exchange',async()=>{
 const line='The woman raises the book and holds it out.'
 const e=await inspectMovement(context(lift,'RAISED',line))
 assert.equal(e.line,line)
 assert.equal(e.seen,lift.seen)
 assert(e.motion.frames.at(-1)<e.seen*24)
 assert.equal(e.contact.state,'EXTEND')
 assert.equal(e.contact.action,'LIFT_EXTEND')
 for(const wrong of ['The woman lifts the book and hands it over.','The woman holds out the book.',
    'The woman raises the book and gives it to him.','The woman lifts the book and holds it out to Taylor.']){
  assert.equal((await inspectMovement(context(lift,'RAISED',wrong))).line,lift.line)
 }
 for(const change of ['LEVEL','LOWERED','UNCLEAR','STILL']){
  assert.equal((await inspectMovement(context(lift,change,line))).line,lift.line)
 }
})
test('Two independent views can establish sitting or standing earlier, without moving a second fact with it',async()=>{
 for(const [motion,phrase] of [['SIT','sits down'],['STAND','stands up']]){
  const line='The woman '+phrase+'.'
  const result=await inspectMovement(context({...sit,line:line.slice(0,-1)+' and looks away.'},motion,line))
  assert.equal(result.line,line)
  assert.equal(result.reason,'observed_posture')
  assert(result.bounded&&result.seen<sit.seen&&result.seen>=result.motion.frames.at(-1)/24)
  assert(!movementTask({...sit,line:'The woman tries to sit and then sits down.'}))
 }
 for(const change of ['CROUCH','STAND','BEND','UNCLEAR']){
  const e=await inspectMovement(context(sit,change,'The woman sits down.'))
  assert.equal(e.seen,sit.seen)
  assert.equal(e.line,sit.line)
 }
})
test('A lift and an extension can share a single object with no dangling pronoun or second object',async()=>{
 const facts={actor:'woman',item:'box',label:'tool box',action:'LIFT_EXTEND'}
 for(const text of ['The woman lifts and holds out the tool box.','The woman raises and extends a tool box.',
   'The woman picks up the tool box and holds it forward.'])assert(faithfulLine(text,facts,source,8),text)
 for(const text of ['The woman lifts and holds out the tool box and it.','The woman holds out and lifts a tool box.',
   'The woman picks up the tool box and holds it forward and it.','The woman lifts and holds out the box.',
   'The woman lifts the woman the tool box and holds it out.'])assert(!faithfulLine(text,facts,source,8),text)
 const text='The woman lifts and holds out the book.'
 const attempt=await inspectMovement(context(lift,null,null,{ask:async(r,role)=>{
  if(r.images)return view('RAISED')
  return role==='review'?text.replace('.',' and it.'):text
 }}))
 assert.equal(attempt.line,text)
 assert.equal(attempt.contact.origin,'movement_primary')
})
test('Short or invalid windows and sampling failures cannot produce earlier speech',async()=>{
 for(const kind of ['approach','lift','posture']){
  assert(!movementFrames(shot,5.35,kind))
  assert(!movementFrames({...shot,start:170},8.8,kind))
  for(const peak of [120,150,214]){
   const frames=movementFrames({...shot,peak},8.8,kind)
   assert(frames.every((f,i)=>Number.isInteger(f)&&f>=120&&f<8.8*24&&(!i||frames[i-1]<f)))
  }
 }
 const failed=await inspectMovement(context(sit,'SIT','The woman sits down.',{sample:async()=>{throw Error()}}))
 assert.equal(failed.seen,sit.seen)
 await assert.rejects(inspectMovement(context(sit,'SIT','The woman sits down.',{stop:()=>true})),/Stopped/)
})
test('The automatic mix and the editor respect separate approvals and the shot deadline',async()=>{
 const e=await inspectMovement(context(transfer,'NEARER',before),prior)
 const beats=actionBeats([e]).map(event=>({...event,seconds:1.8}))
 const result=scheduleProposals(source,beats)
 assert.equal(result.cues.length,2)
 assert(result.cues[0].end<result.cues[1].start)
 assert(result.cues[0].at<e.seen*24)
 assert.equal(result.cues[0].phase,'lead')
 assert.equal(result.cues[1].at,7*24)
 const rows=beats.map(b=>({...b,approved:true}))
 const checked=reviewed(source,[e],rows)
 assert.equal(checked[0].end,e.seen)
 assert.deepEqual(schedule(source,checked.map(b=>({...b,seconds:1.8}))).cues,result.cues)
 assert.equal(reviewed(source,[e],rows.slice(1)).length,1)
 const speech=[[5.6,7.1]]
 const quiet=scheduleProposals({...source,speech},beats)
 assert.equal(quiet.cues.length,1)
 assert.equal(quiet.cues[0].line,e.line)
 assert.equal(quiet.skipped[0].phase,'lead')
})
test('A gap in the next shot is not usable for a verified posture',async()=>{
 const e=await inspectMovement(context(sit,'SIT','The woman sits down.'))
 for(const mode of ['standard','adaptive','extended']){
  const blocked=scheduleProposals({...source,speech:[[6.1,9.3]]},[{...e,seconds:1.4}],mode)
  assert.equal(blocked.cues.length,0)
 }
})
test('The movement tools reject invented identities, directions, and duplicate fields',()=>{
 assert(!parseMotion(view('RAISED')+'\nACTOR: WOMAN','lift'))
 assert(!parseMotion(view('RAISED','TAYLOR'),'lift'))
 assert(!parseMotion(view('SIT'),'approach'))
 const task=movementTask(transfer,prior)
 assert(!motionFacts(task,[]))
 assert(!motionFacts(task,[parseMotion(view('NEARER'),'approach')]))
 assert(movementRequest(task,[],'review').prompt.includes('cake'))
 const facts={actor:'woman',item:'cake',action:'APPROACH'}
 for(const line of [transfer.line,'The woman walks closer.','The woman carries the knife closer.','Taylor brings the cake closer.']){
  assert(!faithfulLine(line,facts,source,2))
 }
 const req=actionRequest(facts)
 assert(!req.prompt.includes(before)&&!req.responseGrammar.includes(before))
})

test('Only a matching end pose from two closer views can settle a disputed descent',async()=>{
 const close='ACTOR: WOMAN\nFIRST: BENT\nLAST: SEATED'
 for(const other of [close,close.replace('SEATED','BENT'),close.replace('WOMAN','MAN'),
    close.replace('BENT','SEATED'),close.replace('SEATED','CROUCHED'),null]){
  let count=0
  const result=await inspectMovement(context(sit,null,null,{
   focus:async ids=>{
    assert.deepEqual(ids,movementFrames(shot,sit.seen,'posture'))
    return {box:[10,40,200,320],images:['start','during','end']}
   },
   ask:async(req,role)=>{
    if(req.stage==='inspect_posture')return role==='review'?view('SIT'):view('BEND','PERSON')
    if(req.stage==='compare_body_positions'){
     count++
     const data=JSON.stringify(req.images)
     assert(!data.includes('during'))
     assert(data.includes('start')&&data.includes('end'))
     return role==='primary'?close:other
    }
    return 'The woman sits down.'
   }
  }))
  assert.equal(count,2)
  assert.equal(result.motion.verified,other===close)
  assert.equal(result.seen<sit.seen,other===close)
  assert.equal(result.line,other===close?'The woman sits down.':sit.line)
 }
})
test('A crop cannot be used to overturn agreement, missing evidence or opposite directions',async()=>{
 for(const other of [view('STAND'),null,view('BEND')]){
  const result=await inspectMovement(context(sit,null,null,{
   focus:async()=>{throw Error('must not be called')},
   ask:async(req,role)=>role==='primary'?other:(other===view('BEND')?view('BEND'):view('SIT'))
  }))
  assert(!result.motion.focus)
  assert.equal(result.seen,sit.seen)
 }
})
