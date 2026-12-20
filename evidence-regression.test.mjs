import assert from 'node:assert/strict'
import test from 'node:test'
import {recoverContact} from './story-contact.mjs'
import {reviewContact,evidenceFor} from './story-objects.mjs'
import {inspectPossession} from './story-possession.mjs'
import {reconcileScene} from './story-continuity.mjs'

function setup(){
 const event={index:1,begin:1,seen:2.75,end:3,decision:'HOLD',reason:'no_movement',steps:[]}
 const prior={index:0,start:0,end:24,frames:[2,5,20],observation:{action:'A woman lifts a bag.'}}
 const shot={index:1,start:24,end:72,frames:[26,36,48,55,66],observation:{
  first:'A woman holds the bag.',last:'The woman steps away and the man holds the bag.',
  action:'The man receives the bag.'}}
 const views=['primary','review'].map((role,i)=>({role,frames:[26,36,48],seen:2,
  facts:{item:'bag',line:'The man holds the bag.',state:i?'NONE':'TRANSFER'}}))
 const record={index:1,kind:'exchange',initialIssue:'missing_observer',
  views,attempts:[structuredClone(views),views]}
 return {shot,prior,event,shots:[prior,shot],images:frames=>frames,invoke:async(_,fn)=>fn(),source:{},record}
}

test('A successful extension recheck discards failed attempts when choosing the spoken line',async()=>{
 const ctx=setup(),{shot,record}=ctx
 shot.observation={first:'A woman holds a bag.',last:'A woman extends her arm holding a bag.',
  action:'A bystander receives or holds another bag.'}
 record.views[0].facts={item:'bag',state:'EXTEND',line:'A child holds out a bag.'}
 record.views[1].facts=null
 record.attempts=[structuredClone(record.views),record.views]
 ctx.ask=async({stage})=>stage==='choose_contact_view'?'inspect_extension':
  'ITEM: bag\nOTHER: none\nSTATE: EXTEND\nLINE: The woman holds out the bag.'
 const revised=await recoverContact(ctx)
 assert.equal(revised.recovery.accepted,true)
 assert.equal((await reviewContact({...ctx,record:revised})).line,'The woman holds out the bag.')
})

test('A tentative receipt of a similar object cannot establish release',()=>{
 const {shot,prior,record}=setup()
 shot.observation.last='The woman extends her arm holding a bag.'
 for(const v of record.views)v.facts={item:'bag',state:'TRANSFER',line:'She gives him a bag.'}
 for(const action of ['A bystander receives or holds another bag.','A bystander might receive the bag.',
  'A bystander appears to receive the bag.']){
  shot.observation.action=action
  assert.notEqual(evidenceFor(record,shot,prior).state,'TRANSFER',action)
 }
 shot.observation={first:'A woman holds the bag.',action:'The man receives the bag.',
  last:'Only the man holds the bag.'}
 assert.equal(evidenceFor(record,shot,prior).state,'TRANSFER')
 shot.observation.last='Only the woman holds the bag.'
 assert.equal(evidenceFor(record,shot,prior).issue,'unconfirmed_release')
})

for(const line of ['The woman holds the bag.','The woman pilot holds the green bag.',
 'The man holds the green bag.']){
 test('Do not certify inconsistent possession for '+line,async()=>{
  const result=await inspectPossession({...setup(),ask:async()=>line})
  assert.equal(result.decision,'HOLD')
  assert.equal(result.line,undefined)
  assert.equal(result.fact,undefined)
 })
}

test('A matching adjective alone cannot confirm a new species in a replacement line',()=>{
 const shot={observation:{first:'An animal bends down.',last:'The brown animal turns.',action:'Animal looks up.'}}
 const check=line=>{
  const event={index:0,line,steps:[],reason:'recovered',decision:'PROPOSE'}
  return reconcileScene({shots:[shot]},{events:[{}]},{events:[event]},{}).events[0]
 }
 assert.equal(check('The brown goat turns.').decision,'HOLD')
 assert.equal(check('The animal turns.').decision,'PROPOSE')
})

test('A disagreement about transfer permits just an independently observed grip at the original cutoff',async()=>{
 const ctx=setup(),calls=[]
 ctx.ask=async({stage,images,prompt},role)=>{
  calls.push(role)
  assert.equal(stage,'inspect_possession')
  assert.deepEqual(images,[36,48])
  assert(!/\bbag\b|\bman\b/.test(prompt))
  return 'The man holds the bag.'
 }
 const result=await inspectPossession(ctx)
 assert.deepEqual(calls,['primary','review'])
 assert.equal(result.line,'The man holds the bag.')
 assert.equal(result.seen,ctx.event.seen)
 assert(result.bounded&&result.fact.verified)
 assert.equal(result.fact.action,'HOLD')
 assert(!result.contact&&!result.approved)
})

test('A color needs two consistent item descriptions and two matching views',async()=>{
 const ctx=setup()
 for(const [i,v] of ctx.record.views.entries())v.facts.item=i?'blue bags':'blue bag'
 ctx.ask=async()=>'The man holds a blue object.'
 assert.equal((await inspectPossession(ctx)).fact.item,'blue object')
 for(const bad of ['The man holds a green object.','The man holds a blue bag.','The man receives a blue object.',null]){
  const ask=async(_,role)=>role==='review'?bad:ctx.ask()
  assert.equal((await inspectPossession({...ctx,ask})).decision,'HOLD')
 }
 ctx.record.views[0].facts.item='brown bag'
 assert.equal((await inspectPossession(ctx)).decision,'HOLD')
})

test('The alternate view respects the clock, missing evidence, cancellation and identity checks',async()=>{
 for(const change of [
  c=>c.shot.frames[2]=71,c=>c.event.seen=1.9,c=>c.record.views[0].frames[1]++,
  c=>c.record.views[1].role='primary',c=>c.record.views[0].facts=null,
  c=>c.record.views[1].facts.item='parcel',c=>c.event.approved=false,
  c=>c.shot.observation.action='The man might receive the bag.'
 ]){
  const c=setup()
  change(c)
  let count=0
  assert.equal(await inspectPossession({...c,ask:async()=>{count++}}),c.event)
  assert.equal(count,0)
 }
 const c=setup()
 c.ask=async()=>'The man holds the bag.'
 assert.equal((await inspectPossession({...c,source:{name:'Bag',reveal:4}})).decision,'HOLD')
 await assert.rejects(inspectPossession({...c,stop:()=>true}),/Stopped/)
})

test('An unnamed creature framing a shot does not hide a different subject also visible in it',()=>{
 const shot={observation:{first:'A furry creature’s face, two people stand near it.',last:'People lift the box.',action:'People lift.'}}
 const event={index:0,steps:[],reason:'reviewer_edit',decision:'PROPOSE',line:'People lift the box.'}
 assert.equal(reconcileScene({shots:[shot]},{events:[{}]},{events:[event]},{}).events[0].line,event.line)
})
