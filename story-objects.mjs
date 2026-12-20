// Resolve the claim from separate, time-bounded reads. No product-specific
// object names, lists of actors or filmed examples are supplied to the agent.
import {permitted} from './story-agent.mjs'
const words=text=>text?.toLowerCase().match(/[a-z]+/g)??[]
const knownNoun=/^(?:unknown|none|n\/a|unclear|item|thing|object|something|instrument|tool|it|hand|hands|device|unidentified|unsure)$/
export function head(text){
 const name=words(text).at(-1)
 return name&&!knownNoun.test(name)?name:undefined
}
const movement={
 USE:/\b(uses|holds|moves|lifts|fills|tips|empties|scoops|pours|adds|dips|mixes|stirs|lowers|tilts|drips|raises|places)\b/i,
 EXTEND:/\b(offers|extends|presents|holds out|holds .{1,45} out|(?:holds|moves|reaches|raises|pushes|thrusts|points) .{1,60}(?:forward|towards?|closer))\b/i,
 LIFT:/\b(raises|lifts|picks up|brings up|picks .{1,40} up)\b/i,
 SHARE:/\b(together|both|shares?|grasps?|grips?|reaches?|touches?)\b/i,
 TRANSFER:/\b(hands (?:over|him|her|them|an?|the|it)|passes|gives|takes|receives|accepts|transfers|handing|giving|passing|taking|receiving|accepting)\b/i
}
const claimOfRelease=/\b(?:hands (?:over|(?:him|her|them|the|an?) )|passes|gives|takes|receives|accepts|transfers|given|taken|released|receiving|taking|handing|giving|passing|accepting|lets go|hands? off)\b/i
const speculative=/\b(appears|seems|maybe|might|perhaps|apparently|probably|presumably|possibly|intends|plans|unknown|uncertain|unclear|unidentified|looks like|unable|unsure|not|never)\b/i
export function supportedLine(source,view,claim){
 const {line,state}=view.facts||{}
 if(!line||!permitted(source,line,view.seen)||state!==claim.state||
    speculative.test(line)||line.split(/\s+/).length>12||!words(line).includes(claim.item))return false
 if(!movement[state]?.test(line))return false
 if(state!=='TRANSFER'&&claimOfRelease.test(line))return false
 if(state==='USE'&&(!claim.other||!words(line).includes(claim.other)))return false
 if(state==='USE'&&/\b(?:offers|extends|hands over|holds out)\b/i.test(line))return false
 return true
}

export function matchContact(record,source){
 const primary=record.views.find(v=>v.role==='primary')
 const review=record.views.find(v=>v.role==='review')
 if(!primary?.facts||!review?.facts)return {issue:'missing_observer'}
 const a=primary.facts,b=review.facts
 const item=head(a.item),other=head(a.other)
 if(!item||item!==head(b.item))return {issue:'different_item'}
 if(!movement[a.state]||a.state!==b.state)return {issue:'different_state'}
 if(a.state==='USE'&&(!other||other===item||other!==head(b.other)))return {issue:'different_implement'}
 const claim={item,state:a.state,seen:Math.max(primary.seen,review.seen)}
 if(a.state==='USE')claim.other=other
 const witness=[review,primary].find(v=>supportedLine(source,v,claim))
 if(!witness)return {issue:'unsupported_line'}
 return {...claim,line:witness.facts.line,origin:witness.role}
}

const explicitRelease=/\b(previously held by|hands (?:it|the|an?|over|off)|passes|receives|accepts|takes? .{1,55} from|changes hands|no longer in contact|lets go|releases?)\b/i
const ambiguousRelease=/\b(?:receiv(?:es?|ed|ing)|accepts?|takes?) or\b|\b(?:may|might|could|seems? to|appears? to|tries? to|possibly|does not|never) (?:receive|accept|take|pass|release|give|hand|let go)\w*\b/i
const retained=/\b(keeps? (?:it|hold)|still (?:grips|holds|holding|touches|touching)|never (?:lets go|releases)|does not (?:release|take)|remains? (?:in|with)|refuses?|pulls? (?:it )?back|both (?:people|men|women|figures) (?:hold|grip|touch)|tries to|attempts to|almost|about to)\b/i
const extension=/\b(extends?|holds? out|hold(?:s|ing)? .{1,45} out|offer(?:s|ing)?|towards?|forward)\b/i
const motionPair=new Set(['LIFT','EXTEND'])

// Compare only explicit singular subjects with the same direct object.
// A pronoun or a missing subject cannot settle who retained the item.
function conflictingHolder(notes,item){
 const recipient=/\b([a-z]+) (?:now )?(?:receives|accepts|takes) (?:an? |the )?([a-z]+)\b/i.exec(notes.action)
 const holder=/\b([a-z]+) (?:now )?(?:holds|grips|grasps) (?:an? |the )?([a-z]+)\b/i.exec(notes.last)
 if(!recipient||!holder||![recipient,holder].every(m=>m[2].toLowerCase()===item))return false
 const subjects=[recipient,holder].map(m=>m[1].toLowerCase())
 return !subjects.some(s=>/^(he|she|they|it|who|one|person|someone|figure)$/.test(s))&&subjects[0]!==subjects[1]
}

// Sometimes one observer files the whole device under ITEM but names
// the moving part in the sentence. Only use the common direction and
// object when both independently describe the same outward path. A lift,
// a destination person or a new holder would require separate evidence.
function outwardLabel(pair){
 if(pair?.length!==2||!['primary','review'].every(role=>pair.some(v=>v.role===role))||
    ![...motionPair].every(state=>pair.some(v=>v.facts?.state===state)))return
 const out=pair.find(v=>v.facts.state==='EXTEND').facts
 const up=pair.find(v=>v.facts.state==='LIFT').facts
 const label=/^(?:A|The) (?:person|figure|hand) holds (?:a|an|the) ([a-z]+ [a-z]+) out towards? the (?:viewer|camera)\.$/.exec(out.line||'')?.[1]
 const lifted=/^(?:A|The) (?:person|figure|hand) (?:lifts|raises) (?:a|an|the) ([a-z]+ [a-z]+) towards? the (?:viewer|camera)\.$/.exec(up.line||'')?.[1]
 if(!label||label!==lifted||out.item!==label||!head(label)||speculative.test(label)||
    ![label,label.split(' ')[0]].includes(up.item))return
 return label
}

export function jointExtension(pair,shot,prior){
 const label=outwardLabel(pair)
 if(!label||!prior?.observation||prior.end!==shot.start||
    !/\bextends? (?:his |her |their |an? )?arm\b/i.test(shot.observation.last)||
    /\b(?:never|not|tries|almost|seems|appears|pulls? back)\b/i.test(shot.observation.last)||
    !['first','last','action'].some(key=>(' '+words(prior.observation[key]).join(' ')+' ').includes(' '+label+' ')))return
 return label
}

// Direct extension rechecks may name a device in one ITEM slot while
// both descriptions name its moving part. Require a matching wide view
// and the same current frames. Discard any claim of a lift for now.
function movingPart(record,shot,prior){
 if(record.kind!=='extension'||record.recovery||record.attempts?.length!==2||
    record.attempts[0]?.length!==2||record.attempts[0].some(v=>v.facts)||
    !prior?.observation||prior.end!==shot.start||prior.index+1!==shot.index||
    record.index!==shot.index||!Array.isArray(shot.frames)||shot.frames.length<4)return
 const label=outwardLabel(record.views)
 if(!label)return
 const device=label.split(' ')[0]
 const lift=record.views.find(v=>v.facts.state==='LIFT')
 if(lift.facts.item!==device||!head(device)||
    !['first','last','action'].some(k=>words(prior.observation[k]).includes(device)))return
 const {first,action,last}=shot.observation
 const notes=[first,action,last].join(' ')
 if(!/\b(?:holding|holds|grips|carrying)\b/i.test(first)||
    !/\b(?:raises|lifts)\b.{1,45}\bextend(?:s|ing)? it (?:towards?|forward)\b/i.test(action)||
    explicitRelease.test(notes)||claimOfRelease.test(notes)||speculative.test(notes)||
    retained.test(notes)||/\b(?:without|no longer|pulls? back|drops?)\b/i.test(notes))return
 const frames=[prior.frames?.at(-1),shot.frames[1],shot.frames[2],shot.frames.at(-1)]
 const seen=Math.ceil(frames.at(-1)*1000/24)/1000
 if(frames.some((n,i)=>!Number.isInteger(n)||(i?n<shot.start||n>=shot.end||n<=frames[i-1]:n<prior.start||n>=shot.start))||
    record.views.some(v=>v.seen!==seen||v.frames?.length!==frames.length||frames.some((n,i)=>v.frames[i]!==n)))return
 return {state:'EXTEND',item:head(label),label,sharedDirection:true,seen,history:false}
}

export function contactLabel(contact,record){
 const labels=record?.views.map(v=>v.facts?.item)||[]
 let label=labels.length===2&&labels[0]===labels[1]?labels[0]:undefined
 if(contact.state==='EXTEND'&&contact.label&&contact.label===outwardLabel(record?.views))label=contact.label
 return label&&head(label)===contact.item&&/^[a-z]+( [a-z]+)?$/.test(label)?label:contact.item
}

// The wide view at the start of a cut can identify a larger device and
// the role of a moving component. A previous shot may support identity,
// never completion of a new exchange.
function commonItem(views,shot,prior){
 const items=new Set(views.map(v=>head(v.facts?.item)).filter(Boolean))
 if(items.size===1&&views.every(v=>head(v.facts?.item)))return {item:[...items][0]}
 // Recover a missing slot only when both observers independently name
 // the same direct object of a receiving verb in the same sequence.
 // A noun after "from" could instead be the source of the object.
 if(items.size===1&&views.every(v=>v.facts?.state==='TRANSFER')){
  const [item]=items
  const received=/\b(?:takes|accepts|receives) (?:an? |the )?([a-z]+)(?=[.,!?]|$| from\b)/i
  if(views.every(v=>v.facts.line?.match(received)?.[1]?.toLowerCase()===item))return {item}
 }
 const repeated=[...items].filter(noun=>[shot.observation?.action,shot.observation?.last,prior?.observation?.action]
  .every(t=>words(t).includes(noun)))
 if(repeated.length===1)return {item:repeated[0],history:true}
 return {}
}

export function evidenceFor(record,shot,prior){
 const views=record.views
 if(views.length!==2||!['primary','review'].every(role=>views.some(v=>v.role===role))||
   views.some(v=>!v.facts||!Number.isFinite(v.seen)||v.seen>=shot.end/24||v.seen<shot.start/24))
  return {issue:'missing_observer'}
 const [a,b]=views.map(v=>v.facts)
 let state=a.state
 if(!Object.hasOwn(movement,state)||!Object.hasOwn(movement,b.state))return {issue:'no_movement'}
 const current=shot.observation
 if(!current)return {issue:'missing_observer'}
 if(record.kind==='extension'&&record.recovery?.sharedDirection&&jointExtension(views,shot,prior)){
  return {state:'EXTEND',item:head(a.item),seen:Math.ceil(shot.frames.at(-1)*1000/24)/1000,
   sharedDirection:true,history:false}
 }
 if(state!==b.state){
  if(!motionPair.has(state)||!motionPair.has(b.state)||!extension.test(current.action))return {issue:'different_state'}
  const part=movingPart(record,shot,prior)
  if(part)return part
  state='EXTEND'
 }
 const {item,history}=commonItem(views,shot,prior)
 let seen=Math.max(...views.map(v=>v.seen))
 if(history||a.state!==b.state)seen=Math.ceil(shot.frames.at(-1)*1000/24)/1000
 if(state==='TRANSFER'){
  const evidence=current.action+' '+current.last
  if(!item||!words(current.last).includes(item)||!explicitRelease.test(evidence)||
     ambiguousRelease.test(evidence)||retained.test(evidence)||conflictingHolder(current,item))return {issue:'unconfirmed_release'}
 }
 if(state==='EXTEND'&&!extension.test(current.action+' '+current.last))return {issue:'different_state'}
 if(state==='USE'){
  const other=head(a.other)
  if(!other||other===item||other!==head(b.other))return {issue:'different_implement'}
  // Two views can agree on an implement while disagreeing on its target.
  // Do not name a target based on what somebody receives later.
  return {state,item,other,seen,history:!!history}
 }
 return {state,item,seen,history:!!history}
}

// A tool and its target can swap fields. In that case, keep only a tool
// identified in the same role by both models and present on the second
// inspection. Look at what is still held once the two objects separate.
export function disputedPair(record){
 if(record.kind!=='inventory'||record.attempts?.length!==2)return
 const [first,second]=record.attempts
 if(![first,second].every(pair=>pair.length===2&&['primary','review'].every(role=>
  pair.some(v=>v.role===role&&v.facts?.state==='USE'))))return
 const tool=head(first[0].facts.other)
 if(!tool||tool!==head(first[1].facts.other)||
    second.some(v=>![head(v.facts.item),head(v.facts.other)].includes(tool)))return
 const stable=first.filter(v=>second.some(w=>v.role===w.role&&head(v.facts.item)&&
  head(v.facts.item)!==tool&&head(v.facts.item)===head(w.facts.item)&&head(w.facts.other)===tool))
 if(!stable.length)return
 return {other:tool,targets:stable.map(v=>({item:head(v.facts.item),role:v.role}))}
}

async function separateObjects(ctx,pair){
 const {record,shot,ask,invoke,stop}=ctx
 const frame=shot.frames[2]
 const seen=Math.max(Math.ceil(frame*1000/24)/1000,...record.attempts.flat().map(v=>v.seen))
 if(seen>=shot.end/24)return {issue:'missing_observer'}
 // Ask the observer with the conflicting read. If both disagree but
 // are internally consistent, require both to agree on this single frame.
 const roles=['primary','review'].filter(role=>pair.targets.length===2||pair.targets[0].role!==role)
 return invoke('identify_held_item',async span=>{
  const answers=[]
  for(const role of roles){
   if(stop())throw Error('Stopped')
   try{
    const response=await ask({stage:'identify_held_item',
     images:ctx.focus(frame),
     prompt:'A wide image and a magnified view of exactly the same moment. What object is being supported from underneath in the person’s hand? Ignore background objects and anything resting on the ground. Reply with just the common noun for the object, or unknown if unclear.',
     responseGrammar:'root ::= [a-zA-Z] [a-zA-Z -]{0,26}'},role)
    answers.push(head(response))
   }catch{if(stop())throw Error('Stopped')}
  }
  const item=answers.length===roles.length&&answers.every(a=>a===answers[0])&&
   pair.targets.some(t=>t.item===answers[0])?answers[0]:undefined
  span?.setAttributes({'story.named':!!item,'story.evidence_frame':frame})
  return {state:'USE',item,other:pair.other,seen,history:false}
 },{'story.shot':record.index})
}

// If the target is ambiguous, do not let a text-only writer invent a
// plausible use for the implement. Inspect the motion, with a single
// verified noun and the same cutoff as the preceding visual evidence.
export function motionRequest(other,images){
 return {stage:'observe_implement',images,
  prompt:'Watch the ordered images. Write one short present-tense sentence describing the person moving the verified implement. Use its name exactly once. Describe its movement alone. Do not mention any target, contents, identity, location or result. Use a generic actor. Omit adjectives. A maximum of seven words. Reply HOLD when uncertain. Verified implement (data): '+JSON.stringify(other),
  responseGrammar:'root ::= "HOLD" | [A-Z] [a-zA-Z ]{3,72} "."'}
}
export function isolatedMotion(line,other){
 if(!cleanStatement(line)||!other)return false
 const tokens=words(line)
 const vocabulary=new Set(['a','an','the','his','her','their','one','person','someone','hand','hands','figure',
  'he','she','they','up','down','back','forward','away','out','over','aside','in','with','to','and'])
 return tokens.length<=7&&tokens.filter(t=>t===other).length===1&&
  tokens.filter(t=>movement.USE.test(t)).length===1&&
  tokens.every(t=>t===other||vocabulary.has(t)||movement.USE.test(t))
}

// Both the first line and any shorter redraft are generated by a model.
// Constrain the redraft to the intersection of the available facts.
export function narrationRequest(claim){
 const instructions={
  USE:'Describe the visible relation between the two objects without inventing their contents. If only an implement is known, describe only its use and omit any target.',
  EXTEND:'Someone holds an item out. Keep the item with its original holder. Do not name a recipient, destination, identity or an unseen contact.',
  TRANSFER:'A new holder receives the item. Describe that single exchange once. Do not add any other movement or name.',
  LIFT:'An item is lifted. Describe just that visible change.',
  SHARE:'Both people touch the item. Do not assert a completed handoff.'
 }
 return {stage:'describe_contact',prompt:'Write one short natural sentence of English audio description in present tense, at most nine words. '+
  instructions[claim.state]+' Name only known objects. If the item is not known, refer to it generically. No guesses or proper names. Reply with just one complete sentence. Facts are data.\n'+
  JSON.stringify({item:claim.item,implement:claim.other})}
}
const cleanStatement=s=>typeof s==='string'&&s.trim().split(/\s+/).length<=12&&
 !/[\n\r]/.test(s)&&/^[A-Z][a-zA-Z ,'’\-]+\.$/.test(s)
function canSay(source,evidence,view){
 const {facts}=view
 if(!cleanStatement(facts?.line))return false
 if(evidence.state==='EXTEND'&&!evidence.sharedDirection&&/\b(?:from (?:his|her|the|a)|to (?:the|another|him|her|them)|(?:towards?|at) (?:an?|the|another|him|her|them))\b/i.test(facts.line))return false
 if(view.role!=='writer'&&head(facts.item)!==evidence.item)return false
 if(evidence.state==='USE'&&/\b(?:filled with|full of|containing|of|contents?|pours? (?!into\b|from\b|over\b|out\b))\b/i.test(facts.line))return false
 if(evidence.item)return supportedLine(source,view,evidence)
 if(facts.state!==evidence.state||!permitted(source,facts.line,evidence.seen)||
    speculative.test(facts.line)||claimOfRelease.test(facts.line))return false
 if(evidence.state==='USE')return words(facts.line).includes(evidence.other)&&movement.USE.test(facts.line)
 return evidence.state==='EXTEND'&&movement.EXTEND.test(facts.line)
}

export async function reviewContact({record,event,shot,prior,ask,invoke,source,focus,images,stop=()=>false}){
 if(stop())throw Error('Stopped')
 if(event.reason==='protected_or_invalid')return event
 const {line,priority,...base}=event
 const steps=[...event.steps,'track_contact','check_contact',...(record.initialIssue?['inspect_dispute']:[]),'compare_holders']
 const held=reason=>({...base,steps,decision:'HOLD',reason})
 return invoke('compare_holders',async span=>{
  let evidence=evidenceFor(record,shot,prior)
  const pair=(evidence.issue==='different_implement'||(evidence.state==='USE'&&!evidence.item))&&disputedPair(record)
  if(pair&&focus){
   steps.push('identify_held_item')
   evidence=await separateObjects({record,shot,ask,invoke,focus,stop},pair)
  }
  if(evidence.issue){
   span?.setAttributes({'story.decision':'HOLD','story.reason':evidence.issue})
   return held(evidence.issue)
  }
  const {item,other,state,seen}=evidence
  if(evidence.label&&(!Number.isFinite(event.seen)||seen>event.seen||seen>=event.end||
     record.views.some(v=>!permitted(source,v.facts.line,seen))))return held('unsupported_line')
  const candidates=record.recovery?.accepted||evidence.label?record.views:record.attempts?.flat()||record.views
  let selected=item&&candidates.find(v=>v.seen<=seen&&canSay(source,evidence,v)&&
   (state!=='USE'||head(v.facts.other)===other))
  if(!selected){
   const isolated=state==='USE'&&!item
   const action=isolated?'observe_implement':'describe_contact'
   steps.push(action)
   try{
    const text=await invoke(action,()=>{
     if(!isolated)return ask(narrationRequest(evidence))
     if(!images)return
     const frames=shot.frames.slice(0,3).filter(f=>f/24<=seen)
     if(frames.length<2)return
     return ask(motionRequest(other,images(frames,'detail')),'review')
    })
    const proposal={role:'writer',facts:{state,line:text},seen}
    const nouns=candidates.flatMap(v=>[head(v.facts?.item),head(v.facts?.other)]).filter(Boolean)
    if((!isolated||isolatedMotion(text,other))&&canSay(source,evidence,proposal)&&
       !nouns.some(n=>n!==item&&n!==other&&words(text).includes(n))){
     selected={...proposal,role:isolated?'motion_review':proposal.role}
    }
   }catch{if(stop())throw Error('Stopped')}
  }
  if(!selected){
   span?.setAttribute('story.decision','HOLD')
   return held('unsupported_line')
  }
  const contact={state,item,other,history:evidence.history,origin:selected.role}
  if(evidence.label)contact.label=evidence.label
  span?.setAttributes({'story.decision':'PROPOSE','story.state':state,'story.named':!!item,'story.history':evidence.history,
   'story.line_source':selected.role,'story.evidence_ms':Math.round(seen*1000)})
  return {...base,steps,seen,priority:'main',decision:'PROPOSE',reason:'observed_contact',contact,line:selected.facts.line}
 },{'story.shot':event.index})
}
