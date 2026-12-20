// Source positions (including disclosure times) never move. Only the listening
// clock grows. Use whole 24 fps frames, exactly 2,000 samples of 48 kHz audio.
export const modes=['adaptive','standard','extended']
const fps=24
const ticks=t=>Math.ceil(t*fps-1e-8)
export function schedule(source,events,mode='adaptive'){
 return place(source,events.filter(e=>e.approved===true),mode)
}
// Evaluation only. Do not turn a machine decision into a user approval.
export function scheduleProposals(source,events,mode='adaptive'){
 return place(source,events.filter(e=>e.decision==='PROPOSE'&&e.approved===undefined),mode)
}
function place({frames,speech,shots=[]},list,mode){
 if(!modes.includes(mode)||!Number.isInteger(frames)||frames<1||!Array.isArray(speech)||
  speech.some(([a,b])=>!Number.isFinite(a)||!Number.isFinite(b)||a<0||b<a))throw Error('Invalid timeline')
 const cues=[],skipped=[]
 let cursor=0,extra=0
 list.sort((a,b)=>a.seen-b.seen)
 for(const [i,e] of list.entries()){
  const {index,seen,seconds,priority,line}=e
  if(!Number.isFinite(seen)||seen<0||seen>=frames/fps||!Number.isFinite(seconds)||seconds<=0||
   !['main','detail'].includes(priority)||!line)throw Error('Invalid event')
  const length=ticks(seconds),first=Math.max(cursor,ticks(seen))
  const next=list.slice(i+1).find(c=>c.priority==='main'||priority==='detail')
  // End a lead-in before the outcome. Never start a timed body or tool
  // action after the cut just because the next scene has a break.
  const key=e.phase==='lead'?{index,phase:e.phase}:{index}
  const bounded=e.bounded||e.contact?.state==='USE'||e.reason==='posture_only'
  const lastFrame=bounded&&Number.isFinite(e.end)?Math.round(e.end*fps)-1:frames-1
  // A short, verified movement sentence can finish across a cut when
  // there is no competing line or dialogue. Start it on the visible
  // action. Never carry a lead-in over the outcome or delay disclosure.
  const clear=(a,b,pad)=>!speech.some(([s,t])=>s-pad<b/fps&&t+pad>a/fps)
  const nextLimit=Math.min(frames,next?ticks(next.seen):frames)
  const atCut=lastFrame+1
  const shot=shots[index],following=shots[index+1]
  // Give a short verified sentence up to another quarter-second to
  // finish when it starts visibly in shot and the following shot has
  // room. Leave the next line (including details) its full turn.
  const adjacent=shot?.end===atCut&&shot.start<=first&&following?.start===atCut&&following.end<=frames
  const grace=priority==='main'&&length<=2*fps&&first+4<=atCut&&adjacent&&
   first+length<=following.end&&(!list[i+1]||first+length+2<=ticks(list[i+1].seen))
  const across=atCut+(grace?42:36)
  const natural=bounded&&e.phase!=='lead'&&e.fact?.verified&&first<=lastFrame&&
   first+length<=Math.min(nextLimit,across)&&clear(first,first+length,.2)
  const deadline=Math.min(nextLimit,natural?across:atCut)
  const latest=Math.min(frames-1,lastFrame,ticks(seen)+2*fps)
  let at=first,pause=0,holdAt
  while(at<=latest&&at+length<=deadline&&!clear(at,at+length,.2))at++
  const needsTime=at>latest||at+length>deadline
  if(needsTime&&(mode==='standard'||(mode==='adaptive'&&priority!=='main'))){
   skipped.push({...key,reason:'no_gap'})
   continue
  }
  // A few remaining frames after a pause sound like the soundtrack
  // restarting and immediately cutting off. Let the film play through
  // under the final line, then clone only the very last frame.
  if(needsTime&&i===list.length-1&&e.phase!=='lead'&&shot?.end===frames&&shot.start<=first&&
     atCut===frames&&first>=frames-fps&&first<=latest&&first+length>frames&&clear(first,frames,.2)){
   at=first
   holdAt=frames
   pause=first+length+3-frames
  }else if(needsTime){
   // Hold only long enough to make up the shortfall. The last part of a
   // sentence can run over the remaining natural gap. Avoid tiny stutters.
   at=Math.max(first,Math.floor(seen*fps)+1)
   while(at<=latest&&!clear(at,at,.2))at++
   if(at>latest){
    at=Math.max(first,Math.floor(seen*fps)+1)
    while(at<=latest&&!clear(at,at,.12))at++
   }
   if(at>latest||priority==='detail'&&at>deadline){
    skipped.push({...key,reason:'no_safe_break'})
    continue
   }
   let available=0
   while(available<length&&at+available<deadline&&clear(at,at+available+1,.2))available++
   pause=Math.max(8,length+6-available)
  }
  const start=(at+extra+(pause&&!holdAt?3:0))/fps
  cues.push({...key,priority,line,seconds,seen,at,pause,...(holdAt?{holdAt}:{}),start,end:start+seconds})
  cursor=at+(pause?Math.max(0,length+5-pause):length+2)
  extra+=pause
 }
 return {mode,frames,extra,duration:(frames+extra)/fps,cues,skipped}
}
