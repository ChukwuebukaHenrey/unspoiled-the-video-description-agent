import test from 'node:test'
import assert from 'node:assert/strict'
import {recoverContact,secondLook} from './story-contact.mjs'
import {reviewContact} from './story-objects.mjs'

const report=(item='parcel',state='EXTEND',line='She holds out the parcel.')=>
 'ITEM: '+item+'\nOTHER: none\nSTATE: '+state+'\nLINE: '+line
function setup(){
 const shot={index:3,start:72,end:144,frames:[74,91,107,122,138],observation:{
  first:'Nora holds a parcel.',last:'A woman extends her arm, still gripping a parcel.',
  action:'A bystander receives or grips another parcel.'}}
 const prior={index:2,start:24,end:72,frames:[26,40,49,58,68],observation:{action:'A woman lifts a parcel.'}}
 const shots=[,,prior,shot]
 const event={index:3,begin:3,seen:5.75,end:6,steps:[],decision:'HOLD',reason:'uncertain'}
 const views=['review','primary'].map(role=>({role,frames:[74,91,107],seen:4.459,facts:null}))
 views[1].facts={item:'none',other:'none',state:'NONE',line:'A bystander watches.'}
 const record={index:3,kind:'exchange',initialIssue:'missing_observer',views,attempts:[structuredClone(views),views]}
 const calls=[],spans=[]
 const invoke=async(name,fn,fields)=>{
  const span={name,...fields}
  spans.push(span)
  return fn({setAttributes:attrs=>Object.assign(span,attrs),setAttribute:(key,value)=>span[key]=value})
 }
 const ask=async(request,role)=>{
  calls.push({request,role})
  return request.stage==='choose_contact_view'?'inspect_extension':report()
 }
 const images=([n],view)=>[{type:'text',text:'Start'},{type:'image_url',n,view}]
 return {shot,shots,prior,event,record,source:{name:'Nora',reveal:10},ask,images,invoke,calls,spans}
}

test('A disputed exchange can request one independent extension pair with a preceding wide view',async()=>{
 const ctx=setup(),initial=structuredClone(ctx.record)
 const record=await recoverContact(ctx)
 assert.deepEqual(ctx.record,initial)
 assert.deepEqual(record.recovery,{choice:'inspect_extension',issue:'missing_observer',accepted:true})
 assert.equal(record.kind,'extension')
 assert.deepEqual(record.attempts,[...initial.attempts,record.views])
 assert.deepEqual(ctx.calls.map(c=>[c.request.stage,c.role]),[
  ['choose_contact_view','primary'],['inspect_extension','review'],['inspect_extension','primary']])
 const [choice,...reads]=ctx.calls.map(c=>c.request)
 assert.deepEqual(choice.choices,['inspect_extension','abstain'])
 assert(!choice.images&&!choice.prompt.includes('Nora'))
 for(const [i,request] of reads.entries()){
  assert.deepEqual(request,{...secondLook('extension',request.images),stage:'inspect_extension'})
  assert(!/parcel|Nora|bystander/i.test(request.prompt))
  assert.match(request.images[0].text,/Prior context only/)
  assert.deepEqual(request.images.filter(x=>x.type==='image_url').map(x=>[x.n,x.view]),
   [[68,'frame'],[91,'frame'],[107,'frame'],[138,i?'detail':'frame']])
  assert.equal(record.views[i].seen,5.75)
 }
 assert.equal(ctx.spans[0]['story.choice'],'inspect_extension')
 assert.deepEqual(ctx.spans.slice(1).map(s=>[s['story.contact'],s['story.evidence_frame']]),[['EXTEND',138],['EXTEND',138]])
 assert(!/parcel|Nora/i.test(JSON.stringify(ctx.spans)))
 assert.equal(await recoverContact({...ctx,record}),record)
 const result=await reviewContact({...ctx,record})
 assert.equal(result.line,'She holds out the parcel.')
 assert.equal(result.seen,5.75)
 assert.equal(result.contact.state,'EXTEND')
 assert.equal(ctx.calls.length,3)
})

test('Real transfers, resolved disputes and unrelated actions never invoke the alternative',async()=>{
 for(const change of [
  c=>c.shot.observation.action='A bystander receives a parcel.',
  c=>c.shot.observation.action='A bystander might receive it. She gives it to him.',
  c=>c.event.witness={last:'The bystander takes the parcel.'},
  c=>c.shot.observation.last='She extends the parcel, then lets go.',
  c=>c.shot.observation.last='She holds out the parcel and hands it over.',
  c=>c.shot.observation.last='A woman watches from the doorway.',
  c=>c.record.attempts[0][0].facts={state:'TRANSFER'},
  c=>c.record.views[1].facts.line='A man takes the parcel from her.',
  c=>c.record.views.forEach(v=>v.facts={item:'parcel',state:'EXTEND'}),
  c=>c.record.kind='inventory',
  c=>c.record.kind='extension',
  c=>c.record.attempts.shift(),
  c=>c.event.reason='protected_or_invalid',
  c=>c.prior.end--,
  c=>c.prior.frames.push(c.shot.start),
  c=>c.shot.frames[2]=145,
  c=>c.shot.frames[2]=c.shot.frames[1],
  c=>c.event.seen=5.749
 ]){
  const ctx=setup()
  change(ctx)
  assert.equal(await recoverContact(ctx),ctx.record,String(change))
  assert.deepEqual(ctx.spans,[])
 }
})

test('A tentative receipt can trigger investigation but cannot establish a new holder',async()=>{
 const ctx=setup()
 ctx.shot.observation.action='A bystander may receive the parcel.'
 const record=await recoverContact(ctx)
 assert.equal(record.recovery.accepted,true)
 assert.equal((await reviewContact({...ctx,record})).contact.state,'EXTEND')
})

test('Abstention, a bad command and a failed planner keep the original evidence without loading images',async()=>{
 for(const answer of ['abstain','inspect_extension twice',null,Error('offline')]){
  const ctx=setup()
  ctx.ask=async()=>{if(answer instanceof Error)throw answer;return answer}
  const record=await recoverContact(ctx)
  assert.equal(record.recovery.choice,'abstain')
  assert.equal(record.views,ctx.record.views)
  assert.equal(record.attempts,ctx.record.attempts)
  assert.equal(await recoverContact({...ctx,record}),record)
  assert.equal(ctx.spans.length,1)
 }
})

test('Contradictory or incomplete new observations are logged without displacing the hold',async()=>{
 for(const bad of [null,'unparseable',report('bag'),report('unknown'),report('parcel','LIFT'),
  report('parcel','TRANSFER'),report('parcel','EXTEND','She gives him the parcel.'),Error('unavailable')]){
  const ctx=setup(),ask=ctx.ask
  ctx.ask=async(request,role)=>{
   if(request.stage!=='inspect_extension'||role==='review')return ask(request,role)
   if(bad instanceof Error)throw bad
   return bad
  }
  const record=await recoverContact(ctx)
  assert.equal(record.recovery.accepted,false,String(bad))
  assert.equal(record.attempts.length,3)
  assert.equal(record.views,ctx.record.views)
  assert.equal((await reviewContact({...ctx,record})).decision,'HOLD')
 }
})

test('Fresh observations and the writer still pass through the identity guard',async()=>{
 const ctx=setup(),line='Nora holds out the parcel.'
 ctx.ask=async({stage})=>stage==='choose_contact_view'?'inspect_extension':
  stage==='inspect_extension'?report('parcel','EXTEND',line):line
 const record=await recoverContact(ctx)
 assert(record.views.every(v=>!v.facts.line))
 const event=await reviewContact({...ctx,record})
 assert.equal(event.decision,'HOLD')
 assert(!event.line)
})

test('Stopping during the first inspection cancels the second',async()=>{
 const ctx=setup()
 await assert.rejects(recoverContact({...ctx,stop:()=>ctx.calls.length>=2}),/Stopped/)
 assert.equal(ctx.calls.length,2)
})

function compound(){
 const ctx=setup()
 ctx.prior.observation.action='A woman leans past a garden rake.'
 ctx.ask=async({stage},role)=>stage==='choose_contact_view'?'inspect_extension':
  role==='review'?report('garden rake','EXTEND','A person holds a garden rake out toward the viewer.'):
  report('garden','LIFT','A hand lifts the garden rake toward the camera.')
 return ctx
}
test('The shared object and outward motion survive a disagreement on a lift, without lifting or releasing it',async()=>{
 const ctx=compound()
 const record=await recoverContact(ctx)
 assert(record.recovery.sharedDirection&&record.recovery.accepted)
 assert.equal(record.attempts.at(-1)[1].facts.item,'garden')
 const checked=await reviewContact({...ctx,record})
 assert.equal(checked.line,'A person holds a garden rake out toward the viewer.')
 assert.equal(checked.contact.item,'rake')
 assert.equal(checked.contact.state,'EXTEND')
 assert.equal(checked.seen,ctx.event.seen)
})
test('An uncertain direction, a named destination, a missing compound or a conflicting part stays unresolved',async()=>{
 for(const [key,bad] of [['the camera','a visitor'],['garden rake','garden hose'],['toward','away from'],['lifts','drops']]){
  const ctx=compound(),ask=ctx.ask
  ctx.ask=async(request,role)=>role==='primary'?(await ask(request,role)).replace(key,bad):ask(request,role)
  assert.equal((await recoverContact(ctx)).recovery.accepted,false,key)
 }
 const ctx=compound()
 ctx.prior.observation.action='A woman holds a rake.'
 assert.equal((await recoverContact(ctx)).recovery.accepted,false)
})
