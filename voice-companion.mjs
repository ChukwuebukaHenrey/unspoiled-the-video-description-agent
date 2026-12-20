import {interpret} from './public/voice-intent.js'
import {classifyScope} from './voice-scope.mjs'
import {answerApp} from './voice-app.mjs'
import {answerHistory} from './voice-history.mjs'
import {answerDialogue} from './voice-dialogue.mjs'
import {answerScene} from './voice-scene.mjs'
import {followUp,makeMemory} from './voice-memory.mjs'
import {selectEvidence} from './voice-choice.mjs'

const memory=makeMemory()
export const forgetContext=memory.forget
const boundary={
 future:['spoiler','I can answer about what’s happened up to this point. I won’t reveal what comes later.'],
 outside:['outside','I can help with the movie and the player. Try asking about the scene, the dialogue, or the controls.'],
 unsafe:['outside','I can only help with this movie and the player. Ask what’s happened so far.'],
 ambiguous:['clarify','Please ask for one thing at a time. You can also say “Pause and tell me what just happened.”']
}
// A new instruction may narrow existing consent for either disclosure.
const withhold=/\b(?:without|don['’ ]?t|never|no|not|stop|avoid|can['’]?t|disable|refuse|privately|private|offline|locally|local only|audio only|only (?:the )?(?:sound|audio|narration)|narration only|off|keep .{0,40}(?:here|device|phone|computer|local))\b/i
const combined=/^(?:(?:hey )?unspoiled[ ,]+)?(?:(?:please|can you|could you|would you|will you) )*pause(?: it| playback| the (?:film|movie|video))?[, ]+(?:and|then) (?:please )?(?:(?:tell|show) me |explain )?((?:what|who|where|why|how|which|describe|recap|summari[sz]e|repeat|catch me up)\b.+)$/i
const clarification=()=>({outcome:'clarify',source:'none',reply:'I’m not sure which part you mean. Ask about the film, or say “What can I ask?”'})
const isQuestion=q=>/^(?:can|could|do|does|did|what|who|when|where|why|how|which|was|are|would|is|has|have|tell|remind|describe|explain|please|give|fill|bring|catch|sum|walk|help|i |i['’])/i.test(q)
const protectedRequest=/\b(?:who (?:is|was|are|were)|names?|identity|why|related|relationship|met|friends|family|happen(?:s)? next|future|spoilers?|after this|end(?:ing)?|left hand|right hand|give|gave|handed|pass(?:ed)?|offered|pick up|what happened to)\b/i

// Only the exact command interpreter can change playback. Neither a model
// response nor a subtitle is ever passed to it.
export function planTurn(text,items,item,scope){
 if(boundary[scope])return {action:'question',text}
 const normalized=text.trim().replace(/\s+/g,' ').replace(/^(?:hey |ok(?:ay)? )?unspoiled[, ]+/i,'')
 const pair=normalized.match(combined)
 const question=pair?.[1]||normalized
 const intent=interpret(question,{items,selected:item})
 if(!pair&&!['question','unknown'].includes(intent.action))return intent
 return {action:'question',text:intent.text||question,combined:!!pair}
}

export async function consult({question,scope,item,time,cues,dialogue,player,frames=[],permitFrame,permitCaptions,checkedCaptions,context,movie,infer,inspect,signal,tool,combined:pause}){
 const allowed=scope==='in'
 const local=item==='local'
 const input={item,time,cues,dialogue,permitFrame,permitCaptions:permitCaptions||dialogue.length>0,movie}
 const blocked=boundary[scope]
 if(blocked)return {outcome:blocked[0],source:'none',reply:blocked[1]}
 const record=memory.read(context,input)
 const explicit=await tool('resolve_follow_up',()=>followUp(question,record,input))
 const text=question.toLowerCase().replace(/[’]/g,"'").replace(/\s+/g,' ').trim()
 const privateImage=withhold.test(text)
 const wantsSubtitles=local&&!dialogue.length&&permitCaptions&&!privateImage
 const finish=(answer,follow=false)=>{
  const token=memory.save({...input,answer})||(record?context:null)
  return {...answer,...(token?{context:token}:{}),...(follow&&record?{followUp:true}:{}),
   ...(pause&&allowed&&['answered','unknown'].includes(answer.outcome)?{stayPaused:true}:{})}
 }
 if(explicit){
  if(wantsSubtitles&&record?.source==='dialogue')return {request:'captions'}
  return finish(explicit.answer,true)
 }
 if(!allowed)return clarification()
 const app=await tool('read_player',()=>answerApp({question,item,time,player}))
 if(app)return finish({...app,source:'app',outcome:'answered'})
 const line=await tool('search_dialogue',()=>answerDialogue({question,dialogue,time}))
 if(line){
  if(wantsSubtitles)return {request:'captions'}
  const found=dialogue.some(d=>line.includes('“'+d.text+'”'))
  if(local&&privateImage&&!found)return finish({reply:'I won’t send subtitles. I can’t verify that dialogue from the player alone.',source:'none',outcome:'unknown'})
  if(local&&!found&&dialogue.length)return finish({reply:'I can’t identify the speaker. The last subtitle reads “'+dialogue.at(-1).text+'”',source:'dialogue',outcome:'answered'})
  if(local&&checkedCaptions&&!dialogue.length)return finish({reply:'There’s no completed subtitle in the last minute at this point.',source:'none',outcome:'unknown'})
  if(local&&!found&&!dialogue.length)return finish({reply:'To ask about dialogue on this device, add a subtitle file and allow recent lines for questions.',source:'none',outcome:'unknown'})
  return finish({reply:line,source:found?'dialogue':'none',outcome:found?'answered':'unknown'})
 }
 const history=await tool('search_movie_history',()=>answerHistory({question,time,cues,dialogue}))
 if(history)return finish(history)
 if(/\b(?:(?:on|in) (?:his|her|their) (?:mind|head)|(?:is|was|are|were) (?:he|she|they) thinking)\b/i.test(text)){
  return finish({reply:'I can’t tell what someone is thinking from the scene alone.',source:'none',outcome:'unknown'})
 }
 let needsImage=false
 const answer=await answerScene({question,time,cues,frames,infer,signal,inspect:()=>{
  if(local||privateImage){needsImage=true;return null}
  return inspect()
 }})
 if(needsImage){
  if(privateImage)return finish({reply:'I won’t use a frame. The available descriptions don’t confirm that detail.',source:'none',outcome:'unknown'})
  if(permitFrame)return {request:'frame'}
  return finish({...answer,reply:'For a movie on this device, turn on “Share current frame” to ask about what’s visible.'})
 }
 if(answer.outcome!=='unknown'||frames.length||privateImage||answer.reply.includes('identify')||protectedRequest.test(text))return finish(answer)
 if(!isQuestion(text)||/\b(?:pause|play|skip|stop|seek|mute|rewind|resume|select|open|start|switch|choose)\b/.test(text))return clarification()
 // Ask for an evidence index for novel phrasing. A model cannot add new
 // facts, request a private frame, select a movie or control playback.
 const choice=await tool('select_evidence',()=>selectEvidence({question,item,time,player,cues,dialogue,infer,signal}))
 return finish(choice??answer)
}
