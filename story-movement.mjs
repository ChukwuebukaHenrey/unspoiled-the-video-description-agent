// Split an early physical change from a later outcome. A later view can
// trigger an investigation, but cannot be used to date or write an early cue.
import {readPair,writeAction} from './story-actions.mjs'
import {head} from './story-objects.mjs'

const attempt=/\b(may|might|seems|before|not|never|tries|starts|begins|attempts|almost|about to|halfway)\b/i
const kindOfPose=text=>/\bsits down\b/i.test(text)?'SIT':/\b(stands up|gets up)\b/i.test(text)?'STAND':undefined

export function movementTask(event,previous,record){
 if(event.decision!=='PROPOSE'||!event.line||attempt.test(event.line))return
 const c=event.contact,prior=previous?.contact
 if(c?.state==='TRANSFER'&&c.history&&c.item&&prior?.state==='USE'&&prior.item===c.item&&
   previous.decision==='PROPOSE'&&previous.index+1===event.index&&previous.end<=event.begin&&
   event.begin-previous.end<.25&&['man','woman','person'].includes(prior.actor)&&prior.actor===c.actor){
  // The noun and actor are already established in the earlier shot.
  return {kind:'approach',actor:prior.actor,item:prior.item}
 }
 if(c?.state==='EXTEND'&&c.item&&c.action!=='LIFT_EXTEND'&&!/\b(lifts|raises|picks up)\b/i.test(event.line)){
  const labels=record?.views.map(view=>view.facts?.item)||[]
  const label=labels.length===2&&labels[0]===labels[1]&&head(labels[0])===c.item&&
    /^[a-z]+( [a-z]+)?$/.test(labels[0])?labels[0]:c.item
  return {kind:'lift',item:c.item,label}
 }
 const action=kindOfPose(event.line)
 if(!c&&action)return {kind:'posture',action}
}

// Use a bounded prefix of the old evidence. Across a handoff leave the
// second half for release. For body movement allow time to settle after
// the optical peak. For an extension include the turn before full reach.
export function movementFrames({start,end,frames,peak},seen,kind){
 const first=frames[0]
 const limit=Math.min(end-1,Math.floor(seen*24+1e-6))
 const length=limit-first
 if(!Number.isInteger(first)||!Number.isInteger(limit)||first<start||length<16)return
 const point=r=>first+Math.round(r*length)
 const focus=(lo,hi)=>Math.max(point(lo),Math.min(point(hi),peak))
 let ids
 if(kind==='approach')ids=[first,point(.21),point(.42)]
 if(kind==='posture'){
  const middle=focus(.37,.59)
  ids=[first,middle,middle+Math.max(4,Math.round(length*.11))]
 }
 if(kind==='lift')ids=[point(.2),point(.43),focus(.63,.78)]
 if(ids?.every((id,i)=>Number.isInteger(id)&&id>=start&&id<limit&&(i===0||ids[i-1]<id)))return ids
}

const options={
 approach:['NEARER','REACH_ONLY','AWAY','STILL','UNCLEAR'],
 posture:['SIT','STAND','BEND','CROUCH','STILL','UNCLEAR'],
 lift:['RAISED','LOWERED','LEVEL','STILL','UNCLEAR']
}
const actor='actor ::= "MAN" | "WOMAN" | "PERSON" | "UNKNOWN"'
export function movementRequest(task,images,role){
 const {kind,item,label}=task
 const question={
  approach:'Watch the object in the original holder’s hand in relation to the other person. Does the holder actually bring it nearer to that person? NEARER requires motion of the held object itself toward the other person. REACH_ONLY if only the empty hand comes closer. AWAY if the item moves back. STILL for no change. Ignore camera motion.',
  posture:'Follow the person whose body changes height. Compare their hips and torso to the floor. SIT means a transition from upright to actually seated by the last image. STAND means a seated person stands up. BEND or CROUCH if still lowering or still on their feet. STILL for no change. Ignore any already seated onlooker.',
  lift:'Focus on the movable part being handled. Compare its vertical position to the surroundings, including where it begins. RAISED means a hand picks it up or visibly moves it from low to high. LOWERED if it moves down. LEVEL if only moving forward at the same height. STILL if it does not move. Ignore camera movement, the fixed base and other objects.'
 }[kind]
 const choices=options[kind].map(v=>JSON.stringify(v)).join(' | ')
 return {stage:'inspect_'+kind,images,responseGrammar:[
  'root ::= "ACTOR: " actor "\\nMOTION: " motion',actor,'motion ::= '+choices
 ].join('\n'),prompt:'These images are in time order. '+(role==='review'?'Independently compare the first and last positions. Use the middle view to check the path. ':'')+question+
  ' ACTOR is the active person. Use PERSON if not identifiable. Use UNCLEAR if the motion cannot be established. Do not predict any later action.'+
  (item?' Item to track (data): '+JSON.stringify(label||item):'')}
}

export function parseMotion(value,kind){
 const m=/^ACTOR: (MAN|WOMAN|PERSON|UNKNOWN)\nMOTION: ([A-Z_]+)$/.exec(value||'')
 if(m&&options[kind]?.includes(m[2]))return {actor:m[1].toLowerCase(),action:m[2]}
}

export function motionFacts(task,views){
 const [a,b]=views
 if(views.length!==2||!a||!b||a.action!==b.action)return
 const specific=[...new Set([a.actor,b.actor].filter(s=>['man','woman'].includes(s)))]
 if(specific.length>1)return
 const actor=a.actor===b.actor&&specific.length===1?a.actor:'person'
 if(task.kind==='approach'&&a.action==='NEARER'){
  if(specific.length&&task.actor!=='person'&&specific[0]!==task.actor)return
  return {actor:task.actor,action:'APPROACH',item:task.item}
 }
 if(task.kind==='lift'&&a.action==='RAISED')return {actor,action:'LIFT_EXTEND',item:task.item,label:task.label}
 if(task.kind==='posture'&&a.action===task.action)return {actor,action:task.action}
}

export async function inspectMovement(ctx,previous){
 const {event,shot,record,stop}=ctx
 const task=movementTask(event,previous,record)
 if(!task)return event
 const frames=movementFrames(shot,event.seen,task.kind)
 if(!frames)return event
 const why='inspect_'+task.kind
 const base={...event,steps:[...event.steps,why]}
 return ctx.invoke('locate_movement',async span=>{
  if(stop())throw Error('Stopped')
  try{await ctx.sample(frames)}
  catch{
   if(stop())throw Error('Stopped')
   span?.setAttribute('story.sampling_failed',true)
   return base
  }
  const images=ctx.images(frames)
  const views=await readPair(ctx,why,role=>movementRequest(task,images,role),text=>parseMotion(text,task.kind))
  const facts=motionFacts(task,views)
  const motion={kind:task.kind,frames,views,verified:!!facts}
  base.motion=motion
  span?.setAttributes({'story.verified':!!facts,'story.evidence_frame':frames.at(-1)})
  if(!facts)return base
  // A combined lift and extension still needs the later extension evidence.
  const seen=task.kind==='lift'?event.seen:Math.ceil(frames.at(-1)*1000/24)/1000
  if(seen<event.begin||seen>event.seen||seen>=event.end)return base
  const spoken=await writeAction(ctx,facts,seen)
  if(!spoken)return base
  const {writer,line}=spoken
  const change={line,seen,priority:'main',reason:'observed_'+task.kind,bounded:true}
  const steps=[...base.steps,'narrate_action']
  span?.setAttributes({'story.motion_written':true,'story.phase':task.kind,'story.writer':writer})
  if(task.kind==='approach'){
   // Preserve the independent exchange and never speak its outcome early.
   return {...base,steps,lead:{...change,begin:event.begin,end:event.seen,index:event.index,
    phase:'lead',decision:'PROPOSE',steps:[why,'narrate_action']}}
  }
  const revised={...base,...change,steps}
  if(task.kind==='lift')revised.contact={...event.contact,action:facts.action,actor:facts.actor,origin:'movement_'+writer}
  return revised
 },{'story.shot':event.index,'story.movement':task.kind})
}

// Keep one entry per shot for continuity and editor addressing. Only the
// approved/rendered timeline expands to multiple independently timed lines.
export const actionBeats=events=>events.flatMap(event=>
 event.decision==='PROPOSE'&&event.lead?.decision==='PROPOSE'?[event.lead,event]:[event])
