import {permitted} from './story-agent.mjs'
import {head} from './story-objects.mjs'

// Possession in the last frame cannot prove a transfer. Use number
// normalization only to decide whether a disputed object merits another view.
const singular=w=>w?.replace(/ies$/,'y').replace(/(?<!s)s$/,'')
const tokens=s=>s.toLowerCase().match(/[a-z]+/g)||[]
const doubt=/\b(?:no|not|neither|never|without|might|maybe|unknown|unclear|possibly|appears?|seems?|tries|almost|both|still|refuses?|keeps?|jointly|together)\b/i
const format=/^The ([a-z]+) holds (?:an?|the) ([a-z]+(?: [a-z]+)?)\.$/
const grammar=[
 'root ::= "HOLD" | "The " word " holds " ("a " | "an " | "the ") word (" " word)? "."',
 'word ::= [a-z]{2,18}'
].join('\n')

// Two observers may disagree on where one piece came from (a lift or a
// handoff) while naming the same person who picked it up. Use this only
// to request independent close views, never to settle the origin.
function liftRecipient(pair,{last,action},item,color){
 const role=pair[0].facts.other
 if(!color||!role||role!==pair[1].facts.other||!/^[a-z]+(?: [a-z]+)?$/.test(role))return
 const actor=role.split(' ')[0]
 if(!head(actor)||/^(?:he|she|they|one|someone)$/.test(actor))return
 const group=pair.map(v=>head(v.facts.item)).find(w=>w!==item)
 if(!group||doubt.test(action))return
 // Exclude shared contact. An unrelated group pose can be a separate clause.
 const clauses=last.toLowerCase().split(/[,;]/).map(s=>s.trim())
 const held=clauses.filter(s=>/\b(?:holds|grips|grasps)\b/.test(s))
 if(held.length!==1||doubt.test(held[0])||clauses.some(s=>
    doubt.test(s)&&(!/^both\b/.test(s)||tokens(s).map(singular).includes(item)||
    /\b(?:hold|grip|grasp|touch|shar|support|carry|handl|reach|tak|keep|clutch|pull)\w*\b/.test(s))))return
 const grip=/\b([a-z]+) (?:now )?(?:holds|grips|grasps) (?:the )?([a-z]+)(?= in | with |[.]?$)/.exec(held[0])
 const receipt=/\b([a-z]+) (?:takes|receives|accepts) (?:the )?([a-z]+)[.]?$/.exec(action.toLowerCase())
 if(![grip,receipt].every(m=>m?.[1]===actor&&m[2]===group))return
 for(const {facts} of pair){
  const text=' '+tokens(facts.line).join(' ')+' '
  const verbs=facts.state==='LIFT'?['lifts','raises','picks up']:['takes','receives','accepts']
  const verb=verbs.find(v=>text.includes(' '+role+' '+v+' '))
  if(!verb||!text.includes(' '+color+' '+item+' '))return
  const target=text.split(' '+role+' '+verb+' ')[1].replace(/^(?:the|an?|one) /,'')
  if(![item,color+' '+item,'it'].some(t=>target.startsWith(t+' ')))return
 }
 return actor
}

function candidate(ctx){
 const {event,record,shot}=ctx
 const lift=event.reason==='different_state'
 if(event.decision!=='HOLD'||(!lift&&event.reason!=='no_movement')||event.line||event.approved!==undefined||
    record?.kind!=='exchange'||record.index!==event.index||shot.index!==event.index||
    record.views?.length!==2||record.attempts?.length!==2||!shot.observation)return
 const pair=record.views
 const {last,action}=shot.observation
 if(!last||!action||(!lift&&doubt.test(last+' '+action))||!/\b(?:holds|grips|grasps)\b/i.test(last)||
    !/\b(?:takes|accepts|receives|gives|passes|hands over)\b/i.test(action))return
 const frame=shot.frames[2],seen=Math.ceil(frame*1000/24)/1000
 if(!Number.isInteger(frame)||!Number.isInteger(shot.frames[1])||
    shot.frames[1]<shot.start||frame<=shot.frames[1]||frame>=shot.end||!Number.isFinite(event.seen)||
    seen>event.seen||event.seen>=event.end||event.seen>=shot.end/24||
    !['primary','review'].every(role=>pair.some(v=>v.role===role))||
    !['TRANSFER',lift?'LIFT':'NONE'].every(state=>pair.some(v=>v.facts?.state===state))||
    pair.some(v=>v.seen!==seen||v.frames?.at(-1)!==frame||v.frames.at(-2)!==shot.frames[1]||
     !v.facts.line||doubt.test(v.facts.line)))return
 const item=singular(head(pair[0].facts.item))
 if(!item||item!==singular(head(pair[1].facts.item))||
    ![last,action].every(s=>tokens(s).map(singular).includes(item)))return
 const colors=pair.map(v=>v.facts.item.split(' ')[0])
 const color=colors[0]===colors[1]&&/^(red|orange|yellow|green|blue|purple|pink|white|black|brown|gray|grey)$/.test(colors[0])?colors[0]:undefined
 if(lift){
  const actor=liftRecipient(pair,shot.observation,item,color)
  const check={frame,item,color,actor,lift}
  return actor&&reachWindow(ctx,check)?check:undefined
 }
 const match=/\b([a-z]+) (?:now )?(?:holds|grips|grasps) (?:an? |the )?([a-z]+(?: [a-z]+)?)(?=[,.;]|$)/i.exec(last)
 const actor=match?.[1].toLowerCase()
 if(!actor||!head(actor)||!tokens(action).includes(actor)||head(match[2])!==item||
    pair.some(v=>!tokens(v.facts.line).includes(actor)))return
 return {frame,item,color,actor}
}

// A group can stay in the original holder's grasp while one piece moves.
// A singular/plural discrepancy only buys another look, never a release.
function reachWindow({shot,record,event},{item,color,actor,lift}){
 const [first,held,last]=shot.frames
 const notes=shot.observation
 if(!color||typeof notes.first!=='string'||doubt.test(notes.first)||
    !Number.isInteger(shot.start)||shot.start<0||first<shot.start||held-first<4||
    !Number.isFinite(event.begin)||event.begin>first/24||
    shot.frames.some((f,i)=>!Number.isInteger(f)||f/24>event.seen||(i&&f<=shot.frames[i-1]))||
    record.views.some(v=>v.frames.length!==3||v.frames[0]!==first))return
 const labels=record.views.map(v=>v.facts.item)
 const group=labels.find(s=>s!==color+' '+item)
 if(!group||!labels.includes(color+' '+item))return
 if(lift){
  const offer=/\b(?:offers|offering|holds out) (?:the )?([a-z]+ [a-z]+)\b/.exec(notes.first.toLowerCase())
  if(offer?.[1]!==group||!tokens(notes.first).includes(actor))return
  return [first,Math.round((first+held)/2),held,last]
 }
 const original=/\b([a-z]+) (?:holds|grips|grasps) (?:the )?([a-z]+ [a-z]+)\b/i.exec(notes.first.toLowerCase())
 const receiver=/\b([a-z]+) (?:takes|receives|accepts) (?:an? |the |one )?([a-z]+(?: [a-z]+)?) from (?:the )?([a-z]+)\b/.exec(notes.action.toLowerCase())
 if(!original||original[2]!==group||original[1]===actor||receiver?.[1]!==actor||
    ![item,color+' '+item].includes(receiver[2])||receiver[3]!==original[1]||
    [actor,original[1]].some(s=>!head(s)||/^(he|she|they|one|someone)$/.test(s)))return
 // The final two close-ups already show a grip. Look between the
 // opening and the first grip, keeping both parties in the wide view.
 return [first,Math.round((first+held)/2),held,last]
}

const reachGrammar=[
 'root ::= "HOLD" | "START: " ("EMPTY" | "HELD" | "UNCLEAR") "\\nMOTION: " ("REACH" | "STILL" | "OTHER" | "UNCLEAR") "\\nEND: " ("SPLIT" | "SHARED" | "ALL" | "OTHER" | "UNCLEAR") "\\nLINE: " line',
 'line ::= "HOLD" | "The " word " reaches out and grips one " word " object."',
 'word ::= [a-z]{2,18}'
].join('\n')

async function inspectReach(ctx,check,grip){
 const {sample,ask,images,invoke,source,stop=()=>false}=ctx
 const frames=sample&&reachWindow(ctx,check)
 if(!frames||grip.fact.item!==check.color+' object')return grip
 const stage='inspect_reach',base={...grip,steps:[...grip.steps,stage]}
 return invoke(stage,async span=>{
  let reads=0
  const finish=line=>{
   span?.setAttributes({'story.reads':reads,'story.verified':!!line})
   return line?{...base,line,reason:'verified_reach',motion:{kind:'reach',frames,verified:true}}:base
  }
  try{
   if(stop())throw Error('Stopped')
   await sample(frames)
   if(stop())throw Error('Stopped')
   const wide=images(frames)
   let line
   for(const role of ['primary','review']){
    const raw=await ask({stage,images:wide,responseGrammar:reachGrammar,prompt:
     'Four frames in time order. Track the subject holding ONE separate item at the end. '+
     (role==='review'?'Trace that item backward to check it was not already held. ':'')+
     'START: EMPTY only for an initially empty grip, HELD if already holding it. MOTION: REACH only if that subject visibly reaches toward the item in the middle, not if another moves it or the camera shifts. END: SPLIT if that subject grips one piece and another still holds the rest, SHARED for joint contact, ALL for the entire group. Use UNCLEAR for hidden contact. LINE: HOLD unless EMPTY, REACH and SPLIT are all clear. Otherwise use a single common noun for the subject (species for animals) and the color of the item. No names.'},role)
    if(stop())throw Error('Stopped')
    reads++
    const match=typeof raw==='string'&&/^START: EMPTY\nMOTION: REACH\nEND: SPLIT\nLINE: (The ([a-z]+) reaches out and grips one ([a-z]+) object\.)$/.exec(raw)
    if(!match||match[2]!==check.actor||match[3]!==check.color||!permitted(source,match[1],grip.seen))return finish()
    line=match[1]
   }
   // Preserve the endpoint and its original clock. No new owner or giver
   // is entered into memory, even when both readers see the reach.
   return finish(line)
  }catch{if(stop())throw Error('Stopped');return finish()}
 },{'story.shot':grip.index,'story.evidence_frame':frames.at(-1)})
}

export async function inspectPossession(ctx){
 const {event,shot,source,ask,images,invoke,stop=()=>false}=ctx
 const check=candidate(ctx)
 if(!check)return event
 const {frame,item,color,actor}=check
 const stage='inspect_possession',steps=[...event.steps,stage]
 const hold={...event,steps}
 if(stop())throw Error('Stopped')
 const grip=await invoke(stage,async span=>{
  const reads=[]
  for(const role of ['primary','review']){
   try{
    // Two close views from the disputed prefix, without the earlier
    // answers or subject labels. A color can stand in for an uncertain object.
    const line=await ask({stage,images:images([shot.frames[1],frame],'detail'),
     prompt:'Give a short audio description for a blind viewer. Which foreground person or animal visibly grips one separate item against its body throughout these two close-ups? Identify the holder by a single common noun, using the species for an animal. Describe the item only by color. Omit surrounding objects. Use exactly this format: The [holder] holds a [color] object. Reply HOLD if uncertain.',
     responseGrammar:grammar},role)
    if(stop())throw Error('Stopped')
    const match=typeof line==='string'&&format.exec(line)
    if(!match||doubt.test(line)||!permitted(source,line,event.seen)||
       !(match[2]===item||color&&[color+' object',color+' '+item].includes(match[2]))||
       match[1]!==actor)break
    reads.push({line,actor:match[1],object:match[2]})
   }catch{if(stop())throw Error('Stopped');break}
  }
  const [a,b]=reads
  const agreed=!!b&&a.actor===b.actor&&a.object===b.object
  span?.setAttributes({'story.decision':agreed?'PROPOSE':'HOLD','story.reads':reads.length})
  if(!agreed)return hold
  // Keep the full observation clock. A later note helped select this
  // question, so even a correct answer cannot be moved back to the frame.
  return {...event,steps,decision:'PROPOSE',reason:'verified_possession',bounded:true,
   priority:'main',line:a.line,fact:{action:'HOLD',status:'observed',actor:a.actor,item:a.object,verified:true}}
 },{'story.shot':event.index,'story.evidence_frame':frame})
 return grip.reason==='verified_possession'?inspectReach(ctx,check,grip):grip
}

// A group disappearing between observations is a reason to inspect an
// earlier interval. Never tell the witnesses what either observation said.
function exchangeWindow({event,shot,record,source}){
 if(record||event.decision!=='PROPOSE'||event.reason!=='second_view'||event.approved!==undefined||
    event.contact||event.lead||event.fact||!event.line||shot.index!==event.index||
    !Array.isArray(event.steps)||event.steps.includes('inspect_exchange'))return
 const {start,end,observation}=shot
 if(!Number.isInteger(start)||start<0||!Number.isInteger(end)||end-start<12||
    ![event.begin,event.seen,event.end].every(Number.isFinite)||event.begin>start/24+.0005||
    event.seen>=event.end||event.seen>=end/24||!permitted(source,event.line,event.seen))return
 const {first,last,action}=observation||{}
 if(typeof first!=='string'||doubt.test(first))return
 const opening=/^(?:(?:an?|the) )?([a-z]+) (?:holds|grips|carries) (?:the |some )?(?:[a-z]+ )?([a-z]+s) (?:near|beside|next to|in front of) (?:an? |the )?([a-z]+)(?=[,;.]|$)/i.exec(first.toLowerCase())
 if(!opening)return
 const [,actor,group,recipient]=opening,item=singular(group)
 if(item===group||new Set([actor,recipient,item]).size!==3||
    [actor,recipient,item].some(w=>!head(w)||/^(?:someone|somebody|they|he|she|her|him|one|them|another)$/.test(w)))return
 const loss=/\b(?:drops?|dropped|falls?|fell|lost|on (?:the )?(?:ground|floor))\b/i
 if(![last,action].some(s=>typeof s==='string'&&s.split(/[,;.]/).some(clause=>
    !doubt.test(clause)&&tokens(clause).includes(group)&&loss.test(clause))))return
 // The sampler supports four wide views. The last one is the disclosure
 // boundary. Neither the later notes nor later pixels can supply a word.
 const middle=Math.floor((start+end)/2)
 const frames=Array.from({length:4},(_,i)=>start+Math.round((middle-start)*i/3))
 const seen=Math.ceil(middle*1000/24)/1000
 if(seen>event.seen)return
 return {actor,recipient,item,frames,seen}
}

const exchangeGrammar=[
 'root ::= "HOLD" | "GIVER: " word "\\nRECIPIENT: " word "\\nITEM: " word "\\nMIDDLE: " ("CONTACT" | "REACH" | "NONE" | "UNCLEAR") "\\nEND: " ("ONE" | "SHARED" | "DROPPED" | "ALL" | "SAME" | "UNCLEAR") "\\nLINE: " line',
 'line ::= "HOLD" | "The " word (" gives " | " passes " | " hands ") unit " to the " word "." | "The " word (" takes " | " receives ") unit " from the " word "."',
 'unit ::= ("a " | "an " | "one ") word',
 'word ::= [a-z]{2,20}'
].join('\n')
const exchangePrompt='Inspect four frames in chronological order. Track one physical item continuously. Use single common nouns (species for animals), no names or guesses. GIVER handles the group at the start. RECIPIENT starts empty. ITEM is singular. MIDDLE: CONTACT only when both visibly touch the same piece, REACH for reaching alone. END: ONE only when exactly one piece passes directly between them and is visibly held separately by the recipient alone, with the original holder no longer touching that piece. SHARED for ongoing joint contact, DROPPED for a fall or pickup from the ground, ALL for a whole group, SAME for unchanged possession. Use UNCLEAR for occlusion. LINE: write a short sentence only for CONTACT followed by ONE. Otherwise return HOLD.'

function exchangeLine(raw,{actor,recipient,item,seen},source){
 if(typeof raw!=='string')return
 const read=/^GIVER: ([a-z]+)\nRECIPIENT: ([a-z]+)\nITEM: ([a-z]+)\nMIDDLE: CONTACT\nEND: ONE\nLINE: (The [a-z ]+\.)$/.exec(raw)
 if(!read||read[1]!==actor||read[2]!==recipient||read[3]!==item||!permitted(source,read[4],seen))return
 const give=/^The ([a-z]+) (?:gives|passes|hands) (?:an?|one) ([a-z]+) to the ([a-z]+)\.$/.exec(read[4])
 const take=/^The ([a-z]+) (?:takes|receives) (?:an?|one) ([a-z]+) from the ([a-z]+)\.$/.exec(read[4])
 if(give&&give[1]===actor&&give[2]===item&&give[3]===recipient||
    take&&take[1]===recipient&&take[2]===item&&take[3]===actor)return read[4]
}

export async function inspectExchange(ctx){
 const {event,source,sample,images,ask,invoke,stop=()=>false}=ctx
 const check=exchangeWindow(ctx)
 if(!check||!sample)return event
 const {actor,recipient,item,frames,seen}=check
 const stage='inspect_exchange'
 if(stop())throw Error('Stopped')
 return invoke(stage,async span=>{
  let verified=false
  try{
   await sample(frames)
   if(stop())throw Error('Stopped')
   const views=images(frames)
   let line
   for(const role of ['primary','review']){
    const raw=await ask({stage,images:views,prompt:exchangePrompt,responseGrammar:exchangeGrammar},role)
    if(stop())throw Error('Stopped')
    line=exchangeLine(raw,check,source)
    if(!line)return event
   }
   verified=true
   return {...event,seen,line,steps:[...event.steps,stage],reason:'verified_fact',priority:'main',bounded:true,
    fact:{action:'TRANSFER',status:'observed',actor,recipient,item,frames,verified:true}}
  }catch{if(stop())throw Error('Stopped');return event}
  finally{span?.setAttributes({'story.verified':verified})}
 },{'story.shot':event.index})
}
