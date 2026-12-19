// Only the new holder can use evidence from both shots. An earlier
// observation is immutable, even if the new angle resolves a disagreement.
import {head,supportedLine} from './story-objects.mjs'
const grammar=[
 'root ::= "EARLY: " noun "\\nTOOL: " noun "\\nLATE: " noun "\\nLINK: " link "\\nLINE: " line',
 'noun ::= [a-zA-Z] [a-zA-Z -]{0,30}',
 'link ::= "SAME" | "DIFFERENT" | "UNCLEAR"',
 'line ::= "HOLD" | [A-Z] [a-zA-Z ,\'-]{2,100} "."'
].join('\n')
export function linkRequest(before,after){
 return {stage:'follow_across_cut',responseGrammar:grammar,images:[
  {type:'text',text:'Before the cut'},...before,{type:'text',text:'After the cut'},...after],
  prompt:'Two consecutive shots. Track the shape of the supported item, separating it from any implement used with it. EARLY is the item supported by hand before the cut. TOOL is the separate implement. LATE is what the new holder receives, if anything. Give short common nouns or unknown. LINK is SAME only if the same item clearly passes between people, DIFFERENT if a different item passes, UNCLEAR otherwise. For SAME describe both the person giving and the person taking in one short present-tense sentence. At most twelve words. Avoid names, motives, locations and contents. LINE is HOLD if uncertain.'}
}
export function parseLink(value){
 const match=/^EARLY: ([a-zA-Z -]{1,31})\nTOOL: ([a-zA-Z -]{1,31})\nLATE: ([a-zA-Z -]{1,31})\nLINK: (SAME|DIFFERENT|UNCLEAR)\nLINE: (HOLD|[A-Z][a-zA-Z ,'-]{2,100}\.)$/.exec(value||'')
 if(!match)return
 const [,early,tool,late,link,line]=match
 return {early:head(early),tool:head(tool),late:head(late),link,line}
}
export function needsLink(previous,event,record){
 const a=previous?.contact,b=event?.contact
 return previous?.decision==='PROPOSE'&&event?.decision==='PROPOSE'&&event.begin>=previous.end&&event.begin-previous.end<.25&&
  record?.index===previous.index&&record.kind==='inventory'&&a?.state==='USE'&&a.other&&!a.item&&
  b?.state==='TRANSFER'&&!!b.item&&a.other!==b.item&&record.attempts?.flat().some(({facts})=>
   facts?.state==='USE'&&head(facts.item)===b.item&&head(facts.other)===a.other)
}
export function verifyLink(previous,event,views,source){
 const {item}=event.contact,{other}=previous.contact
 if(views.length!==2||!views.every(v=>v?.link==='SAME'&&v.early===item&&v.late===item&&v.tool===other))return event
 const steps=[...event.steps,'same_item_across_cut']
 const contact={...event.contact,previousIndex:previous.index,history:true}
 // Use a complete new sentence only when it actually describes the two
 // sides of the exchange. Naming the item twice is not enough.
 for(const {line} of views){
  const tokens=line?.toLowerCase().match(/[a-z]+/g)||[]
  if(tokens.includes(other)||tokens.filter(t=>t===item).length!==1||
     !/\b(hands|gives|passes|offers)\b/i.test(line)||!/\b(takes|receives|accepts)\b/i.test(line))continue
  if(!tokens.every(w=>w===item||/^(a|an|the|and|to|one|another|other|who|man|woman|person|figure|boy|girl|he|she|it|they|him|her|them|hands|gives|passes|offers|takes|receives|accepts)$/.test(w)))continue
  if(supportedLine(source,{seen:event.seen,facts:{line,state:'TRANSFER'}},contact)){
   return {...event,line,steps,contact:{...contact,origin:'linked_review'}}
  }
 }
 return {...event,steps,contact}
}
export async function linkTransfer({event,previous,record,shot,prior,ask,source,images,stop,invoke}){
 if(!needsLink(previous,event,record))return event
 const before=prior.frames.slice(0,3).filter(f=>f/24<=previous.seen)
 const after=shot.frames.filter(f=>f/24<=event.seen)
 if(before.length<2||after.length<2)return event
 const result={...event,steps:[...event.steps,'follow_across_cut']}
 return invoke('follow_across_cut',async span=>{
  const views=[]
  for(const role of ['primary','review']){
   if(stop())throw Error('Stopped')
   const request=linkRequest(
    images([before[0],before.at(-1)],role==='primary'?'detail':'frame'),
    images([after[0],after.at(-1)],role==='review'?'detail':'frame'))
   try{views.push(parseLink(await ask(request,role)))}
   catch{if(stop())throw Error('Stopped');views.push(null)}
  }
  const final=verifyLink(previous,result,views,source)
  span?.setAttributes({'story.previous_shot':previous.index,'story.linked':final.contact.previousIndex===previous.index,
   'story.line_changed':final.line!==event.line,'story.evidence_ms':Math.round(event.seen*1000)})
  return final
 },{'story.shot':event.index})
}
