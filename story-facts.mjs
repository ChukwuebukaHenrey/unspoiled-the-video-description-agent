// Investigate contact and direction without giving either visual reader the
// draft, its guessed nouns, or the other reader's answer.
import {readPair} from './story-actions.mjs'
import {permitted} from './story-agent.mjs'
import {head} from './story-objects.mjs'

const airborne=/\b(flight|flies|fly|flying|flutters?|fluttering|takes? off|lands?|landed|landing)\b/i
const contact=/\b(lands?|landed|landing|rests?|perches?|sits?|settles?) (on|at|onto)\b/i
const vertical=/\b(pick(?:s|ed|ing)?(?: [a-z'-]+){0,5} up|lifts? .{1,30} from|falls?|drops?|appears?|bounces?|rolled down)\b/i
const risk=text=>airborne.test(text)?'flight':vertical.test(text)?'vertical':undefined
const responseGrammar=[
 'root ::= "ACTOR: " noun "\\nITEM: " noun "\\nMOTION: " motion',
 'noun ::= [a-zA-Z] [a-zA-Z -]{0,22}',
 'motion ::= "AIRBORNE" | "LANDED" | "FALL" | "PICKUP" | "LOWER" | "LIFT" | "STILL" | "UNCLEAR"'
].join('\n')
const knownColours=new Set(['red','orange','yellow-green','green','blue','purple','pink'])
const reserved=/^(airborne|landed|fall|pickup|lower|lift|still|motion|actor|visible|item|absent|null|unspecified)$/i
const label=text=>reserved.test(head(text))?undefined:head(text)
export function parseTrajectory(s){
 const m=/^ACTOR: ([a-zA-Z -]{1,23})\nITEM: ([a-zA-Z -]{1,23})\nMOTION: (AIRBORNE|LANDED|FALL|PICKUP|LOWER|LIFT|STILL|UNCLEAR)$/.exec(s||'')
 if(m)return {actor:label(m[1]),item:label(m[2]),action:m[3],
  ...(reserved.test(head(m[2]))?{invalidLabel:true}:{})}
}

export function pathTask({shot,event,draft,record}){
 if(record||event.contact||event.lead||event.approved!==undefined||!shot.observation||
    event.decision!=='PROPOSE'||event.reason==='verified_draft'||!event.line)return
 const notes=[shot.observation.action,draft?.line,event.line].join(' ')
 return risk(notes)||(vertical.test(shot.observation.last)?'vertical':undefined)
}

function trajectoryRequest(path,images,role){
 const task=path.kind==='flight'?
  'Track the smaller moving subject (ITEM) near the main character (ACTOR). AIRBORNE for flying, fluttering or passing by. LANDED requires the item to approach, make contact and stay fixed on the surface at the end. Do not infer contact from overlapping outlines.':
  'Track the small '+path.colour+' object (ITEM) starting around '+path.x+' percent across and '+path.y+' percent down the first picture. Compare its position relative to the background. FALL if descending freely without being held, LOWER if carried down, PICKUP for rising from a resting surface into a grip, LIFT if already held and raised. ACTOR is the character handling it, or unknown.'
 return {stage:'read_trajectory',responseGrammar,images,prompt:
  (role==='primary'?'Compare these frames in order. ':'Independently check the beginning and end against the intermediate position. ')+
  task+' Use one common noun for each, or unknown. No names, colours or guesses. Use STILL for no movement and UNCLEAR if uncertain.'}
}

export function resolveTrajectory(path,views,notes){
 if(views.length!==2||!views.every(Boolean))return
 const [a,b]=views
 if(a.action!==b.action)return
 const actor=a.actor===b.actor?a.actor:undefined
 if(path.kind==='flight'){
  // The primary's earlier, unprompted image reading may corroborate the
  // second model's noun when the first used an enum as a label. Never
  // arbitrate between different nouns or repair a missing direction.
  const item=b.item
  if(a.action!=='AIRBORNE'||!item||[a.actor,b.actor].includes(item))return
  if(a.item===item)return {action:'TRACK',item}
  if(!a.item&&notes&&/^[a-z]+$/.test(item)){
   const flies=new RegExp('\\b'+item+' (?:flies|flutters|is flying|is fluttering)\\b','i')
   if([notes.first,notes.last,notes.action].some(text=>flies.test(text)&&!/\b(not|never|seems|maybe|might)\b/i.test(text)))
    return {action:'TRACK',item}
  }
  return
 }
 if(!knownColours.has(path.colour))return
 // Small patches can establish colour and direction. A plausible species
 // or fruit type at this scale would be unsupported, even on agreement.
 const item=path.colour+' object'
 if(path.direction==='DOWN'&&a.action==='FALL')return {action:'FALL',item}
 if(path.direction==='UP'&&a.action==='PICKUP'&&actor)return {action:'PICKUP',actor,item}
}

// A field filled with a motion enum can indicate a broken structured
// response. Ask one question at a time, not a second vote on the draft.
// Require the new answer, the other reader and measured travel to agree.
async function retryDirection(ctx,trajectory,steps){
 const {views,frames,direction,colour,travel}=trajectory
 const [a,b]=views
 if(!a?.invalidLabel||!['STILL','UNCLEAR'].includes(a.action)||b?.invalidLabel||!b?.item||b.action!=='FALL'||direction!=='DOWN'||
    travel<45||!knownColours.has(colour))return
 const check=await ctx.invoke('compare_heights',()=>ctx.ask({
  stage:'compare_heights',images:ctx.images([frames[0],frames.at(-1)]),
  choices:['DOWN','UP','LEVEL','UNSURE'],
  prompt:'Two pictures in chronological order. Locate the small '+colour+
   ' object in both. Compare ONLY its height. DOWN if lower in the second picture, UP if higher, LEVEL if unchanged, UNSURE if not visible in both. Direction:'
 },'primary'))
 steps.push('compare_heights')
 trajectory.height=['UP','DOWN','LEVEL'].includes(check)?check:'UNSURE'
 if(trajectory.height!==direction)return
 if(ctx.stop())throw Error('Stopped')
 const contact=await ctx.invoke('check_free_motion',()=>ctx.ask({
  stage:'check_free_motion',images:ctx.images(frames.slice(0,2)),
  choices:['HELD','FREE','UNSURE'],
  prompt:'Look at the small '+colour+' object across these pictures. Is a person or tool carrying it, or is it separate in midair? HELD if supported, FREE if clearly separate in the air, UNSURE otherwise.'
 },'primary'))
 steps.push('check_free_motion')
 trajectory.support=['FREE','HELD'].includes(contact)?contact:'UNSURE'
 if(trajectory.support==='FREE')return {action:'FALL',item:colour+' object'}
}

const verbs={TRACK:['flies by','flies past','flutters by','flutters past','flies away'],
 DEPART:['flies from the hand','flies off the hand','takes off from the hand'],
 FALL:['falls','drops','falls down','drops down'],PICKUP:['picks up','lifts']}
const alternatives=values=>values.map(x=>JSON.stringify(x)).join(' | ')
export function trajectoryWriter(fact){
 const {actor,item,action}=fact
 const responseGrammar=[
  'root ::= "HOLD" | subject " " verb'+(actor?' " " object':'')+' "."',
  'subject ::= ("A " | "An " | "The ") '+JSON.stringify(actor||item),
  'verb ::= '+alternatives(verbs[action]),
  ...(actor?['object ::= ("a " | "an " | "the ") '+JSON.stringify(item)]:[])
 ].join('\n')
 const task={FALL:'The item drops freely. Use the item as the subject.',
  DEPART:'The subject takes flight from a hand. Use the item as the subject. Keep the departure point.',
  PICKUP:'The actor lifts the item from a resting surface into their grip. Use the actor as subject and the verb picks up.',
  TRACK:'The subject flies past. Use the item as the subject. Omit destination and contact.'}
 return {stage:'describe_trajectory',responseGrammar,prompt:
  'Write one natural present-tense sentence for a blind listener using the verified facts below. '+
  task[action]+' Give each noun an article. Do not add other details. Return the sentence only.\n'+
  JSON.stringify(fact)+'\nSentence:'}
}
export function checkTrajectoryLine(line,fact,source,seen){
 if(!permitted(source,line,seen)||!line.endsWith('.'))return false
 const {actor,item,action}=fact
 const core=line.slice(0,-1).replace(/^(The|A|An) /,'')
 return /^(The|A|An) /.test(line)&&verbs[action]?.some(v=>actor?
  ['the','a','an'].some(d=>core===actor+' '+v+' '+d+' '+item):core===item+' '+v)
}

// A release and a departure may be several seconds apart. Resample the
// final interval without mentioning the draft or identifying the subject.
const supportGrammar=[
 'root ::= "ITEM: " [a-z]{2,20} "\\nFIRST: " state "\\nLAST: " state',
 'state ::= "HAND" | "SURFACE" | "FLYING" | "FALLING" | "ABSENT" | "UNCLEAR"'
].join('\n')
function parseSupport(value){
 const m=/^ITEM: ([a-z]{2,20})\nFIRST: (HAND|SURFACE|FLYING|FALLING|ABSENT|UNCLEAR)\nLAST: (HAND|SURFACE|FLYING|FALLING|ABSENT|UNCLEAR)$/.exec(value||'')
 if(m&&label(m[1])===m[1]&&!/^(?:subject|creature|animal|person|palm|arm|wing|holding|surface|flying|falling)$/.test(m[1]))
  return {item:m[1],action:m[2]+'_'+m[3]}
}
export async function inspectDeparture(ctx){
 const {shot,event,source,stop}=ctx
 const o=shot.observation,f=shot.frames
 if(ctx.record||event.reason!=='second_view'||event.decision!=='PROPOSE'||event.contact||event.lead||event.approved!==undefined||
    event.index!==shot.index||!permitted(source,event.line,event.seen)||
    !o||!airborne.test(o.action)||!/\b(?:flying|airborne|flies|fluttering)\b/i.test(o.last)||
    !/\b(?:hands?|palm)\b/i.test(o.first)||!/\b(?:releases?|lets go|takes? off|flies|flutters?)\b/i.test(event.line)||
    /\b(?:not|never|almost|maybe|might|appears?|seems?|possibly|tries|before)\b/i.test([o.action,o.last,event.line].join(' '))||
    !Array.isArray(f)||f.length<3)return event
 const a=f.at(-2),b=f.at(-1),frames=[a,Math.floor((a+b)/2),b]
 if(!Number.isFinite(event.seen)||event.seen>=event.end||!frames.every((n,i)=>Number.isInteger(n)&&
    n>=shot.start&&n<shot.end&&n/24<=event.seen&&(!i||n>frames[i-1])))return event
 if(stop())throw Error('Stopped')
 const steps=[...event.steps,'inspect_departure']
 const pending={...event,steps}
 try{
  await ctx.sample(frames)
  const views=await readPair(ctx,'inspect_departure',role=>({
   stage:'inspect_departure',images:ctx.images(frames),responseGrammar:supportGrammar,
   prompt:(role==='primary'?'Track the small moving subject across the three images. ':'Independently compare what supports the smaller subject in the first and final pictures. ')+
    'ITEM is one lowercase common noun for this subject, or unknown. Report FIRST and LAST separately. HAND only if resting in or on a hand. SURFACE for resting elsewhere. FLYING requires visible airborne travel under its own power. FALLING for a free drop. ABSENT if out of view. When uncertain choose UNCLEAR. Do not infer a destination.'
  }),parseSupport)
  const item=views[0]?.item
  if(!item||!views.every(v=>v?.item===item&&v.action==='HAND_FLYING')||
    ![o.first,o.last].every(s=>s.toLowerCase().match(/[a-z]+/g)?.includes(item)))return pending
  const fact={item,action:'DEPART'}
  steps.push('describe_trajectory')
  const line=await ctx.invoke('describe_trajectory',async span=>{
   for(const role of ['primary','review']){
    if(stop())throw Error('Stopped')
    const draft=await ctx.ask(trajectoryWriter(fact),role)
    if(stop())throw Error('Stopped')
    if(checkTrajectoryLine(draft,fact,source,event.seen)){
     span?.setAttribute('story.writer',role)
     return draft
    }
   }
  },{'story.shot':event.index})
  if(line)return {...pending,line,priority:'main',reason:'verified_fact',bounded:true,
   trajectory:{kind:'flight',frames,verified:true},fact:{...fact,status:'observed',verified:true}}
 }catch{
  if(stop())throw Error('Stopped')
 }
 return pending
}

export async function inspectTrajectory(ctx){
 const {event,shot,source,stop}=ctx
 if(event.fact?.verified)return event
 const kind=pathTask(ctx)
 if(!kind)return event
 const steps=[...event.steps,'inspect_trajectory']
 const trajectory={kind,verified:false}
 const uncertain=()=>{
  // An unsupported impact, contact or completed pickup is unsafe.
  // Leave unrelated, independently supported clauses alone.
  if(!contact.test(event.line)&&!risk(event.line))
   return {...event,steps,trajectory}
  const {line,priority,...rest}=event
  return {...rest,steps,trajectory,decision:'HOLD',reason:'trajectory_uncertain'}
 }
 return ctx.invoke('inspect_trajectory',async span=>{
  try{
   if(stop())throw Error('Stopped')
   const limit=Math.min(shot.end,Math.floor(event.seen*24+1e-6)+1)
   const f=shot.frames
   const path=kind==='flight'?{frames:[f[0],f[Math.floor(f.length/2)],f.at(-1)]}:
    await ctx.invoke('locate_motion',()=>ctx.scanPath(shot.start,limit))
   if(!path||path.frames?.length!==3||!path.frames.every((n,i)=>Number.isInteger(n)&&
      n>=shot.start&&n<limit&&(i===0||path.frames[i-1]<n)))return uncertain()
   Object.assign(trajectory,path)
   await ctx.sample(path.frames)
   const seen=Math.ceil(path.frames.at(-1)*1000/24)/1000
   if(seen<event.begin||seen>event.seen||seen>=event.end)return uncertain()
   const images=ctx.images(path.frames)
   steps.push('read_trajectory')
   const views=await readPair(ctx,'read_trajectory',role=>trajectoryRequest(trajectory,images,role),parseTrajectory)
   trajectory.views=views
   const fact=resolveTrajectory(trajectory,views,kind==='flight'?shot.observation:undefined)||
    (kind==='vertical'&&await retryDirection(ctx,trajectory,steps))
   span?.setAttributes({'story.path_action':fact?.action||'UNKNOWN','story.evidence_frame':path.frames.at(-1)})
   if(!fact)return uncertain()
   steps.push('describe_trajectory')
   const line=await ctx.invoke('describe_trajectory',async writer=>{
    for(const role of ['primary','review']){
     if(stop())throw Error('Stopped')
     const text=await ctx.ask(trajectoryWriter(fact),role)
     if(checkTrajectoryLine(text,fact,source,seen)){
      writer?.setAttribute('story.writer',role)
      trajectory.writer=role
      return text
     }
    }
   })
   if(stop())throw Error('Stopped')
   if(!checkTrajectoryLine(line,fact,source,seen))return uncertain()
   trajectory.verified=true
   return {...event,steps,trajectory,seen,line,bounded:true,priority:'main',reason:'verified_fact',
    fact:{...fact,status:'observed',verified:true}}
  }catch{
   if(stop())throw Error('Stopped')
   span?.setAttribute('story.path_failed',true)
   return uncertain()
  }
 },{'story.shot':event.index,'story.path':kind})
}

// If the reviewer introduces a specific manipulation where the first
// observer saw only positioning, do not promote it to a finished action.
// A fresh reading of one frame can preserve a simpler pose. If both ends
// suggest it persists, look in the middle, and date it at that later frame.
const manipulation=/\b(stirs?|pours?|scoops?|cuts?|slices?|mixes?|empties|fills?)\b/i
const stance=/\b(crouches|kneels|squats)\b/ig
const sustainedPose={
 crouches:/\bcrouch(?:es|ed|ing)\b/i,kneels:/\b(?:kneels|kneeling|knelt)\b/i,squats:/\bsquat(?:s|ted|ting)\b/i
}
export async function checkManipulation(ctx){
 const {event,shot,source,stop}=ctx
 if(event.decision!=='PROPOSE'||!event.line||event.contact||event.fact||event.approved!==undefined||
    !['reviewer_edit','recovered'].includes(event.reason))return event
 const action=event.line.match(manipulation)?.[1]?.toLowerCase()
 const proposed=shot.observation?.action||''
 const uncertain=/\b(almost|not|never|tries|attempts|appears|seems|might|maybe|begins|starts|about to|prepares to)\b/i
 if(!action||!uncertain.test(proposed)&&proposed.match(manipulation)?.[1]?.toLowerCase()===action)return event
 const steps=[...event.steps,'check_manipulation']
 const {line,priority,...rest}=event
 const hold={...rest,steps,decision:'HOLD',reason:'unverified_work'}
 return ctx.invoke('check_manipulation',async span=>{
  const initial=shot.observation?.first||''
  const choices=initial.toLowerCase().match(stance)
  const later=shot.observation?.last||''
  const stays=choices?.length===1&&/\b(still|remains?|continues?)\b/i.test(later)&&
   !/\b(no|not|never|before|almost|after)\b/i.test(later)&&
   sustainedPose[choices[0]].test(later)
  const frame=shot.frames?.[stays?Math.floor(shot.frames.length/2):0]
  const seen=Math.ceil(frame*1000/24)/1000
  if(choices?.length!==1||/\b(not|before|seems|almost|tries|begins|starts|maybe)\b/i.test(initial)||
    !Number.isInteger(frame)||frame<shot.start||frame>=shot.end||seen>event.seen||seen<event.begin)return hold
  const read=async (role,crop)=>{
   const images=crop?[{type:'image_url',image_url:{url:'data:image/jpeg;base64,'+crop}}]:ctx.images([frame])
   const result=await ctx.ask({stage:'read_opening_posture',images,
    responseGrammar:'root ::= "HOLD" | ("A " | "The ") ("man" | "woman" | "person" | "figure") " " ("sits" | "stands" | "kneels" | "crouches" | "squats" | "lies down") "."',
    prompt:(role==='primary'?'Describe the posture of the person working near the ground. ':'Look at the legs and balance of the person at work. ')+
     'Use a single sentence in present tense. Standing on bent legs with hips low is a crouch. Kneeling requires a knee on the ground. Sitting means resting on the buttocks. If their pose cannot be seen choose HOLD. Sentence:'},role)
   const match=/^(?:A|The) (man|woman|person|figure) (kneels|crouches|squats)\.$/.exec(result||'')
   if(match&&(match[2]===choices[0]||[match[2],choices[0]].every(s=>['crouches','squats'].includes(s))))
    return {actor:match[1],action:match[2],line:result}
  }
  try{
   const views=[]
   const prefix=shot.frames.filter(f=>f>=shot.start&&f<=frame)
   let roi
   if(stays&&ctx.focus&&prefix.length>=3){
    steps.push('focus_active_subject')
    roi=await ctx.invoke('focus_active_subject',()=>ctx.focus(prefix.slice(-3),true))
   }
   steps.push('read_opening_posture')
   for(const role of ['primary','review']){
    if(stop())throw Error('Stopped')
    const view=await read(role,roi?.images?.at(-1))
    if(!view)return hold
    views.push(view)
   }
   if(stop())throw Error('Stopped')
   const [a,b]=views
   const chosen=a.actor===b.actor?b:views.find(v=>['figure','person'].includes(v.actor))
   if(!chosen||!permitted(source,chosen.line,seen))return hold
   span?.setAttribute('story.posture_retained',true)
   return {...event,steps,line:chosen.line,seen,bounded:true,reason:stays?'posture_only':'opening_posture',
    posture:{frame,box:roi?.box,views:views.map(({actor,action})=>({actor,action}))}}
  }catch{
   if(stop())throw Error('Stopped')
   return hold
  }
 },{'story.shot':event.index})
}
