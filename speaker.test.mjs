import {test} from 'node:test'
import assert from 'node:assert/strict'
import {clarifyActor} from './story-speaker.mjs'

const source={name:'Taylor',reveal:7}
const shot={index:1,start:96,end:192,frames:[98,120,151,167,186],observation:{last:'future detail'}}
const event={index:1,begin:4,end:8,seen:7,decision:'PROPOSE',priority:'main',bounded:true,
 steps:['inspect_lift','narrate_action'],reason:'observed_lift',
 line:'The person raises and extends the tool box.',
 contact:{state:'EXTEND',action:'LIFT_EXTEND',item:'box',actor:'person'},
 motion:{kind:'lift',verified:true,frames:[110,133,145],views:[{actor:'person'},{actor:'person'}]}}
const mover={index:1,begin:4,end:8,seen:7,decision:'PROPOSE',reason:'reviewer_edit',
 line:'Person steps back from the gate.',steps:['compare_draft_to_film']}
const read=(link='HOLDER',feature='HOOD',actor='WOMAN',people='DISTINCT')=>
 'LINK: '+link+'\nACTOR: '+actor+'\nFEATURE: '+feature+'\nPEOPLE: '+people
function context(overrides={}){
 return {source,shot,event,invoke:(_name,fn)=>fn(),images:ids=>ids.map(id=>({id})),stop:()=>false,
  ask:async()=>read(),...overrides}
}

test('Two independent holder checks use only current frames through disclosure, keeping both verbs',async()=>{
 const before=structuredClone(event),calls=[]
 const prior={line:'An earlier bystander waves.'}
 const result=await clarifyActor(context({ask:async(req,role)=>{calls.push({req,role});return read()}}),prior)
 assert.deepEqual(calls.map(c=>c.role),['primary','review'])
 assert.notDeepEqual(calls[0].req.images,calls[1].req.images)
 assert.notEqual(calls[0].req.prompt,calls[1].req.prompt)
 for(const {req,role} of calls){
  assert.equal(req.stage,'distinguish_actor')
  assert(req.responseGrammar.includes('UNCLEAR'))
  assert(req.prompt.includes('tool box'))
  assert.deepEqual(req.images.map(i=>i.id),result.speaker.frames[role])
  assert(req.images.every(i=>i.id>=shot.start&&i.id/24<=event.seen))
  for(const text of [source.name,shot.observation.last,event.line,prior.line,read()])assert(!req.prompt.includes(text))
 }
 assert.deepEqual(event,before)
 assert.equal(result.line,'The hooded woman raises and extends the tool box.')
 assert.deepEqual(result.contact,{...event.contact,actor:'woman'})
 assert.equal(result.speaker.verified,true)
 for(const k of ['begin','seen','end','bounded','motion','priority','decision'])assert.deepEqual(result[k],event[k])
})

test('A visible feature can distinguish an actor without assuming a name, gender, recipient or pronoun',async()=>{
 const ask=async(_req,role)=>read('HOLDER','LONG_HAIR',role==='primary'?'PERSON':'MAN')
 for(const [action,phrase] of [['EXTEND','holds out a box.'],['LIFT_EXTEND','picks up a box and holds it out.']]){
  const input={...event,line:'A person '+phrase,contact:{...event.contact,action}}
  const result=await clarifyActor(context({event:input,ask}))
  assert.equal(result.line,'A long-haired figure '+phrase)
  assert.deepEqual(result.contact,input.contact)
  assert.equal(result.speaker.verified,true)
 }
})

test('Missing, ambiguous, malformed or disputed evidence leaves the original actor in place',async()=>{
 for(const reply of [undefined,null,read('MOVER'),read('UNCLEAR'),read('HOLDER','SHORT_HAIR'),
  read('HOLDER','UNCLEAR'),read('HOLDER','HOOD','MAN'),read('HOLDER','HOOD','UNKNOWN'),
  read('HOLDER','HOOD','WOMAN','ONE'),read('HOLDER','HOOD','WOMAN','ALIKE'),
  read('HOLDER','HOOD','WOMAN','UNCLEAR'),read('HOLDER','COAT'),read()+'\nACTOR: TAYLOR']){
  const result=await clarifyActor(context({ask:async(_req,role)=>role==='primary'?read():reply}))
  assert.equal(result.line,event.line)
  assert.deepEqual(result.contact,event.contact)
  assert.equal(result.speaker.verified,false)
 }
 for(const extra of [{ask:async()=>{throw Error('offline')}},{images:()=>[]},
    {source:{name:'Hooded',reveal:8}},
    {event:{...event,motion:{...event.motion,views:[{actor:'man'}]}}}]){
  assert.equal((await clarifyActor(context(extra))).line,event.line)
 }
})

test('Single mover is identified only in this shot, never from a later appearance or repeated draft',async()=>{
 const draft={line:'The person turns at a gate.'}
 const ctx=context({event:mover,draft,ask:async()=>read('MOVER','SHORT_HAIR','PERSON','ONE')})
 assert.equal((await clarifyActor(ctx)).line,'A short-haired figure steps back from the gate.')
 const several=await clarifyActor({...ctx,ask:async()=>read('MOVER')})
 assert.equal(several.line,mover.line)
 for(const line of [undefined,'A person steps back from a gate.',mover.line]){
  assert.equal(await clarifyActor({...ctx,draft:{line}}),mover)
 }
})

test('No requests on invalid windows, known actors, approvals, or unsupported contact claims',async()=>{
 const calls=[]
 const ask=async()=>calls.push(1)
 for(const overrides of [{seen:4.1},{seen:8},{seen:NaN},{decision:'HOLD'},{approved:true},{lead:{}},
  {line:'The person extends the box.'},{line:'The person raises the box and hands it over.'},
  {line:'The person raises and extends the Taylor box.'},{line:'The person raises and extends the bag.'},
  {contact:{...event.contact,actor:'woman'}},{contact:{...event.contact,state:'TRANSFER'}}]){
  const input={...event,...overrides}
  assert.equal(await clarifyActor(context({event:input,ask})),input)
 }
 assert.equal(await clarifyActor(context({ask,shot:{...shot,index:2}})),event)
 assert.equal(await clarifyActor(context({ask}),event),event)
 assert.deepEqual(calls,[])
})

test('Cancellation interrupts the pair without issuing a second request',async()=>{
 let calls=0
 const ctx=context({stop:()=>!!calls,ask:async()=>{calls++;return read()}})
 await assert.rejects(clarifyActor(ctx),/Stopped/)
 assert.equal(calls,1)
})

test('One blind pair of stills can resolve an uncertain appearance without changing the action',async()=>{
 const calls=[]
 const result=await clarifyActor(context({ask:async(req,role)=>{
  calls.push({req,role})
  if(req.stage==='distinguish_actor')return read('HOLDER',role==='primary'?'UNCLEAR':'HELMET')
  return 'helmet'
 }}))
 assert.deepEqual(calls.map(c=>c.req.stage),['distinguish_actor','distinguish_actor','check_appearance','check_appearance'])
 assert.deepEqual(calls.slice(2).map(c=>c.role),['primary','review'])
 assert.deepEqual(calls.slice(2).map(c=>c.req.images),[[{id:110}],[{id:133}]])
 for(const {req} of calls.slice(2)){
  for(const word of [source.name,'tool box',event.line,shot.observation.last,'HOLDER','HELMET'])assert(!req.prompt.includes(word))
  for(const label of ['light clothing','dark clothing','dark hair','short hair','bald','unclear'])assert(req.choices.includes(label))
 }
 assert.equal(result.line,'The helmeted woman raises and extends the tool box.')
 assert.deepEqual(result.speaker.appearance.frames,event.motion.frames.slice(0,2))
 assert.equal(result.speaker.verified,true)
 assert.equal(result.seen,event.seen)
 assert.equal(result.steps.at(-1),'check_appearance')
})

test('Two unclear role readings limit the check to coarse clothing contrast',async()=>{
 for(const [reply,label] of [['dark clothing','figure in dark clothes'],['light clothing','figure in light clothes']]){
  const result=await clarifyActor(context({event:{...mover,reason:'second_view'},
   ask:async req=>req.stage==='distinguish_actor'?read('MOVER','UNCLEAR','PERSON','ONE'):reply}))
  assert.deepEqual(result.speaker.appearance.frames,[98,151])
  assert.equal(result.line,'A '+label+' steps back from the gate.')
 }
 const unconfirmed=await clarifyActor(context({event:{...mover,reason:'second_view'},
  ask:async req=>req.stage==='distinguish_actor'?read('MOVER','UNCLEAR','PERSON','ONE'):'bald'}))
 assert.equal(unconfirmed.line,mover.line)
 assert.equal(unconfirmed.speaker.verified,false)
})

test('The stills cannot overrule an earlier detail or a disagreement, even with two matching replies',async()=>{
 for(const replies of [['long hair','long hair'],['hood','dark hair'],['hood','unclear'],
  ['unclear','unclear'],['hood',null],['hood','hood\nlight clothing']]){
  const result=await clarifyActor(context({ask:async(req,role)=>req.stage==='distinguish_actor'?
   read('HOLDER',role==='primary'?'HOOD':'UNCLEAR'):replies.shift()}))
  assert.equal(result.speaker.verified,false)
  assert.equal(result.line,event.line)
  assert.equal(replies.length,0)
 }
})

test('Rejected roles and invalid or future lift samples cannot trigger an appearance request',async()=>{
 for(const [other,ids] of [[read('MOVER','UNCLEAR')],[read('HOLDER','UNCLEAR','MAN')],
   [read('HOLDER','UNCLEAR','WOMAN','ALIKE')],[read('HOLDER','SHORT_HAIR')],
   [read('HOLDER','UNCLEAR'),[110,169]],[read('HOLDER','UNCLEAR'),[95,133]],
   [read('HOLDER','UNCLEAR'),[133,133]]]){
  let count=0
  const input=ids?{...event,motion:{...event.motion,frames:ids}}:event
  const result=await clarifyActor(context({event:input,ask:async(_req,role)=>{
   count++
   return role==='primary'?read():other
  }}))
  assert.equal(count,2)
  assert.equal(result.line,event.line)
  assert.equal(result.speaker.appearance,undefined)
 }
})
