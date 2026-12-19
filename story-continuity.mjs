import {permitted} from './story-agent.mjs'

const noun = /^(?:an? |the )?([a-z]+)(?:[.!?]| (?:to|from|with|towards?|into|at|for|on)\b)/i
const offered = /\b(?:offers|passes|hands|gives|holds out) (?:him |her |them )?(.+)$/i
const received = /\b(?:receives|accepts|takes) (.+)$/i
const tokens=s=>s.toLowerCase().match(/[a-z]+/g)??[]
const key=s=>tokens(s).filter(t=>!['a','an','the'].includes(t)).join(' ')
const item=(line,verb)=>line?.match(verb)?.[1]?.match(noun)?.[1]?.toLowerCase()
const held=/\b(?:grip on|grips|clutches|grasps) (.+?)(?:[,.!?]| (?:in|with|by|at|and)\b)/i
const released=/\b(?:releases|lets go of|drops|puts down) (.+?)(?:[,.!?]| (?:in|with|by|onto|on|and)\b)/i
const objectWords=(line,pattern)=>{
 const object=line?.match(pattern)?.[1]
 if(!object)return []
 return tokens(object).filter(w=>!['the','his','her','their','an','a','it','this','that','something','object'].includes(w))
}
const abandon=(entry,decision,reason)=>{
 delete entry.lead
 delete entry.line
 delete entry.priority
 Object.assign(entry,{decision,reason})
}
const posture=/^([a-z][a-z' -]{0,42}?)\s+(crouches|kneels|sits down|stands up|rises|squats|bends down)(?:,\s+\w+ing\b| and \w+\b)/i
const tentative=/\b(tries|attempts|starts|begins|almost|about to|halfway|begins to)\b/i
const incidental=/\b(?:turns?|tilts?|lifts?|moves?) (?:his |her |their |the )?head slightly\b|\bslight(?:ly)? (?:head movement|head tilt)\b/i
// Describe a second action during speech, never just the act of talking.
// Silent mouthing, reactions and gestures still need review in context.
const talkingOnly=/^(?:(?:a|an|the) )?(?:[\w-]+ ){0,2}(?:man|woman|person|child|boy|girl|figure|he|she|they)(?:['’]s)? (?:(?:mouth|lips?) (?:moves?|open(?:s)? and close(?:s)?) (?:as|while) (?:he|she|they) )?(?:speaks?|talks?|(?:is|are) (?:speaking|talking))[.!]$/i

// Only link adjacent, independently identified items. An implement used
// with an item is a separate object. No earlier cue inherits a later noun.
function connectContact(previous,current,record){
 const a=previous?.contact,b=current.contact
 if(!b)return
 b.holder=b.state==='TRANSFER'?'recipient':b.state==='SHARE'?'both':'original'
 if(!a||!previous.line||previous.decision!=='PROPOSE'||current.begin-previous.end>=.25)return
 if(!b.item||!a.item)return
 if(a.item!==b.item){
  if(a.state==='EXTEND'&&b.state==='TRANSFER'){
   abandon(previous,'HOLD','different_object')
   record(previous,previous.reason)
  }
  return
 }
 // The same type of item can appear twice. When two different holders
 // were positively identified, do not link them from a noun alone.
 if(a.state==='USE'&&b.state==='TRANSFER'&&a.action&&!b.history)return
 if(a.state==='USE'&&b.state==='TRANSFER'&&a.actor&&b.actor&&
    ![a.actor,b.actor].includes('person')&&a.actor!==b.actor)return
 b.previousIndex=previous.index
 if(b.state==='TRANSFER'&&a.state==='TRANSFER'){
  // A second cut on the same exchange is not evidence of a return pass.
  abandon(current,'HOLD','repeated_transfer')
  record(current,current.reason)
  return
 }
 record(current,'same_object')
}

// Only remove unsupported words from a proposed line. Never move information
// from a later shot into an earlier description, even if it resolves a prop.
export function reconcileScene({shots},drafts,review,source){
 const events=structuredClone(review.events)
 const changes=[]
 function record(e,rule){
  e.steps.push('check_continuity_rules')
  changes.push({index:e.index,rule})
 }
 for(const [i,e] of events.entries()){
  if(!e.line||e.decision!=='PROPOSE')continue
  const initial=drafts.events[i]?.line
  if(/^the camera (?:zooms|pans|moves|cuts|focuses)\b/i.test(e.line)){
   abandon(e,'QUIET','camera_only')
   record(e,e.reason)
   continue
  }
  if(!shots[i].observation&&e.reason==='recovered'){
   abandon(e,'HOLD','single_view')
   record(e,e.reason)
   continue
  }
  if(e.dialogue&&talkingOnly.test(e.line)){
   abandon(e,'QUIET','speech_only')
   record(e,e.reason)
   continue
  }
  if(e.dialogue&&incidental.test(e.line)&&!/\b(?:and|but|then)\b|,/.test(e.line)){
   abandon(e,'QUIET','incidental_motion')
   record(e,e.reason)
   continue
  }
  const notes=shots[i].observation
  const text=notes?[notes.first,notes.last,notes.action].join(' '):''
  // A close-up with a slight facial movement is a detail. It should
  // never force the film to stop in Adaptive.
  if(e.dialogue&&/\bslight(?:ly)?\b/i.test(notes?.action||'')&&/\b(?:eyes?|head)\b/i.test(e.line)&&
    !/\b(?:reaches|grabs|falls|turns away|points|runs|stands|sits|raises .*hand)\b/i.test(e.line)){
   e.priority='detail'
   record(e,'minor_movement')
  }
  const pose=posture.exec(e.line)
  if(pose&&text){
   const stem=pose[2].split(' ')[0].replace(/(?:es|s)$/i,'').toLowerCase()
   const clear=tokens(text).some(w=>w.startsWith(stem)&&w.length>=3)
   if(!clear||tentative.test(text+' '+pose[1])){
    abandon(e,'HOLD','posture_unconfirmed')
    record(e,e.reason)
    continue
   }
   const core=pose[1]+' '+pose[2]
   // Only an already visible pose can be timed from the opening frame.
   // Require the whole subject and predicate verbatim, with no negation,
   // transition, uncertainty, or attempt. Never backdate a transfer.
   const first=tokens(notes.first||'').join(' ')
   const opening=/^(crouches|kneels|squats)$/i.test(pose[2])&&
    !/\b(not|never|before|after|may|might|appears|seems|then|until|perhaps)\b/.test(first)&&
    (' '+first+' ').includes(' '+tokens(core).join(' ')+' ')&&shots[i].frames?.length
   const label=/\b(figure|person|woman|man|child)$/i.test(pose[1])&&!/^(an?|the|this|that|one|another|each|some)\b/i.test(core)
    ?(/^[aeiou]/i.test(core)?'An ':'A ')+core[0].toLowerCase()+core.slice(1):core
   const short=label+'.'
   const at=opening?Math.max(e.begin,Math.ceil(shots[i].frames[0]*1000/24)/1000):e.seen
   if(permitted(source,short,at)){
    e.line=short
    e.seen=at
    e.reason=opening?'opening_posture':'posture_only'
    record(e,e.reason)
   }
  }
  if(e.reason==='reviewer_edit'&&initial&&key(e.line)===key(initial)){
   abandon(e,'HOLD','cosmetic_revision')
   record(e,e.reason)
   continue
  }
  const prior=events[i-1]
  connectContact(prior,e,record)
  if(e.lead&&(e.contact?.previousIndex!==prior?.index||prior?.decision!=='PROPOSE'||
   prior?.contact?.state!=='USE'||e.contact?.state!=='TRANSFER'||!e.contact?.history||
   prior.contact.item!==e.contact.item||prior.contact.actor!==e.contact.actor)){
   delete e.lead
   record(e,'unlinked_approach')
  }
  // Typed exchanges already have two witnesses and a release check.
  // A text regex can confuse a determiner or an adjective with an item.
  if(prior?.contact&&e.contact)continue
  const grip=objectWords(prior?.line,held),release=objectWords(e.line,released)
  if(grip.length&&release.length&&e.begin-prior.end<.25&&!grip.some(w=>release.includes(w))){
   abandon(prior,'HOLD','unconfirmed_prop')
   record(prior,prior.reason)
  }
  const a=item(prior?.line,offered),b=item(e.line,received)
  if(a&&b&&e.begin-prior.end<.25){
   // A different received object might also indicate a cut or another
   // exchange. Abstain on the earlier claim. Never guess a replacement.
   if(a!==b){
    abandon(prior,'HOLD','different_object')
    record(prior,prior.reason)
   }
   const transfer=notes?.last&&notes?.action&&
    tokens(notes.last).includes(b)&&tokens(notes.action).includes(b)
   if(!transfer){
    abandon(e,'HOLD','transfer_unconfirmed')
    record(e,e.reason)
   }
  }
 }
 return {events,changes}
}
