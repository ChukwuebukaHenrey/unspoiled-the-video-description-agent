import {check,nameGuard} from './policy.mjs'

// The working set belongs to one scene. The evidence clock is source time,
// independent of any pauses inserted for speech.
const horizon=8,capacity=4
const words=text=>text.toLowerCase().match(/[a-z]+/g)||[]
const attempted=/\b(tries|trying|attempts?|attempting|starts?|begins?|almost|about to|halfway)\b/i
const ambiguous=/\b(may|might|could|perhaps|seems?|appears? to|unclear|unsure|unknown|possibly|maybe|not|never)\b/i
const handling=/\b(hands?|holds?|holding|grips?|grasps?|takes?|taking|accepts?|receives?|reaches?|picks? up|lifts?|offers?|releases?|passes|gives?)\b/i
const unfinished=/\b(reaches?|offers?|extends?|holds? out|holds? .{1,40} out|both hold|grasps? for)\b/i
const posture=/\b(sits?|sitting|seated|stands?|standing|rises?|kneels?|crouches?|bends?|lowers?|bent)\b/i
const validTime=e=>Number.isInteger(e?.index)&&e.index>=0&&[e.begin,e.seen,e.end].every(Number.isFinite)&&
 e.begin>=0&&e.begin<=e.seen&&e.seen<e.end
const adjacent=(a,b)=>a&&a.index+1===b.index&&a.end<=b.begin&&b.begin-a.end<.25
function prune(recent,at){
 while(recent.length&&(recent.length>capacity||at-recent[0].seen>horizon))recent.shift()
}

// Model notes can themselves contain a protected name. Never put that
// identity into a director's context or the stored result of another view.
export function visibleNotes(notes,source,seen){
 if(!source.name||seen>=(source.reveal??61))return notes
 const hidden=nameGuard(source.name)
 const clean=s=>s==null?s:hidden.redact(s)
 return {first:clean(notes.first),last:clean(notes.last),action:clean(notes.action)}
}

// A text audit has not yet had independent image review. It can raise a
// question for a new view, never settle an action or establish ownership.
export function rememberDraft(recent,event){
 if(!validTime(event)||event.decision==='HOLD')recent.length=0
 else if(event.decision==='PROPOSE'&&event.reason==='verified_draft'&&event.line){
  const {index,seen,line}=event
  const pending=attempted.test(line)||unfinished.test(line)||ambiguous.test(line)
  const view=pending&&handling.test(line)?'HANDS':pending&&posture.test(line)?'POSTURE':undefined
  recent.push({index,seen,line,view})
  prune(recent,seen)
 }
}

export function prepareShot(recent,prior,shot){
 // Compare the same millisecond clock used for the preceding event.
 const begin=Math.round(shot.start*1000/24)/1000
 if(!validTime(prior)||!adjacent(prior,{index:shot.index,begin})||prior.decision==='HOLD'){
  recent.length=0
  return false
 }
 prune(recent,begin)
 return true
}

export function investigate(recent,current){
 const pending=recent.at(-1)
 if(!pending?.view)return
 const change=[current.action,current.last].join(' ')
 if(pending.view==='POSTURE'?!posture.test(change):!handling.test(change))return
 // A repeated concrete word or an unresolved pronoun justifies a look.
 // Neither establishes that this is the same item or the same person.
 const common=new Set(words(change))
 if(pending.view==='HANDS'&&!common.has('it')&&!words(pending.line).some(w=>
  w.length>2&&common.has(w)&&!handling.test(w)&&!/^(the|and|out|for|she|his|her|their|man|woman|person)$/.test(w)))return
 return {view:pending.view,previousIndex:pending.index}
}

const facts=new Set(['PICKUP','FALL','TRACK','MOVE','LIFT','LOWER','HOLD','DEPART','TRANSFER'])
const contacts={
 USE:['USE','POUR','SCOOP','STIR','CUT','APPLY','POSITION'],
 EXTEND:['EXTEND','LIFT_EXTEND'],LIFT:['LIFT'],SHARE:['SHARE'],TRANSFER:['TRANSFER']
}
const receipt=/\b(hands (?:over|him|her|them|an?|the|it)|passes|gives|takes|receives|accepts|transfers)\b/i
const poses={sit:'SIT',sits:'SIT',settles:'SIT',stand:'STAND',stands:'STAND',gets:'STAND',rises:'STAND',
 kneel:'KNEEL',kneels:'KNEEL',crouch:'CROUCH',crouches:'CROUCH',bends:'BEND',squats:'SQUAT'}
const described=(line,term)=>(' '+words(line).join(' ')+' ').includes(' '+words(term).join(' ')+' ')
function supported(event,source){
 const {line,seen}=event
 if(event.decision!=='PROPOSE'||event.reason==='verified_draft'||typeof line!=='string'||line.length>150||
  /[\x00-\x1f<>\[\]]/.test(line)||ambiguous.test(line))return false
 const test=check({project:true,start:seen,gap:6,name:source.name||'',reveal:source.reveal??61},line,1)
 return test.identity&&test.sentence
}

// Keep labels only from supported fields and only if the final description
// retained them. A rejected or shortened description can leave stale metadata.
function labels(event,claim,fields,source){
 const out={}
 const reserved=nameGuard(source.name||'')
 for(const field of fields){
  let value=claim[field]
  if(value===undefined)continue
  const speaker=event.speaker
  if(field==='actor'&&value==='person'&&speaker?.verified===true&&typeof speaker.label==='string'&&
    /\bfigure\b/.test(speaker.label)&&described(event.line,speaker.label))value='figure'
  if(typeof value!=='string'||value.length>40||!/^[a-z]+(?:[ -][a-z]+){0,2}$/.test(value)||
   /\b(unknown|none|unclear|unsure|unidentified|it)\b/.test(value)||
   reserved.contains(value)||!described(event.line,value))return
  out[field]=value
 }
 return out
}
function validMotion(event,kind,motion=event.motion){
 const frames=motion?.frames
 return motion?.kind===kind&&motion.verified===true&&Array.isArray(frames)&&frames.length>=2&&
  frames.every((f,i)=>Number.isInteger(f)&&f/24>=event.begin-.0005&&f/24<=event.seen&&(!i||f>frames[i-1]))
}

// Pose writers already constrain the subject and predicate. Never derive
// a handoff, participant, or named object by parsing a reviewer's prose.
function pose(event){
 if(event.reason==='observed_posture'){
  if(!validMotion(event,'posture'))return
 }else if(!['posture_only','opening_posture','second_view','reviewer_edit'].includes(event.reason))return
 const match=/^(?:(?:a|an|the) )?(?:[a-z-]+ ){0,2}(person|figure|woman|man|child|boy|girl|he|she|they) (?:tries to |starts to |attempts to |begins to )?(sits?|settles down|stands? up|gets up|rises|kneels?|crouch(?:es)?|bends down|squats)(?: down)?\.$/.exec(event.line.toLowerCase())
 if(match)return {actor:match[1],action:poses[match[2].split(' ')[0]]}
}

function observation(event,source){
 if(!supported(event,source))return
 const {fact,contact}=event
 let action,fields
 let status=attempted.test(event.line)?'attempt':'observed'
 if(fact){
  if(fact.verified!==true||!facts.has(fact.action)||!['attempt','observed'].includes(fact.status))return
  if(fact.status==='attempt')status='attempt'
  action=fact.action
  if(action==='TRANSFER'){
   if(!event.steps?.includes('inspect_exchange')||status!=='observed'||!receipt.test(event.line)||
      !fact.actor||!fact.recipient||!fact.item||fact.actor===fact.recipient||
      !Array.isArray(fact.frames)||fact.frames.length!==4||!fact.frames.every((f,i)=>Number.isInteger(f)&&
       f/24>=event.begin-.0005&&f/24<=event.seen&&(!i||f>fact.frames[i-1])))return
   fields=labels(event,fact,['actor','item','recipient'],source)
  }else{
   if(action==='DEPART'&&(!event.steps?.includes('inspect_departure')||!fact.item||
      !event.trajectory?.verified||!/\b(?:flies (?:off|from)|takes off from) the hand\.$/i.test(event.line)))return
   fields=labels(event,fact,['actor','item'],source)
  }
 }else if(contact){
  const {state}=contact
  action=contact.action||state
  if(!Object.hasOwn(contacts,state)||!contacts[state].includes(action))return
  if(event.reason==='observed_lift'&&!validMotion(event,'lift'))return
  if(state==='TRANSFER'&&status==='observed'&&(!contact.item||!receipt.test(event.line)))return
  if(state!=='TRANSFER'&&receipt.test(event.line))return
  const keys=['actor','item']
  if(state==='USE')keys.push('other')
  if(state==='TRANSFER'&&status==='observed')keys.push('recipient')
  fields=labels(event,contact,keys,source)
 }else{
  const movement=pose(event)
  if(!movement)return
  action=movement.action
  fields=labels(event,movement,['actor'],source)
 }
 if(!fields||!action)return
 const row={action,status,...fields}
 // Neither the contact checker’s default role nor touching, lifting,
 // using a tool or attempting a change proves who holds the item.
 if(status==='observed'&&row.item){
  if(action==='TRANSFER'&&row.recipient){
   const tokens=words(event.line)
   const recipientFirst=/\b(takes|receives|accepts)\b/i.test(event.line)&&!/\b(hands|gives|passes)\b/i.test(event.line)
   if(row.actor&&row.actor!==row.recipient&&
      (tokens.indexOf(row.recipient)<tokens.indexOf(row.actor))!==recipientFirst)return
   row.holder=row.recipient
  }
  if(['PICKUP','HOLD','EXTEND','LIFT_EXTEND'].includes(action)&&row.actor)row.holder=row.actor
 }
 return row
}

function approach(lead,prior,motion,source){
 if(!prior||prior.status!=='observed'||!contacts.USE.includes(prior.action)||!prior.actor||!prior.item||
    !supported(lead,source)||lead.reason!=='observed_approach'||!validMotion(lead,'approach',motion))return
 const [article,actor,verb,determiner,item,direction,...rest]=words(lead.line)
 if(rest.length||!['the','a','an'].includes(article)||!['the','a','an'].includes(determiner)||
    !['brings','moves','carries','draws'].includes(verb)||!['closer','nearer'].includes(direction)||
    actor!==prior.actor||item!==prior.item)return
 return {action:'APPROACH',status:'observed',actor,item,holder:actor,previousIndex:prior.index}
}

// An advisory flag is a reason to check a cut. It never resolves identity,
// suppresses a line, or authorizes reusing a participant from another shot.
function compare(row,recent,event,flags){
 if(row.status!=='observed'||!row.actor||['person','figure','he','she','they'].includes(row.actor))return
 if(!row.item||['item','object','something'].includes(row.item))return
 const prior=recent.findLast(p=>p.item===row.item&&p.index!==row.index)
 if(!prior||prior.status!=='observed')return
 const previousIndex=prior.index,index=row.index
 if(['action','actor','recipient','other'].every(k=>prior[k]===row[k])){
  flags.push({index,previousIndex,rule:'possible_repeat'})
 }
 if(!event.fact&&event.contact?.history&&event.contact.previousIndex===previousIndex){
  if(prior.holder&&prior.holder!=='person'&&prior.holder!==row.actor){
   flags.push({index,previousIndex,rule:'holder_conflict'})
  }else row.previousIndex=previousIndex
 }
}

// Feed only the ordered, reviewed or reconciled per-shot events. The full
// timeline is an audit trail. Only recent can participate in a new decision.
export function buildVisualMemory(events,source={}){
 const timeline=[],recent=[],flags=[]
 let previous
 function record(event,observation,phase){
  const {index,seen}=event
  prune(recent,seen)
  if(!observation){
   recent.length=0
   timeline.push({index,seen,phase,action:'UNKNOWN',status:'uncertain',reason:event.decision==='HOLD'?'held':'unverified'})
   return
  }
  const row={index,seen,phase,...observation}
  compare(row,recent,event,flags)
  timeline.push(row)
  recent.push(row)
  prune(recent,seen)
 }
 for(const event of events){
  if(!validTime(event)||previous&&(event.index<=previous.index||event.begin<previous.end)){
   recent.length=0
   continue
  }
  if(!adjacent(previous,event))recent.length=0
  previous=event
  const lead=event.lead
  if(event.decision==='PROPOSE'&&lead?.decision==='PROPOSE'&&lead.phase==='lead'&&validTime(lead)&&
    lead.index===event.index&&Math.abs(lead.begin-event.begin)<.0005&&lead.end<=event.seen){
   prune(recent,lead.seen)
   const prior=recent.at(-1)
   record(lead,prior?.index===lead.index-1&&approach(lead,prior,event.motion,source),'lead')
  }
  if(event.decision==='QUIET'){
   prune(recent,event.seen)
   continue
  }
  record(event,observation(event,source),'main')
 }
 return {timeline,recent,flags}
}
