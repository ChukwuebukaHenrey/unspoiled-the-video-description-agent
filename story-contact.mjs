// The actor, object and state are read from pixels. The original observation
// selects the next view. Its wording is never given to either visual witness.
import {engine,ordered,save,trace,tool,read} from './story-tools.mjs'
import {permitted} from './story-agent.mjs'

const take=/\b(receiv(?:es?|ed|ing)|accepts?|takes? .{1,32} from|changes? hands|hands? (?:close|closes) around|previously held by|handed to|takes? hold)\b/i
const present=/\b(offers?|passes|hands (?:an?|the|her|him)|holds? out|extends? (?:an?|the|it|this)|presents? (?:an?|the)|hands over)\b/i
const handling=/\b(hold(?:s|ing)?|grips?|hand(?:s)?|grasp(?:s|ing)?|lift(?:s|ing)?|place[ds]?|lowers?)\b/i
const unresolved=/\b(small |other |unidentified |different )?(object|item|something) (in (?:the |one |their |his |her )?hand|no longer)|\b(?:other|each) hand\b|\b(?:fills?|pours?|scoop(?:s|ing)?|drains?|dips?)\b/i
const negative=/\b(?:no (?:one|person|people|movement|hands?)|without (?:contact|touching)|no visible person|does not|doesn't|never)\b/i

export function contactKind(shot){
 const o=shot?.observation
 if(!o||shot.frames.length<4||shot.end-shot.start<12||negative.test(o.action))return
 const combined=o.first+' '+o.last+' '+o.action
 if(take.test(combined))return 'exchange'
 if(present.test(o.action+' '+o.last)&&!/\bextends? (?:an?|the) (?:arm|hand|finger)\b/i.test(o.action))return 'extension'
 if(handling.test(combined)&&unresolved.test(combined))return 'inventory'
}

const format='Give exactly four short lines. Use plain words without proper names. No guesses about unseen contents, intent, identities or future actions.\n'+
 'ITEM: common noun for the main object or unknown\n'+
 'OTHER: common noun for a separate implement or none\n'+
 'STATE: one of USE, LIFT, EXTEND, SHARE, TRANSFER, NONE, UNCLEAR\n'+
 'LINE: one natural present-tense audio description with the actor, the action and the item in at most ten words. Use HOLD if unclear.'
const stateRules='USE for using two objects together. LIFT for picking up. EXTEND if someone holds an object out and keeps it. SHARE if two people touch it. TRANSFER only when a second person now holds it alone. NONE for no such action.'
const situation={
 inventory:'Look at each hand separately. Identify the object being supported and any implement used with it. Which object stays in hand as the implement moves? Describe their relation without assuming a handoff. ITEM is the object being supported. OTHER is the implement.',
 exchange:'Follow the item between hands. Describe the giver and recipient together if a handoff completes. Do not claim a release without the change in contact.',
 extension:'Follow the moving item and compare its position to the holder and any stationary part. Does it move toward someone or the viewer? Describe lifting and holding out if visible. An outstretched arm does not prove a handoff.'
}
export function contactRequest(kind,images,detail=false){
 return {stage:detail?'check_contact':'track_contact',images,prompt:
  (detail?'Compare these closer views in order. Name objects by their visible shape. ':'Watch these movie frames in order. ')+
  situation[kind]+' '+stateRules+'\n'+format}
}
const cleanNoun=n=>n.toLowerCase().replace(/^(the|an?)\s+/,'').replace(/[.!,]+$/,'').trim()
const states=new Set(['USE','LIFT','EXTEND','SHARE','TRANSFER','NONE','UNCLEAR'])
export function parseContact(value){
 if(typeof value!=='string'||value.length>580)return null
 const fields={}
 for(const line of value.replaceAll('**','').trim().split(/\r?\n/).filter(x=>x.trim())){
  const matched=/^\s*(ITEM|OTHER|STATE|LINE)\s*:\s*(.+?)\s*$/i.exec(line)
  if(!matched)return null
  const key=matched[1].toLowerCase()
  if(fields[key]||/\b(ITEM|OTHER|STATE|LINE):/i.test(matched[2]))return null
  fields[key]=matched[2]
 }
 if(Object.keys(fields).length!==4)return null
 fields.state=fields.state.toUpperCase().replace(/[.!]$/,'')
 if(!states.has(fields.state))return null
 for(const prop of ['item','other']){
  fields[prop]=cleanNoun(fields[prop])
  if(!/^[a-z][a-z -]{0,44}$/.test(fields[prop])||fields[prop].split(/\s+/).length>5)return null
 }
 return fields
}

// For an early action only use a causal prefix. Full-clip observation can
// flag an inconsistency but must not move a late fact into that prefix.
export function contactFrames(shot,kind,late=false){
 const f=shot.frames
 const prefix=kind==='inventory'||kind==='exchange'
 if(prefix&&!late)return [f[0],f[1],f[2]]
 return [f[0],f[2],f.at(-1)]
}

export async function inspectObjects(dir,survey,{stop=()=>false,progress=()=>{},onEvent=()=>{}}={}){
 const ask=engine(dir,stop),source=read(dir+'/source.json')
 const tasks=survey.shots.filter(shot=>contactKind(shot))
 return trace('Object tracking',async root=>{
  const ledger={trace:root.spanContext().traceId,survey:survey.trace,records:[]}
  for(const [i,shot] of tasks.entries()){
   if(stop())throw Error('Stopped')
   progress('track',i,tasks.length)
   const kind=contactKind(shot)
   const record={index:shot.index,kind,views:[]}
   const look=async(detail,late=false)=>{
    const frames=contactFrames(shot,kind,late)
    const view=await tool(detail?'check_contact':'track_contact',async span=>{
     const photos=ordered(dir,frames,detail?'detail':'frame')
     let facts
     try{
      const text=await ask(contactRequest(kind,photos,detail),detail?'primary':'review')
      facts=parseContact(text)
     }catch{if(stop())throw Error('Stopped')}
     const seen=Math.ceil(frames.at(-1)*1000/24)/1000
     if(facts&&!permitted(source,facts.line,seen))delete facts.line
     span.setAttributes({'story.valid_format':!!facts,'story.contact':facts?.state||'INVALID','story.evidence_frame':frames.at(-1)})
     return {frames,seen,role:detail?'primary':'review',facts}
    },{'story.shot':shot.index,'story.inspection':kind,'story.late':late})
    record.views.push(view)
    return view
   }
   // The two models work independently. Use a closer view for the
   // primary model to increase the area of the frame occupied by hands.
   await look(false)
   await look(true)
   ledger.records.push(record)
   onEvent(record,ledger)
  }
  root.setAttribute('story.inspected',ledger.records.length)
  save(dir+'/contacts.json',ledger)
  return ledger
 })
}

// A bounded retry for contradictory items, conflicting states or malformed
// free-form responses. This schema constrains structure, never object names.
// It requires one observation for the sequence rather than one per frame.
export const contactGrammar=[
 'root ::= "ITEM: " noun "\\nOTHER: " noun "\\nSTATE: " phase "\\nLINE: " line',
 'noun ::= [a-zA-Z] [a-zA-Z -]{0,38}',
 'phase ::= "USE" | "LIFT" | "EXTEND" | "SHARE" | "TRANSFER" | "NONE" | "UNCLEAR"',
 'line ::= "HOLD" | [A-Z] [a-zA-Z ,\'-]{2,110} "."'
].join('\n')

export function secondLook(kind,images){
 const focus={
  inventory:'Look at the shape of the item actually supported in one hand. Distinguish it from objects on the ground and the utensil or tool used with it. Report the supported item as ITEM and the tool as OTHER. Describe how the two are being used together. Omit the contents.',
  exchange:'Who holds the item at the beginning, and who holds it alone at the end? If it changes hands, name both people in one sentence describing that exchange. A reach alone is not a transfer.',
  extension:'Identify the object being moved out toward the viewer, if any. Separate it from anything held still. For an extension, describe the movement and the item still held. Do not guess the destination or recipient.'
 }
 return {stage:'inspect_dispute',images,responseGrammar:contactGrammar,prompt:
  'A single movie action in time order. '+focus[kind]+' '+stateRules+
  '\nGive one record for the entire sequence. Use only visible facts. ITEM and OTHER are short common nouns. Use unknown if unreadable and none when absent. STATE is the main action. LINE is one concise natural audio description in present tense for a blind viewer. Use simple words, no names or guesses. Use HOLD if unsure.'}
}

function followFrames(record,current,previous,role){
 const f=current.frames
 if(record.kind==='inventory'){
  // Alternate camera on the same early evidence. Ask about the items
  // before the hands move out of frame.
  return role==='review'?[[f[0],'detail'],[f[1],'detail']]:[[f[0],'frame'],[f[0],'detail'],[f[1],'detail']]
 }
 if(record.kind==='exchange'){
  return [[f[0],'frame'],[f[1],role==='review'?'detail':'frame'],[f[2],'frame']]
 }
 // Distinguish a detachable part from a nearby prop by providing one
 // preceding wide view where available. Never show a subsequent shot.
 const context=previous?.observation?[[previous.frames.at(-1),'frame']]:[]
 return [...context,[f[1],'frame'],[f[2],'frame'],[f.at(-1),role==='review'?'frame':'detail']]
}
export async function inspectDisputes(dir,survey,ledger,{progress=()=>{},stop=()=>false,onEvent=()=>{}}={}){
 const {matchContact}=await import('./story-objects.mjs')
 const ask=engine(dir,stop),source=read(dir+'/source.json')
 return trace('Object recheck',async root=>{
  const result={trace:root.spanContext().traceId,ledger:ledger.trace,records:[]}
  let retries=0
  for(const [i,record] of ledger.records.entries()){
   if(stop())throw Error('Stopped')
   const current=survey.shots[record.index]
   const first=matchContact(record,source)
   const entry={...record,attempts:[record.views],initialIssue:first.issue}
   progress('resolve',i,ledger.records.length)
   if(first.issue){
    retries++
    const pair=[]
    for(const role of ['review','primary']){
     if(stop())throw Error('Stopped')
     const frames=followFrames(record,current,survey.shots[record.index-1],role)
     const seen=Math.ceil(frames.at(-1)[0]*1000/24)/1000
     const images=frames.flatMap(([n,type],i)=>[
      {type:'text',text:n<current.start?'Prior context only. Identify related objects, not a new action.':'Current view '+(i+1)},
      ordered(dir,[n],type)[1]])
     const facts=await tool('inspect_dispute',async span=>{
      try{
       const parsed=parseContact(await ask(secondLook(record.kind,images),role))
       if(parsed&&!permitted(source,parsed.line,seen))delete parsed.line
       span.setAttributes({'story.valid_format':!!parsed,'story.contact':parsed?.state||'INVALID'})
       return parsed
      }catch{
       if(stop())throw Error('Stopped')
       span.setAttribute('story.error',true)
       return undefined
      }
     },{'story.shot':record.index,'story.dispute':first.issue,'story.role':role,'story.inspection':record.kind})
     pair.push({role,frames:frames.map(([n])=>n),seen,facts})
    }
    entry.views=pair
    entry.attempts.push(pair)
   }
   result.records.push(entry)
   onEvent(entry,result)
  }
  root.setAttribute('story.object_rechecks',retries)
  save(dir+'/disputes.json',result)
  return result
 })
}
