import {permitted} from './story-agent.mjs'
import {head} from './story-objects.mjs'

// Possession in the last frame cannot prove a transfer. Use number
// normalization only to decide whether a disputed object merits another view.
const singular=w=>w?.replace(/ies$/,'y').replace(/(?<!s)s$/,'')
const tokens=s=>s.toLowerCase().match(/[a-z]+/g)||[]
const doubt=/\b(?:no|not|neither|never|without|might|maybe|unknown|unclear|possibly|appears?|seems?|tries|almost|both|still|refuses?|keeps?|jointly|together)\b/i
const format=/^The ([a-z]+) holds (?:an?|the) ([a-z]+(?: [a-z]+)?)\.$/
const grammar=[
 'root ::= "HOLD" | "The " word " holds " ("a " | "an " | "the ") word (" " word)? "."',
 'word ::= [a-z]{2,18}'
].join('\n')

function candidate({event,record,shot}){
 if(event.decision!=='HOLD'||event.reason!=='no_movement'||event.line||event.approved!==undefined||
    record?.kind!=='exchange'||record.index!==event.index||shot.index!==event.index||
    record.views?.length!==2||record.attempts?.length!==2||!shot.observation)return
 const pair=record.views
 const {last,action}=shot.observation
 if(!last||!action||doubt.test(last+' '+action)||!/\b(?:holds|grips|grasps)\b/i.test(last)||
    !/\b(?:takes|accepts|receives|gives|passes|hands over)\b/i.test(action))return
 const frame=shot.frames[2],seen=Math.ceil(frame*1000/24)/1000
 if(!Number.isInteger(frame)||!Number.isInteger(shot.frames[1])||
    shot.frames[1]<shot.start||frame<=shot.frames[1]||frame>=shot.end||!Number.isFinite(event.seen)||
    seen>event.seen||event.seen>=event.end||event.seen>=shot.end/24||
    !['primary','review'].every(role=>pair.some(v=>v.role===role))||
    !['TRANSFER','NONE'].every(state=>pair.some(v=>v.facts?.state===state))||
    pair.some(v=>v.seen!==seen||v.frames?.at(-1)!==frame||v.frames.at(-2)!==shot.frames[1]||
     !v.facts.line||doubt.test(v.facts.line)))return
 const item=singular(head(pair[0].facts.item))
 if(!item||item!==singular(head(pair[1].facts.item))||
    ![last,action].every(s=>tokens(s).map(singular).includes(item)))return
 const match=/\b([a-z]+) (?:now )?(?:holds|grips|grasps) (?:an? |the )?([a-z]+(?: [a-z]+)?)(?=[,.;]|$)/i.exec(last)
 const actor=match?.[1].toLowerCase()
 if(!actor||!head(actor)||!tokens(action).includes(actor)||head(match[2])!==item||
    pair.some(v=>!tokens(v.facts.line).includes(actor)))return
 const colors=pair.map(v=>v.facts.item.split(' ')[0])
 const color=colors[0]===colors[1]&&/^(red|orange|yellow|green|blue|purple|pink|white|black|brown|gray|grey)$/.test(colors[0])?colors[0]:undefined
 return {frame,item,color,actor}
}

export async function inspectPossession({event,shot,record,source,ask,images,invoke,stop=()=>false}){
 const check=candidate({event,record,shot})
 if(!check)return event
 const {frame,item,color,actor}=check
 const stage='inspect_possession',steps=[...event.steps,stage]
 const hold={...event,steps}
 if(stop())throw Error('Stopped')
 return invoke(stage,async span=>{
  const reads=[]
  for(const role of ['primary','review']){
   try{
    // Two close views from the disputed prefix, without the earlier
    // answers or subject labels. A color can stand in for an uncertain object.
    const line=await ask({stage,images:images([shot.frames[1],frame],'detail'),
     prompt:'Give a short audio description for a blind viewer. Which foreground person or animal visibly grips one separate item against its body throughout these two close-ups? Identify the holder by a single common noun, using the species for an animal. Describe the item only by color. Omit surrounding objects. Use exactly this format: The [holder] holds a [color] object. Reply HOLD if uncertain.',
     responseGrammar:grammar},role)
    if(stop())throw Error('Stopped')
    const match=typeof line==='string'&&format.exec(line)
    if(!match||doubt.test(line)||!permitted(source,line,event.seen)||
       !(match[2]===item||color&&[color+' object',color+' '+item].includes(match[2]))||
       match[1]!==actor)break
    reads.push({line,actor:match[1],object:match[2]})
   }catch{if(stop())throw Error('Stopped');break}
  }
  const [a,b]=reads
  const agreed=!!b&&a.actor===b.actor&&a.object===b.object
  span?.setAttributes({'story.decision':agreed?'PROPOSE':'HOLD','story.reads':reads.length})
  if(!agreed)return hold
  // Keep the full observation clock. A later note helped select this
  // question, so even a correct answer cannot be moved back to the frame.
  return {...event,steps,decision:'PROPOSE',reason:'verified_possession',bounded:true,
   priority:'main',line:a.line,fact:{action:'HOLD',status:'observed',actor:a.actor,item:a.object,verified:true}}
 },{'story.shot':event.index,'story.evidence_frame':frame})
}
