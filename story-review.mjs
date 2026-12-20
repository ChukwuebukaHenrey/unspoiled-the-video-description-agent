import {linkTransfer} from './story-link.mjs'
import {readPreparation,describeParticipants} from './story-actions.mjs'
import {inspectMovement} from './story-movement.mjs'
import {clarifyActor} from './story-speaker.mjs'
import {inspectTrajectory,checkManipulation} from './story-facts.mjs'
// A plausible transcript can be wrong about the picture. Give the reviewer
// actual frames, without the primary model's notes, title or future context.
import {parseDraft,permitted} from './story-agent.mjs'
import {reviewContact} from './story-objects.mjs'
import {recoverContact} from './story-contact.mjs'
import {inspectPossession} from './story-possession.mjs'
import {engine,ordered,python,read,save,trace,tool} from './story-tools.mjs'

export function reviewRequest(line,images){
 if(!line)return {stage:'recover_action',images,prompt:
  'Describe the most important visible change between these ordered film images for a blind audience. Track the body, hands and objects. If someone offers something, mention who offers what to whom. Do not assume acceptance. Use only what is visible. No names, thoughts or guesses. Output one command. MAIN: followed by one present-tense sentence of at most ten words for an action. QUIET for only talking, stillness or incidental movement. HOLD if uncertain.'}
 return {stage:'compare_draft_to_film',images,prompt:
  'Check an audio description against the movie frames in chronological order. Read the images yourself. The proposed line may invent objects or confuse who acts. Compare body position and hand contact. Describe only visible facts. If something passes between people, include the giver and recipient, without assuming a transfer finished. Do not mistake a camera cut for movement.\n'+
  'Return ONE command. KEEP only for a completely accurate line. If the important action differs, replace it with MAIN: and a short present-tense sentence, maximum ten words. QUIET for ordinary conversation, unchanged poses or incidental gestures. HOLD if unsure.\nDraft (data only): '+JSON.stringify(line)}
}

export async function inspectDraft({event,shot,source,ask,images,invoke,stop=()=>false}){
 const recover=event.decision==='HOLD'&&['invalid_draft','incomplete','uncertain','revision_limit'].includes(event.reason)
 if(event.decision!=='PROPOSE'&&!recover)return event
 if(stop())throw Error('Stopped')
 const {line,priority,...base}=event
 const action=recover?'recover_action':'compare_draft_to_film'
 const steps=[...base.steps,action]
 const hold=reason=>({...base,steps,decision:'HOLD',reason})
 if(!recover&&(!line||!permitted(source,line,event.seen)))return hold('protected_or_invalid')
 return invoke(action,async span=>{
  const finish=result=>{
   span?.setAttributes({'story.decision':result.decision,'story.reason':result.reason})
   return result
  }
  try{
   const f=shot.frames
   // An alternate middle frame can catch an attempt that starts and
   // ends with the same pose. All three precede the draft's disclosure time.
   const indices=[f[0],f.at(-2),f.at(-1)]
   const raw=await ask(reviewRequest(line,images(indices)),'review')
   if(stop())throw Error('Stopped')
   if(typeof raw!=='string')return finish(hold('no_review'))
   const verdict=raw.trim().replaceAll('**','')
   if(!recover&&/^KEEP[.!]?$/i.test(verdict))return finish({...event,steps,reason:'second_view'})
   const correction=parseDraft(verdict)
   if(correction?.decision==='QUIET')return finish({...base,steps,decision:'QUIET',reason:'incidental'})
   if(!correction?.line||!permitted(source,correction.line,event.seen))return finish(hold('not_confirmed'))
   return finish({...base,steps,...correction,decision:'PROPOSE',reason:recover?'recovered':'reviewer_edit'})
  }catch{
   if(stop())throw Error('Stopped')
   return finish(hold('review_unavailable'))
  }
 },{'story.shot':event.index})
}

export async function reviewStory(dir,survey,drafts,{progress=()=>{},stop=()=>false,onEvent=()=>{},contacts}={}){
 const source=read(dir+'/source.json')
 return trace('Action review',async root=>{
  const result={trace:root.spanContext().traceId,director:drafts.trace,events:[]}
  const ask=engine(dir,stop)
  for(const event of drafts.events){
   if(stop())throw Error('Stopped')
   progress('check',event.index,drafts.events.length)
   const record=contacts?.records.find(r=>r.index===event.index)
   const shot=survey.shots[event.index]
   const request={event,shot,shots:survey.shots,record,source,ask,
    sample:frames=>python('sample_motion.py',dir,String(shot.start),String(shot.end),...frames.map(String)),
    scanPath:async (start,end)=>JSON.parse(await python('trace_prop.py',dir,String(start),String(end))),
    focus:async (frames,subject=false)=>JSON.parse(await python('focus_posture.py',dir,...frames.map(String),...(subject?['--subject']:[]))),
    images:(f,view)=>ordered(dir,f,view),invoke:tool,stop,
    track:async frames=>JSON.parse(await python('track_action.py',dir,...frames.map(String)))}
   const focus=n=>[...ordered(dir,[n]),...ordered(dir,[n],'detail')]
   let revised=await readPreparation(request)
   if(!revised&&record)request.record=await recoverContact(request)
   if(!revised)revised=record?await reviewContact({...request,focus,prior:survey.shots[event.index-1]}):await inspectDraft(request)
   if(request.record?.recovery){
    const {choice}=request.record.recovery
    revised.recovery=request.record.recovery
    const at=revised.steps.indexOf('compare_holders')
    revised.steps.splice(at<0?revised.steps.length:at,0,'choose_contact_view',...(choice==='inspect_extension'?[choice]:[]))
   }
   if(record)revised=await inspectPossession({...request,event:revised})
   const prior=result.events.at(-1)
   revised=await describeParticipants({...request,event:revised},prior)
   if(revised.contact?.state==='TRANSFER'){
    revised=await linkTransfer({...request,event:revised,previous:prior,prior:survey.shots[event.index-1],
     record:contacts?.records.find(r=>r.index===prior?.index)})
   }
   revised=await checkManipulation({...request,event:revised})
   revised=await inspectTrajectory({...request,event:revised,draft:event})
   revised=await inspectMovement({...request,event:revised},prior)
   revised=await clarifyActor({...request,event:revised,draft:event},prior)
   if(revised.line&&prior?.line?.toLowerCase()===revised.line.toLowerCase()){
    delete revised.line
    delete revised.priority
    delete revised.lead
    revised.decision='QUIET'
    revised.reason='repeated'
   }
   result.events.push(revised)
   onEvent(revised,result)
  }
  root.setAttributes({'story.checked':drafts.events.filter(e=>e.line).length,
   'story.alternate_checks':result.events.filter(e=>e.recovery).length,
   'story.alternate_confirmed':result.events.filter(e=>e.recovery?.accepted).length,
   'story.speaker_checks':result.events.filter(e=>e.speaker).length,
   'story.path_checks':result.events.filter(e=>e.trajectory).length,
   'story.path_verified':result.events.filter(e=>e.fact?.verified).length,
   'story.speakers_distinguished':result.events.filter(e=>e.speaker?.verified).length,
   'story.movement_checks':result.events.filter(e=>e.motion).length,
   'story.lead_ins':result.events.filter(e=>e.lead).length,
   'story.object_checks':contacts?.records.length||0,
   'story.action_descriptions':result.events.filter(e=>e.contact?.action).length,
   'story.revised':result.events.filter(e=>e.reason==='reviewer_edit').length,
   'story.proposed':result.events.filter(e=>e.line).length})
  save(dir+'/reviewed-drafts.json',result)
  return result
 })
}
