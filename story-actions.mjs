// A local change is evidence of motion, not a description. Decompose the
// action into roles before asking a writer to turn it into speech.
import {permitted} from './story-agent.mjs'
import {head,contactLabel} from './story-objects.mjs'

const who='actor ::= "MAN" | "WOMAN" | "PERSON" | "UNKNOWN"'
const noun='noun ::= [a-zA-Z] [a-zA-Z -]{0,29}'
const workGrammar=[
 'root ::= "ACTOR: " actor "\\nTOOL: " noun "\\nTARGET: " noun "\\nACTION: " action',
 who,noun,'action ::= "POUR" | "SCOOP" | "STIR" | "CUT" | "APPLY" | "POSITION" | "OTHER" | "UNKNOWN"'
].join('\n')
const handGrammar=[
 'root ::= "HOLDER: " actor "\\nRECIPIENT: " actor "\\nSTATE: " state',
 who,'state ::= "TRANSFER" | "EXTEND" | "LIFT_EXTEND" | "TOUCH" | "UNKNOWN"'
].join('\n')
const words=s=>s?.toLowerCase().match(/[a-z]+/g)||[]
const check=stop=>{if(stop())throw Error('Stopped')}
const label=text=>({type:'text',text})
const cropped=images=>images.flatMap((jpeg,i)=>[
 label(i?'Later close view':'Earlier close view'),
 {type:'image_url',image_url:{url:'data:image/jpeg;base64,'+jpeg}}
])
const actors=new Set(['MAN','WOMAN','PERSON','UNKNOWN'])
const validActors=(...labels)=>labels.every(a=>actors.has(a))
const meanActor=(a,b)=>a===b&&['MAN','WOMAN'].includes(a)?a.toLowerCase():'person'
const operation=new Set(['POUR','SCOOP','STIR','CUT','APPLY','POSITION','OTHER','UNKNOWN'])

export function parseWork(s){
 const m=/^ACTOR: ([A-Z]+)\nTOOL: ([a-zA-Z -]{1,30})\nTARGET: ([a-zA-Z -]{1,30})\nACTION: ([A-Z]+)$/.exec(s||'')
 if(!m||!validActors(m[1])||!operation.has(m[4]))return
 const other=head(m[2]),item=head(m[3])
 if(!other||!item||other===item)return
 return {actor:m[1],other,item,action:m[4]}
}
export function parseHands(s){
 const m=/^HOLDER: ([A-Z]+)\nRECIPIENT: ([A-Z]+)\nSTATE: (TRANSFER|EXTEND|LIFT_EXTEND|TOUCH|UNKNOWN)$/.exec(s||'')
 if(!m||!validActors(m[1],m[2]))return
 return {actor:m[1],recipient:m[2],action:m[3]}
}

// A reaction close-up can intervene. Keep only a recent interaction image
// for identifying people. The action comes exclusively from the current pair.
export function contextFrame(shots,shot){
 for(let i=shot.index-1;i>=Math.max(0,shot.index-3);i--){
  const past=shots[i],o=past?.observation
  if(!o||past.end>shot.start||shot.start-past.end>24*6)return
  if(/\b(hand|hands|holds?|holding|crouches|reaches|grasps|carries|picks|places|uses|lifts)\b/i.test([o.first,o.action].join(' '))){
   const frame=past.frames[Math.floor(past.frames.length/2)]
   if(frame>=past.start&&frame<past.end)return frame
  }
 }
}

export function workRequest(context,close,role){
 const task=role==='primary'?
  'Follow the two hands. What does the person do with a tool to a different object? Ignore stationary objects in the background.':
  'Compare the positions of the implement and the object in the other hand. Identify the work being done. Ignore anything on the floor or on a distant surface.'
 return {stage:'read_preparation',responseGrammar:workGrammar,images:[...context,...close],
  prompt:task+' ACTOR describes the person operating the tool. Use PERSON if unclear. TOOL is the implement. TARGET is the separate object being worked on in the other hand. Give common nouns or unknown. ACTION describes the physical relation in the close views. POUR only when something visibly flows or drops from the tool into the target. SCOOP moves material in the other direction. STIR, CUT or APPLY need visible contact. POSITION for holding the tool over the target. Do not guess contents or infer a result from what usually happens.'}
}
export function handsRequest(context,views,item){
 return {stage:'identify_participants',responseGrammar:handGrammar,images:[...context,...views],
  prompt:'Follow the previously identified object in the ordered current views. HOLDER is the original person handling it, even if only their hands are seen after the cut. RECIPIENT is the person who takes it. Use UNKNOWN if there is no recipient. Use the earlier picture only to distinguish the people and match hands or clothing. TRANSFER requires the original holder to release the object into another person’s hands. EXTEND means holding the item out while keeping it. LIFT_EXTEND includes first raising it from a lower position. TOUCH means both still hold it. Do not infer a transfer from an outstretched arm. Verified object (data): '+JSON.stringify(item)}
}

export function resolveWork(reads){
 const [a,b]=reads
 if(reads.length!==2||!a||!b||a.other!==b.other||a.item!==b.item)return
 const action=a.action===b.action?a.action:undefined
 if(!action||['OTHER','UNKNOWN'].includes(action))return
 return {actor:meanActor(a.actor,b.actor),item:a.item,other:a.other,action}
}

export function resolveHands(views,contact,prior){
 const [a,b]=views
 if(views.length!==2||!a||!b)return
 const actor=meanActor(a.actor,b.actor)
 const item=contact.item
 if(!item)return
 if(contact.state==='TRANSFER'){
  if(!views.every(v=>v.action==='TRANSFER'&&v.recipient!=='UNKNOWN'))return
  const previous=prior?.decision==='PROPOSE'?prior.contact:null
  const linked=previous?.state==='USE'&&previous.item===item
  let holder=actor
  if(linked&&previous.actor&&previous.actor!=='person'){
   // A prior participant can corroborate a current read. Never choose
   // between two conflicting specific labels, or assume a missing holder.
   const known=new Set(views.map(v=>v.actor).filter(x=>['MAN','WOMAN'].includes(x)))
   if(known.size!==1||!known.has(previous.actor.toUpperCase()))return
   holder=previous.actor
  }
  return {actor:holder,recipient:meanActor(a.recipient,b.recipient),item,action:'TRANSFER',linked}
 }
 if(contact.state==='EXTEND'&&views.every(v=>['EXTEND','LIFT_EXTEND'].includes(v.action))){
  return {actor,item,action:views.every(v=>v.action==='LIFT_EXTEND')?'LIFT_EXTEND':'EXTEND'}
 }
}

export async function readPair(ctx,stage,make,parse){
 return ctx.invoke(stage,async span=>{
  const reads=[]
  for(const role of ['primary','review']){
   check(ctx.stop)
   try{reads.push(parse(await ctx.ask(make(role),role)))}
   catch{check(ctx.stop);reads.push(undefined)}
  }
  check(ctx.stop)
  span?.setAttributes({'story.readings':reads.filter(Boolean).length,
   'story.actions_match':!!reads[0]&&reads[0].action===reads[1]?.action})
  return reads
 },{'story.shot':ctx.event.index})
}

const previousImage=(n,images)=>n===undefined?[]:[
 label('Earlier context for the people only. Do not describe the earlier action.'),
 ...images([n]).filter(v=>v.type==='image_url'),label('Current action follows.')
]

const guidance={
 POUR:'The source and destination are both containers. Describe what flows between them without identifying it. Use the verb pours with the prepositions from and into to mark the source and destination. The source itself never goes inside the destination.',
 POSITION:'Describe how the actor positions the tool over the target. Do not infer a pour.',
 STIR:'Describe stirring with the tool. Omit any contents.',
 SCOOP:'Describe scooping from the target using the tool. Omit contents.',
 APPLY:'Describe applying the tool to the target. Omit any substance.',
 CUT:'Describe cutting the target with the tool.',
 TRANSFER:'Describe the single completed handoff from the holder to the recipient. Use one verb of giving. Name both people, in that order. Do not repeat the receipt.',
 EXTEND:'The original holder keeps the item and holds it out. No recipient or destination is established.',
 LIFT_EXTEND:'Combine lifting and holding out in that order. Use one sentence with two verbs joined by and. Refer to the object as it after naming it. The holder keeps the item. No recipient or destination is established.',
 APPROACH:'Describe the holder bringing the item closer. Mention the holder and the item. Say only what moves closer. No walking, receiving, contact, release or future action.',
 SIT:'Describe only the change in posture into a seated position. Use an active verb. Do not add a seat, place or object.',
 STAND:'Describe only the change in posture to standing. Do not add a seat, place or object.'
}
export function actionRequest(facts,retry=false){
 const {actor,recipient,action,other}=facts
 const payload=action==='POUR'?
  {actor,action,from:other,into:facts.item,substance:'unspecified'}:
  {actor,action,tool:other,target:other?facts.item:undefined,
  object:other?undefined:facts.label||facts.item,recipient}
 return {stage:'narrate_action',responseGrammar:phraseGrammar(facts),
  prompt:'Write one fluent present-tense sentence of English audio description for a blind listener. Start with the word The and the actor. Use articles before all singular nouns. State only verified facts. '+guidance[action]+
   ' Use normal sentence case. Each count noun needs its own article. No proper names, invented details or extra objects. Use twelve words or fewer. '+(retry?'Use a simple active verb and make the direction explicit. ':'')+
   'Return the sentence only, or HOLD. Verified facts (data): '+JSON.stringify(payload)}
}

// A generic name for what is moving does not identify its contents.
// Do not permit this vocabulary for a static placement.
const material=new Set(['liquid','contents'])
const articles=new Set(['a','an','the','with','from','to','in','into','over','above','out','and','up','forward','toward','using','of','another'])
const verbs={
 POUR:['pours','tips','tilts','fill','fills','uses','pour','empties'],
 POSITION:['holds','positions','moves','raises','lowers','tilts'],
 SCOOP:['scoops','uses','scoop'],STIR:['stirs','uses','stir'],APPLY:['applies','uses','apply'],CUT:['cuts','uses','cut'],
 TRANSFER:['hands','gives','passes'],
 EXTEND:['holds','extends','offers','presents'],
 LIFT_EXTEND:['lifts','raises','picks','holds','extends','offers','presents'],
 APPROACH:['moves','brings','draws','carries','holds'],
 SIT:['sits','settles','lowers'],STAND:['stands','rises','gets']
}
const modifiers={APPROACH:['closer','nearer'],LIFT_EXTEND:['it'],SIT:['down','himself','herself','themself'],STAND:['up']}
// Apply the same closed vocabulary during decoding and validation. This
// constrains noun phrases, never a whole sentence or the order of an action.
// The model chooses the verbs, articles, syntax and ordering, or abstains.
const determiners=['a','an','the','another']
const alternatives=values=>[...new Set(values)].map(x=>JSON.stringify(x)).join(' | ')
export function phraseGrammar(facts){
 const {actor,recipient,item,other,label,action}=facts
 const nouns=[actor,recipient,other,label||item].filter(Boolean)
 const connectors=[...articles].filter(w=>!determiners.includes(w))
 const terms=[...verbs[action],...connectors,...(action==='POUR'?['liquid']:[]),...(modifiers[action]||[])]
 return [
  'root ::= "HOLD" | start (" " part){'+(['SIT','STAND'].includes(action)?1:2)+',10} "."',
  'start ::= ("The " | "A " | "An ") noun',
  'part ::= determiner " " noun | '+alternatives(terms),
  'determiner ::= '+alternatives(determiners),
  'noun ::= '+alternatives(nouns)
 ].join('\n')
}
export function faithfulLine(text,facts,source,seen){
 if(!/^[A-Z][a-zA-Z ,'-]{3,85}\.$/.test(text||'')||!permitted(source,text,seen))return false
 const {actor,item,other,action,recipient}=facts
 const tokens=words(text),allowed=verbs[action]
 if(!allowed||tokens.length>12||!['the','a','an'].includes(tokens[0])||tokens[1]!==actor)return false
 if(/[A-Z]/.test(text.slice(1)))return false
 const predicate=tokens.slice(2).join(' ')
 if(action==='SIT')return /^(sits( down)?|settles down)$/.test(predicate)
 if(action==='STAND')return /^(stands up|gets up|rises)$/.test(predicate)
 const names=[actor,recipient,other,...words(facts.label||item)].filter(Boolean)
 const starts=new Set([actor,recipient,other,words(facts.label||item)[0]].filter(Boolean))
 if(tokens.some((w,i)=>starts.has(w)&&!determiners.includes(tokens[i-1])))return false
 if(tokens.some(t=>!names.includes(t)&&!allowed.includes(t)&&!articles.has(t)&&!modifiers[action]?.includes(t)&&
   !(action==='POUR'&&material.has(t))))return false
 if(tokens.filter(t=>t===item).length!==1||!allowed.includes(tokens[2]))return false
 if(facts.label&&!(' '+tokens.join(' ')+' ').includes(' '+facts.label+' '))return false
 if(action==='APPROACH')return ['brings','moves','carries','draws'].includes(tokens[2])&&
   tokens.length===6&&['a','an','the'].includes(tokens[3])&&tokens[4]===item&&['closer','nearer'].includes(tokens[5])
 if(action==='TRANSFER'){
  const end=tokens.lastIndexOf(recipient)
  return end>2&&tokens.filter(t=>allowed.includes(t)).length===1&&
   (end===tokens.length-1&&tokens[end-2]==='to'&&tokens[end-3]===item||
    end===4&&tokens.at(-1)===item)&&tokens[1]!==item
 }
 if(action==='LIFT_EXTEND'){
  // Coordinated verbs can share one object. In that construction there
  // must be no second object, recipient, or dangling pronoun.
  const noun=facts.label||item
  const shared=predicate.match(/^(lifts|raises|picks up) and (holds out|extends|presents) (the|an?) (.+)$/)
  if(shared)return shared[4]===noun
  const [lift,offer,...rest]=predicate.split(' and ')
  const direct=lift.match(/^(lifts|raises|picks up) (the|an?) (.+)$/)
  return !rest.length&&direct?.[3]===noun&&/^(holds it (out|forward)|extends it( forward| out)?|presents it|offers it)$/.test(offer||'')
 }
 if(action==='EXTEND'){
  const extended=tokens.some(t=>['extends','offers','presents'].includes(t))||
   tokens.includes('holds')&&tokens.some(t=>['out','forward'].includes(t))
  return extended
 }
 if(!other||other===item||tokens.filter(t=>t===other).length!==1)return false
 const target=tokens.indexOf(item),tool=tokens.indexOf(other)
 const follows=(position,from)=>from>=2&&(position===from+1||
  position===from+2&&['the','a','an'].includes(tokens[from+1]))
 const after=(position,...terms)=>terms.some(t=>follows(position,tokens.indexOf(t)))
 if(action==='POUR'){
  // Preserve source and destination. Reject the common mistranslation
  // in which the implement itself becomes the material being poured.
  if(tokens.includes('fill')||tokens.includes('fills')){
   return after(target,'fill','fills')&&after(tool,'with','using','from','uses')
  }
  if(['tips','tilts','empties'].includes(tokens[2])){
   return follows(tool,2)&&after(target,'into','over','above')&&tool<target
  }
  return (tokens.includes('pours')||tokens.includes('pour'))&&after(target,'into','in')&&
   after(tool,'from','using','with','uses')&&!after(tool,'pours','pour')
 }
 if(action==='POSITION')return follows(tool,2)&&after(target,'above','over')
 if(action==='SCOOP')return after(target,'from')&&after(tool,'with','using','uses')
 if(action==='APPLY')return after(tool,'applies','uses')&&after(target,'to')
 return after(target,...allowed.filter(v=>v!=='uses'))&&after(tool,'with','using','uses')
}

export async function writeAction(ctx,facts,seen){
 return ctx.invoke('narrate_action',async span=>{
  for(const role of ['review','primary']){
   check(ctx.stop)
   try{
    const text=await ctx.ask(actionRequest(facts,role==='primary'),role)
    check(ctx.stop)
    if(faithfulLine(text,facts,ctx.source,seen)){
     span?.setAttributes({'story.writer':role,'story.action':facts.action,'story.accepted':true})
     return {line:text,writer:role}
    }
   }catch{check(ctx.stop)}
  }
  span?.setAttributes({'story.action':facts.action,'story.accepted':false})
 },{'story.shot':ctx.event.index})
}

// Recheck at most two fields in isolation. There is no earlier scene
// context in this tool and no access to a subsequent handoff.
function differences(a,b){
 if(!a||!b||a.other!==b.other)return []
 return ['item','action'].filter(k=>a[k]!==b[k])
}
async function inspectDifference(ctx,reads,close,field){
 const choices=[...new Set([...reads.map(r=>r[field]),'UNKNOWN'])].sort()
 if(!choices.every(t=>/^[a-zA-Z]+$/.test(t)))return
 return ctx.invoke('check_relation',async span=>{
  const question=field==='item'?
   'Which of the candidates best describes what is held in the hand underneath the tool? Consider its shape and how it is supported. Ignore background objects.':
   'Which candidate describes the action that is directly visible at the tool tip? Require a visible flow or stream for a pour. Use UNKNOWN if ambiguous.'
  const votes=[]
  for(const [i,role] of ['primary','review'].entries()){
   check(ctx.stop)
   try{
    const order=i?choices.slice().reverse():choices
    const text=await ctx.ask({stage:'check_relation',images:close,choices:order,
     prompt:question+' Reply with one label. Candidates (data): '+JSON.stringify(order)},role)
    votes.push(text)
   }catch{check(ctx.stop);return}
  }
  const agree=votes[0]===votes[1]&&choices.includes(votes[0])&&votes[0]!=='UNKNOWN'
  span?.setAttributes({'story.field':field,'story.agreed':agree})
  if(agree)return votes[0]
 },{'story.shot':ctx.event.index})
}

export async function readPreparation(ctx){
 const {shot,record,event,invoke,stop,images,shots}=ctx
 if(record?.kind!=='inventory'||event.reason==='protected_or_invalid'||shot.frames.length<3)return
 const pair=shot.frames.slice(0,2)
 if(pair[0]<shot.start||pair[1]<=pair[0]||pair[1]>=shot.end)return
 const seen=Math.ceil(pair[1]*1000/24)/1000
 if(seen>=event.end)return
 check(stop)
 return invoke('follow_work',async span=>{
  let crop
  try{crop=await ctx.track(pair)}catch{check(stop);return}
  if(!Number.isInteger(crop?.tracks)||crop.tracks<6||crop.images?.length!==2)return
  const earlier=contextFrame(shots,shot)
  const context=previousImage(earlier,images),close=cropped(crop.images)
  span?.setAttributes({'story.track_count':crop.tracks,'story.evidence_frame':pair[1],'story.has_context':!!context.length})
  const reads=await readPair(ctx,'read_preparation',role=>{
   const wide=role==='review'?[label('Current wide view.'),...images([pair[0]]).filter(v=>v.type==='image_url')]:[]
   return workRequest([...context,...wide],close,role)
  },parseWork)
  const fields=differences(...reads)
  const resolved=reads.map(r=>r&&{...r})
  for(const field of fields){
   const answer=await inspectDifference(ctx,reads,close,field)
   if(!answer){span?.setAttribute('story.agreed',false);return}
   for(const v of resolved)v[field]=answer
  }
  const facts=resolveWork(resolved)
  if(!facts){span?.setAttribute('story.agreed',false);return}
  const match=facts.actor==='person'&&context.length&&reads.every(v=>['PERSON','UNKNOWN'].includes(v.actor))
  if(match)facts.actor=await identifyActor(ctx,context,pair)||facts.actor
  span?.setAttributes({'story.agreed':true,'story.action':facts.action})
  const spoken=await writeAction(ctx,facts,seen)
  if(!spoken)return
  const {actor,item,other,action}=facts
  const contact={state:'USE',actor,item,other,action,origin:'work_'+spoken.writer,history:false}
  const steps=[...event.steps,'follow_work','read_preparation',...fields.map(()=>'check_relation'),...(match?['match_active_person']:[]),'narrate_action']
  return {...event,seen,steps,decision:'PROPOSE',priority:'main',reason:'observed_work',contact,line:spoken.line}
 },{'story.shot':event.index})
}

export async function describeParticipants(ctx,previous){
 const {event,record,shot,shots,images,invoke}=ctx
 const contact=event.contact
 if(!['TRANSFER','EXTEND'].includes(contact?.state)||event.decision!=='PROPOSE'||!contact.item)return event
 const available=shot.frames.filter(f=>f>=shot.start&&f<shot.end&&f/24<=event.seen)
 if(available.length<2)return event
 const prior=shots[event.index-1]
 const priorUse=previous?.decision==='PROPOSE'&&previous.contact?.state==='USE'&&
  previous.index===event.index-1&&previous.contact.item===contact.item&&event.begin>=previous.end&&event.begin-previous.end<.25
 const context=priorUse?prior?.frames[2]:undefined
 const history=previousImage(context!==undefined&&context<shot.start?context:undefined,images)
 const label=contactLabel(contact,record)
 const attempted={...event,steps:[...event.steps,'identify_participants']}
 return invoke('follow_holder',async span=>{
  const indices=[...new Set([available[0],available[Math.floor(available.length/2)],available.at(-1)])]
  const views=await readPair(ctx,'identify_participants',role=>{
   const frames=role==='primary'&&available.length>3?[available[1],available.at(-2),available.at(-1)]:indices
   return handsRequest(history,images(frames),label)
  },parseHands)
  let facts=resolveHands(views,contact,priorUse?previous:null)
  if(!facts&&priorUse&&contact.state==='TRANSFER'&&history.length){
   attempted.steps.push('compare_holders_at_endpoints')
   facts=await matchEndpoints(ctx,previous,history,available,label)
  }
  span?.setAttributes({'story.confirmed':!!facts,'story.continued':!!facts?.linked,'story.evidence_frame':indices.at(-1)})
  if(!facts)return attempted
  // For a disputed moving part, only the dedicated motion comparison
  // can add a lift. Holder identification cannot settle its path.
  if(contact.label&&facts.action==='LIFT_EXTEND')facts.action='EXTEND'
  facts.label=label
  const spoken=await writeAction(ctx,facts,event.seen)
  if(!spoken)return attempted
  const detail={...contact,actor:facts.actor,action:facts.action,recipient:facts.recipient,
   origin:'participants_'+spoken.writer,history:!!facts.linked}
  return {...attempted,steps:[...attempted.steps,'narrate_action'],line:spoken.line,contact:detail,reason:'observed_participants'}
 },{'story.shot':event.index})
}

// Detail crops often exclude faces. Ask about the active person's clothes
// and position in the nearest earlier interaction and the current wide view.
// Never include a later frame to identify the subject of an earlier line.
export async function identifyActor(ctx,context,pair){
 if(!context.length)return
 const images=[...context,...ctx.images([pair[0]])]
 const request={stage:'match_active_person',images,choices:['MAN','WOMAN','PERSON','UNKNOWN'],
  prompt:'The first image shows the people just before a close-up. The second shows a task in progress. Look for the person actually working with their hands. Match the active figure using the position of the arms and their clothing. Who is doing the task? Ignore anyone merely watching. Choose MAN or WOMAN for a clearly visible match. PERSON if unclear. UNKNOWN if no match.'}
 const actors=await readPair(ctx,'match_active_person',()=>request,
  text=>['MAN','WOMAN'].includes(text)?{action:text}:undefined)
 if(actors[0]&&actors[0].action===actors[1]?.action)return actors[0].action.toLowerCase()
}

// Identify each holder in the two clear endpoint views. The earlier
// exchange analysis already checked shared contact and release in between.
// This operation cannot establish a transfer or convert an extension.
export function parseEndpoints(text){
 const m=/^FIRST: (MAN|WOMAN|PERSON|UNKNOWN)\nLAST: (MAN|WOMAN|PERSON|UNKNOWN)\nCHANGE: (DIFFERENT|SAME|UNKNOWN)$/.exec(text||'')
 if(!m)return
 return {actor:m[1],recipient:m[2],action:m[3]}
}
export async function matchEndpoints(ctx,previous,context,available,objectName){
 const {event,images}=ctx
 if(event.contact?.state!=='TRANSFER'||previous?.contact?.state!=='USE'||
  previous.contact.item!==event.contact.item||!context.length||available.length<2)return
 const endpoints=[...context.filter(e=>e.type==='image_url'),label('Later view'),
  ...images([available.at(-1)]).filter(e=>e.type==='image_url')]
 const request={stage:'compare_holders_at_endpoints',images:endpoints,
  responseGrammar:['root ::= "FIRST: " actor "\\nLAST: " actor "\\nCHANGE: " change',
   who,'change ::= "DIFFERENT" | "SAME" | "UNKNOWN"'].join('\n'),
  prompt:'Two images of the same scene at different times. In each image independently identify who is actually holding the object. FIRST is the visible holder in the first image. LAST is the visible holder in the second image. Ignore onlookers and empty hands. Use MAN, WOMAN, PERSON or UNKNOWN. Is the later holder a DIFFERENT person, the SAME person or UNKNOWN? Object (data): '+JSON.stringify(objectName)}
 const views=await readPair(ctx,'compare_holders_at_endpoints',()=>request,parseEndpoints)
 if(!views.every(v=>v?.action==='DIFFERENT'&&v.actor!=='UNKNOWN'&&v.recipient!=='UNKNOWN'))return
 const actor=meanActor(views[0].actor,views[1].actor)
 const recipient=meanActor(views[0].recipient,views[1].recipient)
 if(previous.contact.actor!=='person'&&actor!==previous.contact.actor)return
 if(actor==='person'||recipient==='person'||actor===recipient)return
 return {actor,recipient,item:event.contact.item,action:'TRANSFER',linked:true}
}
