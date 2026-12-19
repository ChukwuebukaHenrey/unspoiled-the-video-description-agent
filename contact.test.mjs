import test from 'node:test'
import assert from 'node:assert/strict'
import {contactFrames,contactKind,contactRequest,parseContact} from './story-contact.mjs'
import {head,matchContact} from './story-objects.mjs'
import {schedule,scheduleProposals} from './story-timing.mjs'

const sample={index:1,start:24,end:96,frames:[27,41,59,78,92],observation:{
 first:'Someone holds a folded map.',last:'A bystander holds the map alone.',action:'The bystander receives a map.'}}
const make=(state,item,line,other='none')=>({item,other,state,line})
const view=(a,b)=>({kind:'exchange',views:[{role:'primary',facts:a,seen:2.85},{role:'review',facts:b,seen:2.54}]})
const source={name:'Alex',reveal:4}
const offer=make('EXTEND','key','A woman holds out a key.')
const transfer=make('TRANSFER','silver key','A man takes the key from her.')
test('Transfer checks use images without passing the original object guesses into either prompt',()=>{
 assert.equal(contactKind(sample),'exchange')
 assert.equal(contactKind({...sample,observation:{first:'Someone standing.',last:'Someone leaves.',action:'A woman extends the box.'}}),'extension')
 assert.equal(contactKind({...sample,observation:{first:'One hand holds a cup.',last:'She lifts her arm.',action:'She fills it.'}}),'inventory')
 assert.equal(contactKind({...sample,observation:{...sample.observation,action:'She never receives a map.'}}),undefined)
 assert.deepEqual(contactFrames(sample,'exchange'),[27,41,59])
 for(const close of [true,false]){
  const request=contactRequest('exchange',['pixels'],close)
  assert.deepEqual(request.images,['pixels'])
  assert(!request.prompt.toLowerCase().includes('map'))
 }
})
test('Malformed contact reports are rejected and unknown items cannot confirm each other',()=>{
 const raw='STATE: EXTEND\nITEM: a key\nOTHER: none\nLINE: A woman holds out a key.'
 assert.deepEqual(parseContact(raw),offer)
 for(const text of [raw+'\nEXTRA: Foo',raw.replace('LINE:','ITEM:'),raw.replace('EXTEND','IGNORED'),null])assert.equal(parseContact(text),null)
 for(const obj of ['object','something','unknown','unidentified item'])assert.equal(head(obj),undefined)
 assert.equal(matchContact(view({...offer,item:'unknown'},{...offer,item:'unknown'}),source).issue,'different_item')
})
test('Compatible opposing views require matching item and action before narration',()=>{
 assert.equal(matchContact(view(offer,transfer),source).issue,'different_state')
 assert.equal(matchContact(view({...offer,item:'hat'},offer),source).issue,'different_item')
 const match=matchContact(view(transfer,{...transfer,item:'key'}),source)
 assert.equal(match.line,transfer.line)
 assert.equal(match.seen,2.85)
 assert.equal(match.state,'TRANSFER')
})
test('An offer cannot become a completed transfer or reveal a name through the selected line',()=>{
 for(const line of ['A man takes the key.','She gives him the key.','She holds out the pen.','Alex holds out a key.']){
  const bad={...offer,line}
  assert.equal(matchContact(view(bad,bad),source).issue,'unsupported_line')
 }
})
test('Two implements must be distinguished and both supported before describing preparation',()=>{
 const action=make('USE','envelope','She holds a stamp over an envelope.','stamp')
 assert.equal(matchContact(view(action,action),source).line,action.line)
 assert.equal(matchContact(view(action,{...action,other:'pen'}),source).issue,'different_implement')
})
test('Audition mode cannot select held or edited lines and does not authorize editor playback',()=>{
 const timeline={frames:120,speech:[]}
 const event={index:0,decision:'PROPOSE',seen:.5,priority:'main',seconds:1,line:'She reaches.'}
 const events=[event,{...event,index:1,seen:2,approved:true},{...event,index:2,seen:3.5,decision:'HOLD'}]
 assert.deepEqual(scheduleProposals(timeline,events).cues.map(c=>c.index),[0])
 assert.deepEqual(schedule(timeline,events).cues.map(c=>c.index),[1])
 assert(!('approved' in event))
})

import {disputedPair,evidenceFor,isolatedMotion,reviewContact} from './story-objects.mjs'
import {reconcileScene} from './story-continuity.mjs'
import {contactGrammar,secondLook} from './story-contact.mjs'
const mapTransfer=make('TRANSFER','map','A bystander takes the map from another person.')
const invoke=async(_name,fn)=>fn()
const event={steps:[],decision:'PROPOSE',index:1,begin:1,end:4,seen:3.834,priority:'main',line:'Bad draft.'}
const review=(record,options={})=>reviewContact({record,event,shot:sample,invoke,source,images:f=>f,ask:async()=>null,...options})
test('A missing item slot can only be rescued by two matching direct objects',async()=>{
 const absent={...mapTransfer,item:'none',line:'She receives a map.'}
 const result=await review(view(absent,mapTransfer))
 assert.equal(result.line,mapTransfer.line)
 assert.equal(result.contact.item,'map')
 for(const line of ['She takes a pencil from a map.','She points at the map.','She receives it.']){
  const bad=await review(view({...absent,line},mapTransfer))
  assert.equal(bad.decision,'HOLD')
  assert(!bad.line)
 }
})
test('Two confident transfer readings still need independent evidence of release',async()=>{
 const pair=view(mapTransfer,mapTransfer)
 for(const action of ['The bystander reaches out.', 'He almost receives it.', 'Person receives it but the other still holds it.']){
  const r=await review(pair,{shot:{...sample,observation:{...sample.observation,action}}})
  assert.equal(r.reason,'unconfirmed_release')
 }
 for(const seen of [.99,4,Infinity,null]){
  const r=structuredClone(pair)
  r.views[1].seen=seen
  assert.equal((await review(r)).reason,'missing_observer')
 }
})
test('Identity from a preceding view can corroborate an extension but cannot imply acceptance',async()=>{
 const record=view(offer,make('LIFT','lock','She lifts a lock.'))
 const prior={observation:{action:'A woman picks up a key.'}}
 const shot={...sample,observation:{action:'She extends the key.',last:'She still holds the key.'}}
 const good=await review(record,{shot,prior})
 assert.equal(good.line,offer.line)
 assert.equal(good.seen,3.834)
 assert.equal(good.contact.history,true)
 assert.equal((await review(record,{shot})).decision,'HOLD')
 const bad=view({...offer,line:'She extends the key and gives it away.'},offer)
 assert.equal((await review(bad,{shot})).line,offer.line)
 assert.equal((await review(view(offer,transfer),{shot,prior})).decision,'HOLD')
})
test('A disputed implement triggers one isolated identification with no suggested noun or answer',async()=>{
 const first=make('USE','parcel','She holds a parcel while using a stamp.','stamp')
 const wrong=make('USE','folder','She holds a folder and stamp.','stamp')
 const switched=make('USE','stamp','She holds a stamp over a folder.','folder')
 const record={...view(switched,first),kind:'inventory',attempts:[view(wrong,first).views,view(switched,first).views]}
 assert.equal(evidenceFor(record,sample).issue,'different_implement')
 assert.deepEqual(disputedPair(record),{other:'stamp',targets:[{item:'parcel',role:'review'}]})
 const requests=[]
 const focus=n=>[n]
 const ask=async(r,role)=>{requests.push([r,role]);return 'parcel'}
 const result=await review(record,{focus,ask})
 assert.equal(requests.length,1)
 assert.deepEqual(requests[0][0].images,[59])
 assert(!/stamp|parcel|folder/.test(requests[0][0].prompt))
 assert.equal(requests[0][1],'primary')
 assert.equal(result.line,first.line)
 assert.equal(result.contact.item,'parcel')
 assert.equal(result.seen,2.85)
 const uncertain=await review(record,{focus,ask:async(r,role)=>{
  if(r.stage==='identify_held_item')return 'unknown'
  assert.equal(r.stage,'observe_implement')
  assert.equal(role,'review')
  assert.deepEqual(r.images,[27,41,59])
  assert(!/folder|parcel/.test(r.prompt))
  return 'A person uses a stamp.'
 }})
 assert.equal(uncertain.line,'A person uses a stamp.')
 assert.equal(uncertain.contact.item,undefined)
 const invented=await review(record,{focus,ask:async r=>r.stage==='identify_held_item'?'unknown':'A person holds a folder and stamp.'})
 assert.equal(invented.decision,'HOLD')
})
test('Isolated motion rejects a plausible use with an unsupported target or contents',()=>{
 assert(isolatedMotion('A person lifts a brush.','brush'))
 assert(isolatedMotion('Someone moves the brush down.','brush'))
 for(const text of ['He dips a brush into paint.','He drops a pen.','He hands over a brush.',
  'He lifts a brush and lowers it.', 'Someone moves a brush across the wall.', 'Elise holds a brush.', 'HOLD']){
  assert(!isolatedMotion(text,'brush'))
 }
})
test('No prompt for a constrained record contains a predetermined prop or film name',()=>{
 for(const kind of ['inventory','extension','exchange']){
  const r=secondLook(kind,['pixels'])
  assert.equal(r.responseGrammar,contactGrammar)
  assert(!/key|parcel|bowl|ladle|telephone|receiver|sintel/i.test(JSON.stringify(r)))
 }
})
test('Only the handled object can link across cuts. Withhold contradictory offers and repeated exchanges',()=>{
 const prior={...event,index:0,begin:0,end:1,line:'She holds out a silver key.',contact:{item:'key',state:'EXTEND'}}
 const now={...event,line:transfer.line,contact:{state:'TRANSFER',item:'key'}}
 const link=(a,b)=>reconcileScene({shots:[sample,sample]},{events:[a,b]},{events:[a,b]},source).events
 const [a,b]=link(prior,now)
 assert.equal(a.contact.holder,'original')
 assert.equal(b.contact.holder,'recipient')
 assert.equal(b.contact.previousIndex,0)
 const tool={...prior,line:'She holds a parcel while using a stamp.',contact:{state:'USE',other:'stamp',item:'parcel'}}
 const [early,later]=link(tool,now)
 assert.equal(early.contact.item,'parcel')
 assert.equal(later.contact.previousIndex,undefined)
 assert.equal(link({...prior,contact:{item:'envelope',state:'EXTEND'}},now)[0].reason,'different_object')
 assert.equal(link({...prior,contact:now.contact},now)[1].reason,'repeated_transfer')
 assert.equal(link({...prior,end:.1},now)[1].contact.previousIndex,undefined)
})

import {linkTransfer,linkRequest,needsLink,parseLink,verifyLink} from './story-link.mjs'
const setup={...event,index:0,begin:0,end:1,seen:.6,line:'Someone uses a pen.',contact:{state:'USE',other:'pen'}}
const exchange={...event,seen:2.5,line:'She takes the card from him.',contact:{state:'TRANSFER',item:'card'}}
const proof={...view(make('USE','paper','','pen'),make('USE','card','','pen')),kind:'inventory',index:0}
proof.attempts=[proof.views]
const report='EARLY: card\nTOOL: pen\nLATE: card\nLINK: SAME\nLINE: A man offers the card and she takes it.'
test('Only confirmed transfers may request cross-cut evidence for an unresolved earlier target',()=>{
 assert(needsLink(setup,exchange,proof))
 for(const state of ['EXTEND','LIFT','SHARE','USE'])assert(!needsLink(setup,{...exchange,contact:{state,item:'card'}},proof))
 assert(!needsLink(setup,{...exchange,begin:1.5},proof))
 assert(!needsLink(setup,{...exchange,decision:'HOLD'},proof))
 assert(!needsLink(setup,{...exchange,contact:{state:'TRANSFER',item:'letter'}},proof))
 assert(!needsLink(setup,{...exchange,contact:{state:'TRANSFER',item:'pen'}},proof))
 assert(!needsLink({...setup,decision:'QUIET'},exchange,proof))
 assert(!linkRequest([],[]).prompt.includes('card'))
})
test('Matching identifiers need two independent witnesses, with no revision to earlier words or times',async()=>{
 const calls=[],a=structuredClone(setup)
 const context={event:exchange,previous:a,record:proof,shot:sample,prior:{frames:[1,7,14,18,21]},
  images:(frames,view)=>[{frames,view}],source,stop:()=>false,invoke,
  ask:async(request,role)=>{calls.push({request,role});return report}}
 const output=await linkTransfer(context)
 assert.deepEqual(a,setup)
 assert.equal(output.contact.previousIndex,0)
 assert.equal(output.line,parseLink(report).line)
 assert.equal(output.seen,exchange.seen)
 assert.deepEqual(calls.map(c=>c.role),['primary','review'])
 for(const {request} of calls){
  assert.deepEqual(request.images[1].frames,[1,14])
  assert.deepEqual(request.images[3].frames,[27,59])
  assert(!/card|pen\b/.test(JSON.stringify(request)))
 }
 const unavailable=await linkTransfer({...context,ask:async()=>{throw Error('Unavailable')}})
 assert.equal(unavailable.line,exchange.line)
 assert.equal(unavailable.contact.previousIndex,undefined)
})
test('No inferred contents, early identity, tool swap or invented receipt from a conflicted reading',()=>{
 const verified=parseLink(report)
 for(const other of [undefined,{...verified,link:'UNCLEAR'},{...verified,early:'paper'},{...verified,tool:'cup'},{...verified,late:'pen'}]){
  assert.equal(verifyLink(setup,exchange,[verified,other],source),exchange)
 }
 for(const line of ['Alex passes her a card and she takes it.','She gives him the pen and he takes it.',
  'He gives her a card with money and she takes it.', 'HOLD']){
  const answer={...verified,line}
  assert.equal(verifyLink(setup,exchange,[answer,answer],source).line,exchange.line)
 }
 assert(!parseLink(report+'\nLATE: card'))
})
