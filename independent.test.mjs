import assert from 'node:assert/strict'
import test from 'node:test'
import {confirmIndependent} from './story-review.mjs'

const account=(visible,action)=>'VISIBLE: '+visible+'\nACTION: '+action
const draft='The boy opens the book.'
const fresh='The boy opens a book.'
const independent=account('boy, book',fresh)

function setup(read=independent,choice='DRAFT'){
 const event={index:1,begin:1,end:4,seen:3.75,steps:['compare_draft_to_film'],
  decision:'PROPOSE',priority:'main',reason:'second_view',line:draft}
 const shot={index:1,start:24,end:96,frames:[26,40,57,72,90],observation:{
  first:'A boy holds a book near a suitcase.',last:'The book is open.',action:draft}}
 const source={name:'Marcellus',title:'The Copper Staircase',duration:8,reveal:6}
 const calls=[],frames=[],spans=[]
 const ctx={event,shot,source,images:indices=>{frames.push(...indices);return [...indices]},
  invoke:async(name,fn,attributes)=>{
   const span={name,...attributes}
   spans.push(span)
   return fn({setAttribute:(k,v)=>span[k]=v,setAttributes:attrs=>Object.assign(span,attrs)})
  },
  ask:async(request,role)=>{
   calls.push({role,...request})
   const answer=request.stage==='read_independent'?read:choice
   if(answer instanceof Error)throw answer
   return answer
  }}
 return {ctx,calls,frames,spans}
}

function withheld(result){
 assert.equal(result.decision,'HOLD')
 assert.equal(result.line,undefined)
 assert.equal(result.approved,undefined)
}

test('An accepted draft gets a fresh chronological review before a constrained text decision',async()=>{
 for(const choice of ['DRAFT','FRESH','HOLD']){
  const {ctx,calls,frames,spans}=setup(independent,choice)
  const original=structuredClone(ctx.event)
  const result=await confirmIndependent(ctx)
  assert.deepEqual(calls.map(c=>[c.stage,c.role]),[['read_independent','review'],['compare_accounts','primary']])
  assert.deepEqual(frames,[26,40,57,72,90])
  assert.deepEqual(calls[0].images,frames)
  assert.doesNotMatch(JSON.stringify(calls[0]),/boy|book|suitcase|Marcellus|Copper Staircase/i)
  assert.equal(calls[1].images,undefined)
  assert.deepEqual([...calls[1].choices].sort(),['DRAFT','FRESH','HOLD'])
  assert.doesNotMatch(calls[1].prompt,/Marcellus|Copper Staircase/i)
  assert.doesNotMatch(JSON.stringify(spans),/boy|book|suitcase|Marcellus|Copper Staircase/i)
  assert.deepEqual(ctx.event,original)
  assert.equal(result.seen,original.seen)
  assert.equal(result.approved,undefined)
  if(choice==='HOLD')withheld(result)
  else{
   assert.equal(result.decision,'PROPOSE')
   assert.equal(result.line,choice==='DRAFT'?draft:fresh)
  }
 }
})

test('A fresh observer cannot corroborate an extra object using its own inventory',async()=>{
 const read=account('boy, book, pencil','The boy opens a book with a pencil.')
 for(const answer of ['DRAFT','FRESH']){
  const {ctx,calls}=setup(read,answer)
  const result=await confirmIndependent(ctx)
  assert.deepEqual([...calls[1].choices].sort(),['DRAFT','HOLD'])
  if(answer==='DRAFT')assert.equal(result.line,draft)
  else withheld(result)
 }
})

test('A draft cannot corroborate an extra object using its own first-frame notes',async()=>{
 for(const answer of ['DRAFT','FRESH']){
  const {ctx,calls}=setup(independent,answer)
  ctx.event.line='The boy opens a book near a suitcase.'
  const result=await confirmIndependent(ctx)
  assert.deepEqual([...calls[1].choices].sort(),['FRESH','HOLD'])
  if(answer==='FRESH')assert.equal(result.line,fresh)
  else withheld(result)
 }
})

test('An omitted concrete detail can come from a fresh view when the first observer also saw it',async()=>{
 const action='The woman lifts a shopping bag.'
 const {ctx,calls}=setup(account('woman, shopping bag',action),'FRESH')
 ctx.shot.observation={first:'A woman stands beside a shopping bag.',last:'The bag is raised.',action}
 ctx.event.line='The woman lifts a bag.'
 const result=await confirmIndependent(ctx)
 assert.equal(result.line,action)
 assert.equal(result.approved,undefined)
 assert.ok(calls[1].choices.includes('FRESH'))
})

test('Two incompatible accounts of an ordinary action cannot endorse each other',async()=>{
 const {ctx,calls}=setup(account('boy, window','The boy opens a window.'))
 withheld(await confirmIndependent(ctx))
 assert.ok(!calls[1]||calls[1].choices.every(c=>c==='HOLD'))
})

test('Even a complete inventory cannot settle a reversal of direction, actor, or object',async()=>{
 for(const [a,b] of [
  ['The woman lifts the bag.','The woman lowers the bag.'],
  ['The boy opens the book.','The boy closes the book.'],
  ['The woman pushes the man.','The man pushes the woman.'],
  ['The boy holds a red bag.','The boy holds a blue bag.'],
  ['The man raises the bag.','The woman raises the bag.']
 ]){
  const {ctx,calls}=setup(account('man, woman, boy, red bag, blue bag, book',b))
  ctx.event.line=a
  ctx.shot.observation={first:'A boy, a woman and a man stand by a book, a red bag and a blue bag.',action:a}
  withheld(await confirmIndependent(ctx))
  assert.equal(calls.length,1,a+' versus '+b)
 }
})

test('Compatible lift wording can pass, including a three-frame or four-frame shot',async()=>{
 for(const indices of [[26,57,90],[26,40,72,90]]){
  const {ctx,calls,frames}=setup(account('woman, bag','A woman raises a bag.'))
  ctx.shot.frames=indices
  ctx.shot.observation={first:'A woman bends down.',action:'The woman lifts a bag.'}
  ctx.event.line='The woman lifts the bag.'
  const result=await confirmIndependent(ctx)
  assert.deepEqual(frames,indices)
  assert.ok(calls[1].choices.includes('DRAFT'))
  assert.equal(result.line,ctx.event.line)
  assert.equal(result.approved,undefined)
 }
})

test('Missing, malformed, ambiguous and unavailable readings fail closed',async()=>{
 for(const read of ['HOLD',null,'KEEP','ACTION: '+fresh,'VISIBLE: boy, book',
  independent+'\nACTION: The boy closes the book.',independent+'\nOTHER: data',
  account('boy, book','The boy might open a book.'),new Error('No picture')]){
  const {ctx}=setup(read)
  withheld(await confirmIndependent(ctx))
 }
 for(const choice of [null,'KEEP','FRESH\nDRAFT','DRAFT plus another detail',new Error('No reply')]){
  const {ctx}=setup(independent,choice)
  withheld(await confirmIndependent(ctx))
 }
})

test('Hidden identities in an independent reply cannot be narrated or passed to the comparator',async()=>{
 const {ctx,calls,spans}=setup(account('Marcellus, book','Marcellus opens a book.'),'FRESH')
 ctx.shot.observation.first='Marcellus holds a book.'
 withheld(await confirmIndependent(ctx))
 assert.doesNotMatch(JSON.stringify({calls,spans}),/Marcellus|Copper Staircase/i)
})

test('Protected notes are excluded even when both candidate lines are safe',async()=>{
 const {ctx,calls}=setup()
 ctx.shot.observation.first='Marcellus sits by the book.'
 const result=await confirmIndependent(ctx)
 assert.equal(result.line,draft)
 assert.equal(calls.length,2)
 assert.doesNotMatch(JSON.stringify(calls),/Marcellus|Copper Staircase/i)
 const hidden=setup()
 hidden.ctx.event.line='Marcellus opens the book.'
 withheld(await confirmIndependent(hidden.ctx))
 assert.deepEqual(hidden.calls,[])
})

test('No out-of-shot, future, duplicate or unordered frames can enter independent review',async()=>{
 for(const indices of [[23,40,57,72,90],[26,40,57,72,91],[26,40,57,72,96],
  [26,57,40,72,90],[26,40,40,72,90],[26,40.5,57,72,90],[26,90],[26,39,40,57,72,90]]){
  const {ctx,calls,frames}=setup()
  ctx.shot.frames=indices
  withheld(await confirmIndependent(ctx))
  assert.deepEqual(calls,[])
  assert.deepEqual(frames,[])
 }
})

test('Cancellation before or during a read prevents further model calls',async()=>{
 for(const limit of [0,1,2]){
  const {ctx,calls}=setup()
  ctx.stop=()=>calls.length>=limit
  await assert.rejects(confirmIndependent(ctx),/Stopped/)
  assert.equal(calls.length,limit)
 }
})

test('Other decisions and evidence paths bypass the independent review without consuming inference',async()=>{
 for(const changes of [{decision:'HOLD'},{decision:'QUIET'},{reason:'reviewer_edit'},
  {reason:'verified_draft'},{reason:'recovered'},{reason:'observed_contact'},
  {contact:{state:'EXTEND'}},{approved:true},{approved:false}]){
  const {ctx,calls,frames,spans}=setup()
  Object.assign(ctx.event,changes)
  assert.equal(await confirmIndependent(ctx),ctx.event)
  assert.deepEqual([calls,frames,spans],[[],[],[]])
 }
})
