import test from 'node:test'
import assert from 'node:assert/strict'
import {parseScene} from './story-tools.mjs'
import {directScene,parseDraft,permitted} from './story-agent.mjs'
import {inspectDraft} from './story-review.mjs'
import {reviewed} from './story-http.mjs'
import {modes,schedule} from './story-timing.mjs'

const media={frames:240,speech:[[0,1],[2,4],[5,7],[7.9,9]]}
const sample=(index,seen,priority='main',seconds=1.3)=>({index,seen,priority,seconds,approved:true,line:'He crouches.'})
const input=[sample(0,1.1),sample(1,4.3,'detail'),sample(2,7.3)]
const invoke=(_name,fn)=>fn()
const shot={index:0,start:0,end:48,frames:[1,12,24,36,46],dialogue:true,
 observation:{first:'A person stands.',last:'The man leans forward.',action:'He bends his knees.'}}
const project={duration:2,name:'Elise',reveal:1.6}
const draft={index:0,decision:'PROPOSE',steps:[],line:'He sits.',priority:'main',seen:1.92}
const run=(answers,shots=[shot],handler=()=>{})=>directScene({survey:{shots},source:project,images:f=>f,invoke,
 ask:async(request,role)=>{handler(request,role);return answers.shift()}})
test('Adaptive interrupts only for key actions. Standard never stops. Extended includes the detail.',()=>{
 const [adaptive,standard,extended]=modes.map(mode=>schedule(media,input,mode))
 assert.deepEqual(adaptive.cues.map(c=>c.index),[0,2])
 assert.equal(standard.cues.length,0)
 assert.equal(extended.cues.length,3)
 assert(0<adaptive.extra&&adaptive.extra<76)
 assert.equal(standard.extra,0)
 assert(extended.extra>adaptive.extra)
 assert.deepEqual(adaptive.skipped,[{index:1,reason:'no_gap'}])
})
test('A long silence uses no holds. A word that never ends leaves a line unscheduled.',()=>{
 for(const mode of modes){
  const natural=schedule({frames:240,speech:[]},input,mode)
  assert.equal(natural.extra,0)
  assert.equal(natural.cues.length,3)
  assert.equal(schedule({frames:240,speech:[[0,10]]},input,mode).cues.length,0)
 }
})
test('Unapproved lines cannot occupy time, shift the movie or crowd out a key action',()=>{
 const plan=schedule(media,[{...input[0],approved:false},input[2]])
 assert.deepEqual(plan,schedule(media,[input[2]]))
 assert.throws(()=>schedule(media,input,'always'))
 assert.throws(()=>schedule(media,[sample(1,NaN)]))
 assert.throws(()=>schedule(media,[sample(1,2,'main',Infinity)]))
})
test('Guards, real voice lengths and chronological disclosure hold across dense speech',()=>{
 for(const mode of modes)for(let j=1;j<20;j++){
  const actions=Array.from({length:9},(_,i)=>sample(i,i+j/20,i%3?'main':'detail',.11+(i*j%31)/15))
  const plan=schedule(media,actions,mode)
  let cursor=0,extra=0
  for(const c of plan.cues){
   const t=c.at/24
   assert(t>=c.seen&&t<=c.seen+2.05)
   assert(c.start>=cursor)
   assert(c.start>=(c.at+extra)/24)
   if(c.pause){
    assert(media.speech.every(([s,e])=>s-.12>=t||e+.12<=t))
    const resume=(c.at+extra+c.pause)/24
    if(c.end>resume)assert(media.speech.every(([s,e])=>s-.2>=c.end-(extra+c.pause)/24||e+.2<=t))
   }else assert(media.speech.every(([s,e])=>s-.2>=t+c.seconds||e+.2<=t))
   cursor=c.end
   extra+=c.pause
  }
  assert.equal(extra,plan.extra)
  assert(cursor<=plan.duration)
  assert.equal(plan.cues.length+plan.skipped.length,actions.length)
 }
})
test('An image observation must have all three unique fields in any order',()=>{
 const ok='**FIRST:** Hands open.\nACTION: He reaches.\nLAST: Hands raised.'
 assert.equal(parseScene(ok).action,'He reaches.')
 for(const bad of [ok.replace('LAST','FIRST'),ok+'\nAnother claim',ok.replace('He reaches.',''),null])assert.equal(parseScene(bad),null)
})
test('The agent may request another view, describe an attempt, and use feedback for a rewrite',async()=>{
 const requests=[]
 const [out]=await run(['POSTURE','FIRST: Standing.\nLAST: Knees bent.\nACTION: He starts to sit.',
  'MAIN: He sits down.','NO','MAIN: He starts to sit.','YES'],[shot],(r,role)=>requests.push({r,role}))
 assert.deepEqual(out.steps,['compare_postures','verify_action','verify_revision'])
 assert.equal(requests[1].role,'review')
 assert.deepEqual(requests[1].r.images,[1,12,36,46])
 assert.equal(out.line,'He starts to sit.')
 assert.equal(out.approved,undefined)
 assert(out.seen>=46/24)
})
test('No future shots enter continuity, incomplete requests stop, ordinary conversations stay silent',async()=>{
 const second={...shot,index:1,start:48,end:96,frames:[49,60,72,84,94]}
 const hidden={...shot,index:2,start:96,end:144,observation:{action:'UNSEEN'}}
 const calls=[]
 const events=await run(['QUIET','CONTEXT','FIRST: One hand.\nLAST: Two hands.\nACTION: He reaches.','HANDS','QUIET'],
  [shot,second,hidden],r=>calls.push(r))
 assert.deepEqual(events.map(e=>e.decision),['QUIET','HOLD','QUIET'])
 assert.deepEqual(calls[2].images,[46,49,72,94])
 assert(!JSON.stringify(calls.slice(0,-1)).includes('UNSEEN'))
 assert.equal((await run(['CONTEXT']))[0].decision,'HOLD')
 assert.equal((await run(['HANDS',null]))[0].reason,'incomplete_review')
})
test('A line confirmed by the text model can still be rejected, revised or silenced by the image reviewer',async()=>{
 const inspect=async value=>inspectDraft({event:draft,source:project,shot,images:f=>f,invoke,ask:(request,role)=>{
  assert.equal(role,'review')
  assert.deepEqual(request.images,[1,36,46])
  assert(!request.prompt.includes(shot.observation.last))
  return value
 }})
 assert.equal((await inspect('KEEP')).line,draft.line)
 assert.equal((await inspect('MAIN: He bends his knees.')).line,'He bends his knees.')
 assert.equal((await inspect('QUIET')).decision,'QUIET')
 for(const value of [null,'Unsure','HOLD','KEEP\nMAIN: Other.']){
  const out=await inspect(value)
  assert.equal(out.decision,'HOLD')
  assert.equal(out.line,undefined)
 }
})
test('When the first observation is malformed the review has to supply its own visible evidence',async()=>{
 const event={index:0,decision:'HOLD',steps:[],seen:1.92,reason:'incomplete'}
 const compare=value=>inspectDraft({shot,event,source:project,invoke,images:f=>f,ask:()=>value})
 assert.equal((await compare('KEEP')).decision,'HOLD')
 assert.equal((await compare('MAIN: He bends down.')).reason,'recovered')
})
test('Editors can recover two actions from a single shot. Checked text and safe onsets are required.',()=>{
 const events=[{index:0,begin:0,end:2,decision:'HOLD'}]
 const rows=[{...sample(0,.45),line:'He reaches.'},{...sample(0,1.65),line:'Elise takes it.'}]
 assert.equal(reviewed(project,events,rows).length,2)
 for(const m of [{approved:false},{seen:2.1},{seen:-1},{seen:.1},{line:' '},{line:'<b>name</b>.'},{index:2},{priority:'rare'}]){
  assert.throws(()=>reviewed(project,events,[{...rows[1],...m}]))
 }
 assert.throws(()=>reviewed(project,events,[rows[1],rows[1]]))
 assert(!permitted(project,'Elise reaches.',1))
 assert(!parseDraft('MAIN: One.\nMAIN: Two.'))
})

import {reconcileScene} from './story-continuity.mjs'
test('An offer followed by receipt of a different object holds the offer without rewriting history',()=>{
 const first={...draft,index:0,begin:0,end:2,line:'He offers a key to her.',reason:'recovered'}
 const second={...draft,index:1,begin:2,end:4,seen:3.7,line:'She receives a letter from him.',reason:'second_view'}
 const original={events:[first,second]}
 const observation={last:'She is holding a letter.',action:'She takes a letter.'}
 const {events}=reconcileScene({shots:[shot,{observation}]},original,original,project)
 assert.equal(events[0].reason,'different_object')
 assert.equal(events[0].line,undefined)
 assert.equal(events[1].line,second.line)
 assert.equal(events[1].seen,3.7)
 assert.equal(original.events[0].decision,'PROPOSE')
 const same={events:[{...first,line:'He offers her a letter.'},second]}
 assert.equal(reconcileScene({shots:[shot,{observation}]},same,same,project).events[0].decision,'PROPOSE')
})
test('Anchored article changes do not establish visual facts. A small head tilt stays out of dialogue.',()=>{
 const checked={events:[{...draft,line:'The door opens.',reason:'reviewer_edit'},
  {...draft,line:'He turns his head slightly.',dialogue:true}]}
 const {events}=reconcileScene({shots:[shot,shot]},{events:[{line:'A door opens.'},{}]},checked,project)
 assert.equal(events[0].decision,'HOLD')
 assert.equal(events[1].decision,'QUIET')
})
test('A simple supported posture survives removal of a secondary claim. An attempted action is not completed.',()=>{
 const value={...draft,line:'A woman kneels, opening a bag.'}
 const poses=action=>reconcileScene({shots:[{observation:{action}}]},{events:[draft]},{events:[value]},project).events[0]
 assert.equal(poses('A woman kneels down.').line,'A woman kneels.')
 assert.equal(poses('She starts to kneel.').decision,'HOLD')
})
test('Only literal, unambiguous initial postures can use the first frame',()=>{
 const reading=first=>reconcileScene({shots:[{...shot,observation:{first,action:'A dancer kneels.'}}]},
  {events:[draft]},{events:[{...draft,line:'A dancer kneels, holding a case.',begin:0}]},project).events[0]
 assert.equal(reading('A dancer kneels in the aisle.').seen,.042)
 for(const initial of ['A dancer stands.','A dancer kneels after a bow.','A dancer may kneel.','No one is visible.']){
  assert.equal(reading(initial).seen,draft.seen)
 }
})
test('A disputed prop is held and a clear posture can be retained without an unverified object',()=>{
 const shots=[shot,shot,{...shot,observation:{first:'The child stands.',last:'The child sits.',action:'The child sits down.'}}]
 const value={events:['She grips a bat with two hands.','She drops a pole onto the floor.','The child sits down and reads a letter.']
  .map((line,i)=>({...draft,line,index:i,begin:i*2,end:i*2+2,seen:i*2+1.92,reason:'reviewer_edit'}))}
 const originals={events:value.events.map(e=>({...e,line:e.index===2?e.line:'Different.'}))}
 const {events}=reconcileScene({shots},originals,value,project)
 assert.equal(events[0].reason,'unconfirmed_prop')
 assert.equal(events[2].line,'The child sits down.')
})
test('Camera directions stay silent. Single-view recoveries and slight facial motions cannot force a hold in playback.',()=>{
 const action={...draft,line:'The camera zooms in on a face.'}
 const check=(shot,event)=>reconcileScene({shots:[shot]},{events:[draft]},{events:[event]},project).events[0]
 assert.equal(check(shot,action).decision,'QUIET')
 assert.equal(check({}, {...draft,reason:'recovered'}).decision,'HOLD')
 assert.equal(check({observation:{action:'Slight movement of the head.'}},
  {...draft,dialogue:true,line:'Her head moves.'}).priority,'detail')
})
