// Qualify an already reviewed subject using only images available when
// the line can first be spoken. A preceding proposal may never be heard.
import {permitted} from './story-agent.mjs'
import {faithfulLine,readPair} from './story-actions.mjs'

const descriptions={
 SHORT_HAIR:'short-haired',LONG_HAIR:'long-haired',BALD:'bald',
 HAT:'hat-wearing',HOOD:'hooded',HELMET:'helmeted'
}
const grammar=[
 'root ::= "LINK: " link "\\nACTOR: " actor "\\nFEATURE: " feature "\\nPEOPLE: " people',
 'link ::= "HOLDER" | "MOVER" | "UNCLEAR"',
 'actor ::= "MAN" | "WOMAN" | "PERSON" | "UNKNOWN"',
 'feature ::= '+[...Object.keys(descriptions),'UNCLEAR'].map(k=>JSON.stringify(k)).join(' | '),
 'people ::= "ONE" | "DISTINCT" | "ALIKE" | "UNCLEAR"'
].join('\n')
function parseActor(text){
 if(typeof text!=='string')return
 const m=/^LINK: (HOLDER|MOVER|UNCLEAR)\nACTOR: (MAN|WOMAN|PERSON|UNKNOWN)\nFEATURE: ([A-Z_]+)\nPEOPLE: (ONE|DISTINCT|ALIKE|UNCLEAR)$/.exec(text)
 if(!m||!Object.hasOwn(descriptions,m[3])&&m[3]!=='UNCLEAR')return
 return {action:m[1],actor:m[2].toLowerCase(),feature:m[3],people:m[4]}
}

function request(task,images,role){
 const track=task.item?(role==='primary'?
  'Follow the moving object. Trace the gripping hand to its arm, shoulder and head. ':
  'Start with the grip in the last image. Use earlier views to check whose arm it is. Ignore bystanders. ')+
  'LINK is HOLDER only for a visible connection between the person and the hand holding the item out. ':
  (role==='primary'?'Track the whole body across the images. ':'Compare the figure with fixed surroundings. Check for another moving person. ')+
  'LINK is MOVER only if one visible person moves relative to the surroundings. Ignore camera motion. '
 return {stage:'distinguish_actor',images,responseGrammar:grammar,prompt:
  'These images are in time order. '+track+'Use UNCLEAR if the link is uncertain. '+
  'ACTOR describes that person. Use PERSON when unsure of MAN or WOMAN and UNKNOWN if unseen. '+
  'FEATURE is the visible hair length or head covering of that actor. Use UNCLEAR if obscured. '+
  'PEOPLE is ONE if only one person is visible, DISTINCT if others are visible and the feature sets this person apart, ALIKE if shared, or UNCLEAR. No names or guesses.'+
  (task.item?' Item to track (data): '+JSON.stringify(task.item):'')}
}

const visible=(shot,event,f)=>Number.isInteger(f)&&f>=shot.start&&f<shot.end&&
 f>=Math.round(event.begin*24)&&f/24<event.end&&f/24<=event.seen
function actorFrames(shot,event){
 if(![event.begin,event.seen,event.end].every(Number.isFinite)||event.begin<0||
   event.seen<event.begin||event.seen>=event.end||shot.index!==undefined&&shot.index!==event.index)return
 const extra=event.motion?.verified&&event.motion.kind==='lift'?event.motion.frames:[]
 const ids=[...new Set([...shot.frames,...(extra||[])])].filter(f=>visible(shot,event,f)).sort((a,b)=>a-b)
 if(ids.length<3)return
 const mid=Math.floor(ids.length/2)
 return {primary:[ids[0],ids[mid],ids.at(-1)],
  review:ids.length>=5?[ids[1],ids[mid],ids.at(-2)]:[ids[0],ids.at(-1)]}
}

function agreedRole(task,views){
 const [a,b]=views
 if(!a||!b||a.action!==task.link||b.action!==task.link||
    a.people!==b.people||!['ONE','DISTINCT'].includes(a.people))return
 if(task.link==='MOVER'&&a.people!=='ONE')return
 if(a.actor==='unknown'||b.actor==='unknown')return
 if(a.actor!==b.actor&&a.actor!=='person'&&b.actor!=='person')return
 return a.actor===b.actor?a.actor:'person'
}

// One still per reader can resolve a missing appearance detail. Neither
// still can establish the action, override a disagreement or name an actor.
const extraFeatures={DARK_HAIR:'dark-haired',LIGHT_HAIR:'light-haired'}
const clothing={LIGHT_CLOTHING:'light clothes',DARK_CLOTHING:'dark clothes'}
const options=[...Object.keys(descriptions),...Object.keys(extraFeatures),...Object.keys(clothing),'UNCLEAR']
const choices=options.map(k=>k.toLowerCase().replace('_',' '))
async function checkAppearance(ctx,task,speaker){
 const {shot,event}=ctx
 const lift=event.motion?.verified&&event.motion.kind==='lift'
 const frames=lift?event.motion.frames?.slice(0,2):task.link==='MOVER'?
  speaker.frames.primary.slice(0,2):speaker.frames.primary.slice(1)
 if(frames?.length!==2||frames[0]>=frames[1]||!frames.every(f=>visible(shot,event,f)))return
 const who=task.link==='MOVER'?'the only person in this picture':'the person reaching out or handling an object'
 // Two unclear multi-frame readings are insufficient support for a fine
 // feature such as hair length. Limit the follow-up to clothing contrast.
 const broad=speaker.views.every(v=>v.feature==='UNCLEAR')
 const allowed=broad?['light clothing','dark clothing','unclear']:choices
 const views=await readPair(ctx,'check_appearance',role=>{
  const images=ctx.images([frames[role==='primary'?0:1]])
  if(!images?.length)throw Error('Missing image')
  if(broad)return {stage:'check_appearance',images,choices:allowed,
   prompt:'Look at the torso of '+who+'. Are the clothes mostly light or mostly dark? Ignore the surroundings, hair and skin. Choose unclear for strong shadows, mixed shades or hidden clothing.'}
  return {stage:'check_appearance',images,choices,
   prompt:'Which visible detail best distinguishes '+who+'? Prefer hair length, a bare scalp or headwear. Otherwise use hair color or clothing. Choose unclear if unsure. Options: '+choices.join(', ')+'.'}
 },text=>allowed.includes(text)?{action:options[choices.indexOf(text)]}:undefined)
 speaker.appearance={frames,views}
 const feature=views[0]?.action
 if(!feature||feature==='UNCLEAR'||feature!==views[1]?.action)return
 if(speaker.views.every(v=>v.feature==='UNCLEAR'||v.feature===feature))return feature
}

const generic=/^(The person|A person|Person) /
const key=s=>(s.toLowerCase().match(/[a-z]+/g)||[]).filter(t=>!['a','an','the'].includes(t)).join(' ')
function taskFor({event,source,draft}){
 const {contact,line}=event
 if(event.decision!=='PROPOSE'||event.approved!==undefined||event.lead||event.speaker||
   !permitted(source,line,event.seen)||!generic.test(line))return
 if(contact?.state==='EXTEND'&&contact.actor==='person'&&['LIFT_EXTEND','EXTEND'].includes(contact.action)&&
    /^[a-z]+$/.test(contact.item||'')){
  const label=line.match(new RegExp(' (?:the|an?) ((?:[a-z]+ )?'+contact.item+')\\b'))?.[1]
  if(label&&faithfulLine(line,{...contact,label},source,event.seen))return {link:'HOLDER',item:label}
 }
 // A subject edit must never rescue a reviewer who just echoed the draft.
 if(contact||event.motion||! /^(moves|runs|walks|steps|backs) /.test(line.replace(generic,'')))return
 if(event.reason==='second_view'||event.reason==='reviewer_edit'&&draft?.line&&key(line)!==key(draft.line))
  return {link:'MOVER'}
}

export async function clarifyActor(ctx,previous){
 const {event,shot,source}=ctx
 const task=taskFor(ctx)
 if(!task||previous?.line?.toLowerCase()===event.line.toLowerCase())return event
 const frames=actorFrames(shot,event)
 if(!frames)return event
 const views=await readPair(ctx,'distinguish_actor',role=>{
  const images=ctx.images(frames[role])
  if(!Array.isArray(images)||images.length<frames[role].length)throw Error('Missing images')
  return request(task,images,role)
 },parseActor)
 const speaker={frames,views,verified:false}
 const result={...event,speaker,steps:[...event.steps,'distinguish_actor']}
 const actor=agreedRole(task,views)
 if(!actor||actor!=='person'&&event.motion?.views?.some(v=>
   ['man','woman'].includes(v?.actor)&&v.actor!==actor))return result
 let feature=views[0].feature
 if(views.some(v=>v.feature==='UNCLEAR')){
  feature=await checkAppearance(ctx,task,speaker)
  if(speaker.appearance)result.steps.push('check_appearance')
  if(!feature)return result
 }else if(feature!==views[1].feature)return result
 // Only replace the subject. Retain the model's entire predicate, including
 // both actions of a coordinated verb phrase, its object and any modifiers.
 const noun=actor==='person'?'figure':actor
 const label=clothing[feature]?noun+' in '+clothing[feature]:(descriptions[feature]||extraFeatures[feature])+' '+noun
 const article=event.line.startsWith('The ')?'The ':'A '
 const line=event.line.replace(generic,article+label+' ')
 if(line.split(/\s+/).length>12||!permitted(source,line,event.seen))return result
 Object.assign(speaker,{verified:true,label})
 if(event.contact)result.contact={...event.contact,actor}
 return {...result,line}
}
