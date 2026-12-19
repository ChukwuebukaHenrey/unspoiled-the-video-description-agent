import test from 'node:test'
import assert from 'node:assert/strict'
import {actionRequest,contextFrame,describeParticipants,faithfulLine,handsRequest,parseHands,
 parseWork,readPreparation,resolveHands,resolveWork,workRequest} from './story-actions.mjs'
import {reconcileScene} from './story-continuity.mjs'
import {scheduleProposals,schedule} from './story-timing.mjs'
import {reviewed} from './story-http.mjs'

const work='ACTOR: WOMAN\nTOOL: pitcher\nTARGET: glass\nACTION: POUR'
const transfer='HOLDER: WOMAN\nRECIPIENT: MAN\nSTATE: TRANSFER'
const offer='HOLDER: WOMAN\nRECIPIENT: UNKNOWN\nSTATE: EXTEND'
const observed=parseWork(work)
const prep=resolveWork([observed,observed])
const held={state:'TRANSFER',item:'glass'}
const put=resolveHands([parseHands(transfer),parseHands(transfer)],held)
const source={name:'Morgan',reveal:15,duration:30}
const context={index:0,start:0,end:60,frames:[1,15,30,45,58],observation:{first:'Two people. One holds something.'}}
const reaction={index:1,start:60,end:96,frames:[62,67,78,87,93],observation:{first:'A face.',action:'Lips move.'}}
const shot={index:2,start:96,end:168,frames:[98,114,133,152,165],observation:{first:'An unverified claim.'}}
const receiving={index:3,start:168,end:240,frames:[170,184,205,220,236]}
const shots=[context,reaction,shot,receiving]
const event={index:2,begin:4,end:7,steps:['revise'],decision:'HOLD',seen:6.875,reason:'invalid_draft'}
const first='The woman pours from a pitcher into a glass.'
const next='The woman hands the glass to the man.'
const record={kind:'inventory',index:2}
const ctx={
 shot,shots,event,record,source,stop:()=>false,invoke:(_,fn)=>fn(),
 track:async ns=>({tracks:40,images:ns.map(String)}),
 images:ns=>ns.map(n=>({type:'image_url',n})),
 ask:async r=>r.stage==='read_preparation'?work:first
}
const current={index:3,begin:7,end:10,steps:[],decision:'PROPOSE',seen:8.55,contact:held,line:'A man takes the glass.'}
const give={...ctx,event:current,shot:receiving,record:{kind:'exchange',views:[{facts:{item:'glass'}},{facts:{item:'glass'}}]},
 ask:async r=>r.stage==='identify_participants'?transfer:next}

test('Blind visual requests do not include the script, a role assignment or any candidate objects',()=>{
 for(const role of ['primary','review']){
  const request=workRequest(['context'],['current'],role)
  const text=JSON.stringify(request).toLowerCase()
  for(const item of ['glass','pitcher','bowl','ladle','receiver','telephone','sintel','pot '])assert(!text.includes(item))
  assert.deepEqual(request.images,['context','current'])
 }
 const hands=handsRequest(['context'],['current'],'glass')
 assert(hands.prompt.includes('glass')&&!hands.prompt.includes('pitcher'))
 assert(!actionRequest(prep).prompt.includes(first))
})
test('Invalid, duplicated or identical object slots cannot confirm a preparation',()=>{
 for(const raw of [null,'',work+'\nTARGET: hand',work.replace('WOMAN','MORGAN'),
  work.replace('glass','pitcher'),work.replace('pitcher','unknown'),work.replace('POUR','POT')]){
  assert.equal(parseWork(raw),undefined)
 }
 assert.equal(parseHands(transfer+'\nSTATE: UNKNOWN'),undefined)
 assert.equal(parseHands(transfer.replace('MAN','NAME')),undefined)
 assert(!resolveWork([observed,undefined]))
 for(const change of [{item:'cup'},{other:'funnel'},{action:'STIR'}])assert(!resolveWork([observed,{...observed,...change}]))
 assert.equal(resolveWork([observed,{...observed,actor:'UNKNOWN'}]).actor,'person')
})
test('Only a recent earlier interaction and two current views can establish preparation',async()=>{
 const seen=[]
 const proposal=await readPreparation({...ctx,ask:async req=>{
  if(req.stage==='read_preparation')seen.push(req.images)
  return ctx.ask(req)
 }})
 assert.equal(proposal.line,first)
 assert.equal(proposal.seen,114/24)
 assert.equal(proposal.contact.actor,'woman')
 assert.equal(proposal.contact.item,'glass')
 assert.equal(seen.length,2)
 for(const frames of seen){
  assert(frames.some(i=>i.n===30))
  assert(frames.every(i=>!i.n||i.n<=114))
  assert.deepEqual(frames.filter(i=>i.image_url).map(i=>i.image_url.url.split(',')[1]),['98','114'])
 }
 assert.equal(contextFrame(shots,shot),30)
 assert(!contextFrame([{...context,end:125},reaction,shot],shot))
 assert(!contextFrame([context,{...reaction,observation:null},shot],shot))
 assert(!contextFrame(shots,{...shot,start:400}))
 assert.equal(event.decision,'HOLD')
})
test('A tool alone, missing optical flow or conflicting close views cannot produce a confident line',async()=>{
 for(const options of [{track:async()=>({tracks:0})},{track:async()=>{throw Error('No camera')}},
  {ask:async()=>undefined},{ask:async()=>work.replace('POUR','UNKNOWN')},
  {ask:async(r,role)=>r.stage==='check_relation'?'UNKNOWN':role==='review'?work:work.replace('glass','cup')},
  {ask:async(r,role)=>r.stage==='check_relation'?role==='primary'?'glass':'cup':role==='review'?work:work.replace('glass','cup')},
  {record:{kind:'extension'}},{event:{...event,reason:'protected_or_invalid'}}]){
  assert.equal(await readPreparation({...ctx,...options}),undefined)
 }
 await assert.rejects(readPreparation({...ctx,stop:()=>true}),/Stopped/)
})
test('Disagreement can trigger a blinded confirmation on close crops without the later exchange',async()=>{
 const inspected=[]
 const result=await readPreparation({...ctx,ask:async (req,role)=>{
  if(req.stage==='read_preparation')return role==='primary'?work:work.replace('glass','cup')
  if(req.stage==='check_relation'){
   inspected.push(req)
   return 'glass'
  }
  return first
 }})
 assert.equal(inspected.length,2)
 assert.deepEqual(inspected[0].choices,[...inspected[1].choices].reverse())
 assert(inspected.every(r=>r.images.every(i=>i.n===undefined)))
 assert.equal(result.line,first)
})
test('Narration must preserve direction, both objects, disclosure policy and a valid sentence',()=>{
 const legal=(text,facts=prep)=>faithfulLine(text,facts,source,4.75)
 assert(legal(first))
 assert(legal('The woman fills the glass with a pitcher.'))
 for(const s of ['The pitcher moves.','The woman pours from the glass into the pitcher.',
  'The woman pours water from a pitcher into the glass.', 'The woman pours a pitcher into a glass.',
  'The man pours from a pitcher into a glass.', 'The woman fills the pitcher with a glass.',
  'The woman stirs a glass with the pitcher.','Morgan fills a glass with a pitcher.','HOLD','']){
  assert(!legal(s),s)
 }
 assert(!legal('The woman pours from a pitcher into Morgan.',{...prep,item:'morgan'}))
 assert(legal(next,put))
 assert(legal('The woman passes the man the glass.',put))
 for(const s of ['The man gives the glass to the woman.','The woman takes a glass from the man.',
  'The woman puts down a glass.','The woman hands the pitcher to the man.','The woman hands him the glass.'])assert(!legal(s,put),s)
})
test('A transfer with direction can follow a verified preparation without borrowing a later fact',async()=>{
 const previous=await readPreparation(ctx),copy=structuredClone(previous)
 const proposed=await describeParticipants(give,previous)
 assert.deepEqual(previous,copy)
 assert.equal(proposed.line,next)
 assert(proposed.contact.history)
 assert.equal(proposed.seen,current.seen)
 const {events}=reconcileScene({shots:[shot,receiving]},{events:[event,current]},{events:[previous,proposed]},source)
 assert.equal(events[1].contact.previousIndex,2)
 assert.equal(events[1].contact.holder,'recipient')
 assert.equal(events[0].line,first)
 assert.equal(events[0].seen,4.75)
})
test('An extended item stays with its holder even if the writer invents a transfer',async()=>{
 const v=parseHands(offer),c={state:'EXTEND',item:'key'}
 const f=resolveHands([v,v],c)
 assert(faithfulLine('The woman holds out the key.',f,source,3))
 assert(!faithfulLine('The woman hands the key to the man.',f,source,3))
 assert(!resolveHands([v,parseHands(transfer)],c))
 assert(!resolveHands([v,v],held))
 const e={...current,contact:c,line:'A hand holds out the key.'}
 const out=await describeParticipants({...give,event:e,ask:async r=>r.stage==='identify_participants'?offer:'The woman hands the key to the man.'})
 assert.equal(out.line,e.line)
 assert.equal(out.contact.state,'EXTEND')
})
test('A role reversal or an absent witness keeps the independent handoff instead of merging it',async()=>{
 const previous=await readPreparation(ctx)
 const reversed=transfer.replace('HOLDER: WOMAN','HOLDER: MAN')
 for(const answer of [reversed,offer,transfer.replace('RECIPIENT: MAN','RECIPIENT: UNKNOWN'),null]){
  const out=await describeParticipants({...give,ask:async()=>answer},previous)
  assert.equal(out.line,current.line)
  assert(!out.contact.history)
 }
 const images=[]
 await describeParticipants({...give,images:ns=>{images.push(...ns);return ctx.images(ns)}},previous)
 assert(images.includes(133))
 assert(!images.some(n=>n>205))
})
test('An action that cannot fit before the cut cannot start on the next shot',async()=>{
 const e={...await readPreparation(ctx),seconds:1.4}
 const sourceTimeline={frames:360,speech:[[4,7.15]]}
 for(const mode of ['standard','adaptive','extended'])assert.equal(scheduleProposals(sourceTimeline,[e],mode).cues.length,0)
 const approved=reviewed(source,[e],[{...e,approved:true}])[0]
 assert.equal(schedule(sourceTimeline,[{...approved,seconds:e.seconds}]).cues.length,0)
 const natural=scheduleProposals({frames:360,speech:[]},[{...e,seen:6.8}])
 assert(natural.cues[0].pause>0)
 assert(natural.cues[0].at<7*24)
})
test('An older view can corroborate one specific holder but cannot settle contrary participants',()=>{
 const prior={decision:'PROPOSE',contact:{state:'USE',actor:'woman',item:'glass'}}
 const specific=parseHands(transfer)
 const missing={...specific,actor:'UNKNOWN'}
 assert.equal(resolveHands([missing,specific],held,prior).actor,'woman')
 assert(!resolveHands([specific,{...specific,actor:'MAN'}],held,prior))
 assert(!resolveHands([missing,missing],held,prior))
 assert(!resolveHands([specific,{...specific,action:'TOUCH'}],held,prior))
})
test('Two different disagreements need separate visual confirmations, each with an abstain option',async()=>{
 const asks=[]
 const result=await readPreparation({...ctx,ask:async(r,role)=>{
  if(r.stage==='read_preparation')return role==='primary'?work:work.replace('glass','cup').replace('POUR','STIR')
  if(r.stage==='check_relation'){
   asks.push(r.choices)
   return r.choices.includes('cup')?'glass':'POUR'
  }
  return first
 }})
 assert.equal(asks.length,4)
 assert(asks.every(options=>options.includes('UNKNOWN')))
 assert.equal(result.line,first)
 assert.equal(result.seen,4.75)
})
test('Other actions must keep tools and targets in their own roles',()=>{
 for(const [action,other,item,line] of [
  ['POSITION','brush','card','The woman holds the brush above the card.'],
  ['CUT','knife','bread','The woman cuts the bread with the knife.'],
  ['APPLY','brush','card','The woman applies the brush to a card.'],
  ['STIR','spoon','mixture','The woman stirs the mixture with a spoon.'],
  ['SCOOP','shovel','barrel','The woman scoops from a barrel with a shovel.']
 ]){
  const facts={action,actor:'woman',item,other}
  assert(faithfulLine(line,facts,source,2),line)
  assert(!faithfulLine(line,{...facts,item:other,other:item},source,2))
 }
})
test('Pour guidance carries separate endpoints and never permits the implement as the substance',()=>{
 const prompt=actionRequest(prep).prompt
 assert(prompt.includes('"from":"pitcher"')&&prompt.includes('"into":"glass"'))
 assert(!prompt.includes(first))
 assert(faithfulLine('The woman pours liquid from the pitcher into the glass.',prep,source,2))
 assert(!faithfulLine('The woman pours the pitcher into the glass.',prep,source,2))
 assert(!faithfulLine('The woman pours juice from the pitcher into the glass.',prep,source,2))
})
test('A match for an anonymous actor can only use an earlier interaction and the current opening',async()=>{
 for(const agrees of [true,false]){
  const result=await readPreparation({...ctx,ask:async(r,role)=>{
   if(r.stage==='read_preparation')return work.replace('WOMAN','PERSON')
   if(r.stage==='match_active_person'){
    assert.deepEqual(r.images.filter(x=>x.n).map(x=>x.n),[30,98])
    assert(!r.prompt.includes('glass'))
    return agrees||role==='primary'?'WOMAN':'PERSON'
   }
   return agrees?first:first.replace('woman','person')
  }})
  assert.equal(result.contact.actor,agrees?'woman':'person')
  assert.equal(result.seen,4.75)
 }
})
test('Endpoint recovery matches independent confirmed roles only after an established transfer',async()=>{
 const previous=await readPreparation(ctx)
 const reference='FIRST: WOMAN\nLAST: MAN\nCHANGE: DIFFERENT'
 for(const second of [reference,reference.replace('DIFFERENT','UNKNOWN'),reference.replace('DIFFERENT','SAME'),reference.replace('WOMAN','MAN'),null]){
  const visited=[]
  const result=await describeParticipants({...give,ask:async (r,role)=>{
   visited.push(r.stage)
   if(r.stage==='identify_participants')return offer.replace('EXTEND','TOUCH')
   if(r.stage==='compare_holders_at_endpoints'){
    assert.deepEqual(r.images.filter(v=>v.n).map(v=>v.n),[133,205])
    return role==='primary'?reference:second
   }
   return next
  }},previous)
  assert.equal(result.line,second===reference?next:current.line)
  assert.equal(visited.includes('narrate_action'),second===reference)
 }
 const stages=[]
 const offered={...current,contact:{...held,state:'EXTEND'}}
 await describeParticipants({...give,event:offered,ask:async r=>{stages.push(r.stage);return transfer}},previous)
 assert(!stages.includes('compare_holders_at_endpoints'))
})
test('Generation constrains phrases while leaving the complete line to the model',()=>{
 const {responseGrammar,prompt}=actionRequest(prep)
 assert(responseGrammar.includes('determiner')&&responseGrammar.includes('HOLD'))
 assert(!responseGrammar.includes(first)&&!prompt.includes(first))
 for(const line of ['The woman pours FROM the pitcher INTO the glass.','The woman pours from pitcher into glass.',
  'Woman pours from the pitcher into a glass.','The woman pours from a pitcher into glass.']){
  assert(!faithfulLine(line,prep,source,4))
 }
 assert(faithfulLine('The woman pours from the pitcher into the glass.',prep,source,4))
 assert(faithfulLine('The woman uses a pitcher to fill the glass.',prep,source,4))
})
