import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewed} from './story-http.mjs'
import {modes,schedule} from './story-timing.mjs'
import {ingest,Invalid} from './uploads.mjs'

const source={frames:120,duration:5,name:'Elise',reveal:4,speech:[[.3,2.1]]}
const shot={index:0,begin:0,end:2,seen:1.4,line:'She stands up.',priority:'main',bounded:true}
const row={index:0,seen:1.3,line:'She rises.',priority:'main',approved:true}

test('a short trajectory line may finish in a free gap beyond a cut without breaking music',()=>{
 const confirmed={...shot,fact:{action:'FALL',verified:true},line:'A stone falls.'}
 const clip={...source,speech:[]}
 const [entry]=reviewed(clip,[confirmed],[{...row,seen:shot.seen,line:confirmed.line}])
 const play=(items,overrides={})=>schedule({...clip,...overrides},items.map(e=>({...e,seconds:1.8})))
 const [cue]=play([entry]).cues
 assert.equal(cue.pause,0)
 assert(cue.at/24<shot.end&&cue.end>shot.end)
 assert(play([entry],{speech:[[2.2,3.5]]}).cues[0].pause>0)
 assert(play([entry,{...row,index:1,seen:2.1}]).cues[0].pause>0)
 assert(play([{...entry,phase:'lead'}]).cues[0].pause>0)
 assert(!play([entry],{speech:[[1,2.12]]}).cues.length)
 const [edited]=reviewed(clip,[confirmed],[{...row,fact:confirmed.fact}])
 assert(!edited.fact)
 assert(play([edited]).cues[0].pause>0)
})

test('Editing the words or time of a verified movement cannot move it into the next shot',()=>{
 for(const kind of [{bounded:true},{contact:{state:'USE'}},{reason:'posture_only'}]){
  const event={...shot,bounded:false,...kind}
  const [edit]=reviewed(source,[event],[{...row,end:99,bounded:false}])
  assert.equal(edit.end,shot.end)
  for(const mode of modes)assert.equal(schedule(source,[{...edit,seconds:.4}],mode).cues.length,0)
 }
})

test('An edited lead-in retains the earlier deadline and its own approval',()=>{
 const event={...shot,bounded:false,lead:{...shot,seen:.6,end:1.4,line:'She leans.',phase:'lead'}}
 const early={...row,seen:.7,line:'She bends forward.',phase:'lead'}
 const [lead]=reviewed(source,[event],[early])
 assert.equal(lead.end,event.lead.end)
 assert.equal(lead.phase,'lead')
 assert.equal(schedule({...source,speech:[[.35,1.42]]},[{...lead,seconds:.25}]).cues.length,0)
 assert.throws(()=>reviewed(source,[event],[{...early,seen:1.4}]))
 assert.throws(()=>reviewed(source,[shot],[early]))
 assert.throws(()=>reviewed(source,[event],[{...early,phase:'approval'}]))
})

test('Editing both actions cannot reverse an approach and handoff or let a pause move past the handoff',()=>{
 const event={...shot,bounded:false,line:'She hands him the key.',
  lead:{...shot,seen:.6,end:1.4,line:'She brings the key closer.',phase:'lead'}}
 const approach={...row,seen:1.05,line:'She moves the key closer.',phase:'lead'}
 const handoff={...row,seen:.9,line:'He takes it.',phase:'handoff'}
 assert.throws(()=>reviewed(source,[event],[handoff,approach]))
 assert.throws(()=>reviewed(source,[event],[approach,handoff]))
 assert.throws(()=>reviewed(source,[event],[{...handoff,phase:undefined,line:event.line},approach]))
 assert.throws(()=>reviewed(source,[event],[approach,{...approach,seen:.55,line:'Another approach.'}]))
 const earlier={...approach,seen:.48}
 const [last,first]=reviewed(source,[event],[handoff,earlier])
 assert.equal(first.end,handoff.seen)
 assert.equal(last.line,handoff.line)
 const plan=schedule({...source,speech:[[.15,.92]]},[first,last].map(e=>({...e,seconds:.4})))
 assert.deepEqual(plan.cues.map(c=>c.line),[handoff.line])
 assert.equal(reviewed(source,[event],[handoff]).length,1)
})

test('Approval requires an explicit checked line with a valid source time',()=>{
 const candidate={...shot,end:5}
 for(const bad of [{approved:1},{approved:'true'},{approved:false},{line:'Elise rises.'},
  {line:null},{seen:NaN},{seen:Infinity},{index:'0'},{line:'Two\nlines.'}]){
  assert.throws(()=>reviewed(source,[candidate],[{...row,...bad}]))
 }
 assert.equal(reviewed(source,[candidate],[{...row,seen:4,line:'Elise rises.'}])[0].seen,4)
})

test('Invalid protection settings fail before any video data is read',async()=>{
 const headers=['%',...[
  null,[],1,'Elise',{protectedName:'Elise'},{name:10},{name:'---'},{name:'',reveal:1},{name:'Elise',reveal:-1}
 ].map(value=>encodeURIComponent(JSON.stringify(value)))]
 for(const value of headers){
  await assert.rejects(ingest({headers:{'x-policy':value}}),
   e=>e instanceof Invalid&&e.message.includes('protected name'))
 }
})

test('Film time and listening time stay aligned across changing patterns of dialogue',()=>{
 let seed=42
 const random=()=> (seed=seed*16807%2147483647)/2147483647
 for(let trial=0;trial<300;trial++){
  const frames=36+Math.floor(random()*1400),speech=[]
  for(let a=random()*2;a<frames/24;){
   const b=Math.min(frames/24,a+random()*3)
   speech.push([a,b])
   a=b+random()*1.7
  }
  const events=Array.from({length:1+Math.floor(random()*24)},(_,index)=>{
   const seen=Math.floor(random()*frames/24*1000)/1000
   return {...row,index,seen,priority:random()<.5?'main':'detail',seconds:.05+Math.floor(random()*240000)/24000,
    bounded:random()<.35,end:Math.min(frames/24,seen+random()*3)}
  })
  for(const mode of modes){
   const plan=schedule({frames,speech},events,mode)
   const words=speech.map(([a,b])=>{
    const shift=plan.cues.reduce((sum,c)=>sum+(c.at/24<=a?c.pause:0),0)/24
    return [a+shift,b+shift]
   })
   let previous=0
   for(const c of plan.cues){
    const event=events[c.index]
    assert(c.start>=previous&&c.end<=plan.duration+1e-8)
    assert(c.at/24>=event.seen)
    if(event.bounded)assert(c.at/24<event.end)
    assert(!words.some(([a,b])=>a<c.end&&b>c.start))
    previous=c.end
   }
  }
 }
})
