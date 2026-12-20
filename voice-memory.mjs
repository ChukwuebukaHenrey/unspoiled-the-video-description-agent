import {randomUUID} from 'node:crypto'

// Only retain references into the trusted tracks, plus short bounded visual
// labels from the validated classifier. Never store a question, filename,
// JPEG, recording, caller-provided history, or an open-ended model reply.
export function makeMemory(now=Date.now,limit=256){
 const entries=new Map()
 function read(token,{item,time,permitFrame,permitCaptions,movie}){
  if(typeof token!=='string'||token.length!==36)return null
  const state=entries.get(token)
  if(!state||state.expires<=now()){entries.delete(token);return null}
  if(state.item!==item||state.movie!==movie||time<state.time||!Number.isFinite(time))return null
  if(state.source==='vision'&&item==='local'&&!permitFrame)return null
  if(state.source==='dialogue'&&item==='local'&&!permitCaptions)return null
  return state
 }
 function save({item,time,cues=[],dialogue=[],answer,movie}){
  if(!answer?.reply||answer.outcome!=='answered')return
  const {source,reply}=answer
  let value
  if(source==='vision'){
   if(!reply.startsWith('In the latest frame, ')||reply.length>240)return
   value={start:time,end:time,observation:reply}
  }else{
   const track=source==='dialogue'?dialogue:source==='narration'?cues:[]
   const hits=track.filter(line=>line.end<=time&&reply.includes(line.text))
   const last=hits.at(-1)
   if(!last)return
   const prior=hits.at(-2)
   const linked=prior&&/\boffers?\b/i.test(prior.text)&&/\b(?:takes?|accepts?|receives?)\b/i.test(last.text)
   value={start:linked?prior.start:last.start,end:last.end}
  }
  const token=randomUUID()
  const stamp=now()
  for(const [id,state] of entries)if(state.expires<=stamp)entries.delete(id)
  if(entries.size>=limit)entries.delete(entries.keys().next().value)
  entries.set(token,Object.freeze({item,time,source,...(movie?{movie}:{}),...value,expires:stamp+10*60*1000}))
  return token
 }
 return {read,save,forget:token=>entries.delete(token)}
}

const clarify=()=>({answer:{reply:'Which moment do you mean? Ask about a person, an object or the last line.',outcome:'clarify',source:'none'}})
const known=(reply,source)=>({answer:{reply,source,outcome:'answered'}})
const unsure=reply=>({answer:{reply,outcome:'unknown',source:'none'}})
const quote=line=>(line.speaker==='he'?'He said, ':line.speaker==='she'?'She said, ':'The line was ')+'“'+line.text+'”'
const references=/^(?:why(?: is that| (?:would|did) (?:he|she|they) (?:do|say) (?:that|it))?|how come|which one(?: was (?:that|it))?|which object|what (?:is|was) it|who (?:did|said) that|who was it|who (?:gave|received|took) it|what about (?:him|her|them)|(?:what happened |what did (?:he|she|they) (?:say|do) )?(?:before|after) (?:that|it)|earlier|before|say (?:it|that) again|repeat (?:it|that)|go on|tell me more|what else)$/

export function followUp(question,record,{cues=[],dialogue=[],time}){
 const q=question.toLowerCase().replace(/[^\p{L}\d ]/gu,' ').replace(/\s+/g,' ').trim()
  .replace(/^(?:(?:and|but|then|please|so|can you|could you) )+/,'')
 if(!references.test(q))return null
 if(!record||!Number.isFinite(time)||record.time>time)return clarify()
 const speech=record.source==='dialogue'
 const track=(speech?dialogue:cues).filter(line=>line.end<=time)
 const lines=track.filter(line=>line.start>=record.start&&line.end<=record.end)
 const line=lines.at(-1)
 const text=record.observation||(speech&&line?quote(line):lines.map(x=>x.text).join(' '))
 if(!text)return clarify()
 if(/^(?:repeat|say)/.test(q))return known(text,record.source)
 if(/^(?:why|how come)/.test(q)){
  if(speech&&/\bbecause\b/i.test(text))return known(text,'dialogue')
  return unsure(text+' I can’t tell why from what’s been shown so far.')
 }
 if(/^(?:which|what (?:was|is) it)/.test(q)){
  const object=text.match(/\b(?:takes?|accepts?|receives?|holding|picks up|lifts|holds out) (?:a |an |the )?([^.,!?]{1,45})[.!?]/i)
  return object?known('The '+object[1]+'.',record.source):clarify()
 }
 if(q==='go on'||q==='what else'||q==='tell me more')return unsure('Which part would you like to hear more about? I can describe what you’ve seen so far.')
 if(/\b(?:before|earlier|after)\b/.test(q)){
  const spoken=/\bsay\b/.test(q)||speech&&!/\bdo\b/.test(q)
  const subject=q.match(/\b(he|she|they)\b/)?.[1]
  const previous=!q.includes('after')
  const choices=(spoken?dialogue:cues).filter(x=>x.end<=time&&(previous?x.end<=record.start:x.start>=record.end))
   .filter(x=>!subject||subject==='they'||(spoken?x.speaker===subject:x.text.toLowerCase().startsWith(subject+' ')))
  const near=previous?choices.at(-1):choices[0]
  if(!near)return unsure('I don’t have another confirmed detail for that part yet.')
  return spoken?known(quote(near),'dialogue'):known(near.text,'narration')
 }
 if(q==='who said that'&&speech&&line.speaker!=='unknown')return known(text,'dialogue')
 if(q.startsWith('who ')&&!speech&&lines.length){
  if(q==='who gave it'&&!/\boffers?|gives?|handed\b/i.test(text))return clarify()
  if(/received|took/.test(q)&&!/\btakes?|receives?|accepts?\b/i.test(text))return clarify()
  if(q==='who did that'||q.includes('gave')||/received|took/.test(q))return known(text,record.source)
 }
 if(q.startsWith('what about ')){
  const other=q.endsWith('him')?'he':q.endsWith('her')?'she':'they'
  const observed=track.findLast(cue=>speech?cue.speaker===other:cue.text.toLowerCase().startsWith(other+' '))
  if(observed)return speech?known(quote(observed),'dialogue'):known(observed.text,'narration')
 }
 return clarify()
}
