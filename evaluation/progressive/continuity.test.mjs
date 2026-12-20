import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {createSession} from '../../progressive.mjs'
import {auditWindows, simulate, auditReport} from './continuity.mjs'
import {sintel} from './continuity-labels.mjs'

function fixture(){
  const recent=[]
  return ['walks',null,'jumps',null].map((verb,index)=>{
    const start=8*index, at=start+4
    if(verb)recent.push({actor:'person',action:verb,object:'none',at})
    return {index,start,end:start+8,reviewed:false,
      action:verb?'narrate':'noop',reason:verb?'observed':index===1?'quiet':'cut',
      events:verb?[{at,text:'A person '+verb+'.'}]:[],
      snapshot:{lastAt:at,recent:index===3?[]:[...recent]}}
  })
}
const reference=[
  {start:0,kind:'action',evidence:'A person walks.',match:/^A person walks\.$/},
  {start:8,kind:'action',evidence:'A person turns.',match:/^A person turns around\.$/},
  {start:16,kind:'quiet',evidence:'Empty room.'},
  {start:24,kind:'cut',evidence:'Two unrelated shots.'}
]
test('the independent source labels cover each sample once, including the first and last frame groups',()=>{
  assert.equal(sintel.length,111)
  for(const [i,label] of sintel.entries()){
    assert.equal(label.start,8*i)
    assert.ok(label.evidence)
    assert.ok(['quiet','cut','action','unclear'].includes(label.kind))
    if(label.kind==='action')assert.ok(label.match instanceof RegExp)
  }
})

test('an unsupported statement and a missed opportunity are distinct from a justified silence',()=>{
  const audit=auditWindows(fixture(),reference)
  assert.deepEqual(audit.errors,[])
  assert.deepEqual(audit.details.map(d=>d.verdict),['supported','missed','unverified','abstained'])
  assert.equal(audit.emitted,2)
  assert.equal(audit.opportunities,2)
  assert.equal(audit.specific,1)
  assert.equal(audit.unverified,1)
  assert.equal(audit.missed,1)
  assert.equal(auditWindows(fixture(),[]).ungraded,4)
})

test('detects early audio, late samples, future context, duplicate history, forgotten boundaries and actor confusion',()=>{
  for(const change of [
    w=>w[0].events[0].at=3,
    w=>w[1].snapshot.lastAt=15,
    w=>w[2].start=17,
    w=>w[2].snapshot.recent[1].at=24,
    w=>w[1].snapshot.recent.push(w[0].snapshot.recent[0]),
    w=>w[1].snapshot.recent=[],
    w=>w[3].snapshot.recent.push(w[2].snapshot.recent.at(-1)),
    w=>w[1].snapshot.secret='frames',
    w=>w[0].events[0].text='A rabbit walks.',
    w=>w[0].events[0].text='A person will walk tomorrow.',
    w=>w[0].events[0].text='A person walks to their doom.',
    w=>w[0].events[0].text='A person walks before dying.',
    w=>w[0].snapshot.recent[0].object='receiver',
    w=>w[0].snapshot.recent[0].action='runs',
    w=>w[1].action='narrate',
    w=>w[0].events[0].at=8,
    w=>w[2].events[0].at=NaN
  ]){
    const windows=fixture()
    change(windows)
    assert.ok(auditWindows(windows,reference).errors.length,String(change))
  }
  assert.throws(()=>auditReport({jobs:[{digest:'altered',windows:fixture()}]},'original'))
})

test('two hours of synthetic transport and restored memory stay bounded, including shot changes',async()=>{
  const totals=await simulate()
  assert.equal(totals.windows,900)
  assert.equal(totals.seconds,7200)
  assert.equal(totals.maxRemembered,2)
  assert.ok(totals.maxStateBytes<256)
  assert.ok(totals.maxRememberedAge<=16)
  assert.ok(totals.inspections>0)
  assert.ok(totals.cuts>0)
})

test('rewinding while a future line is being voiced discards its audio and context',async t=>{
  const block=Promise.withResolvers()
  const prompts=[]
  let waiting=false
  const session=createSession({time:7176,duration:7200,
    source:{url:'fixture',stats:()=>({bytes:0}),interrupt(){},close(){}},
    probeMedia:async()=>({duration:7200}),
    prepareWindow:async(_,{start,end})=>({
      frames:[0,2,4].map(dt=>({at:start+dt,image:String(start+dt)})),gaps:[{start:start+4,end}]
    }),
    infer:async({prompt,images})=>{
      const start=Number(images[0])
      if(start<7176)prompts.push(prompt)
      return {decision:'say',actor:start<7176?'man':'woman',action:'walks',object:'none'}
    },
    fitSpeech:async({text,gaps})=>{
      if(!waiting){waiting=true;await block.promise}
      return {text,start:gaps[0].start,end:gaps[0].start+2,audio:text}
    }
  })
  t.after(()=>{block.resolve();session.stop()})
  for(let i=0;i<100&&!waiting;i++)await tick()
  assert.ok(waiting)
  assert.deepEqual(session.status({time:3,seek:true}).lines,[])
  block.resolve()
  for(let i=0;i<100&&session.status().through<24;i++)await tick()
  const {from,lines}=session.status()
  assert.equal(from,0)
  assert.ok(prompts.length>=3)
  for(const prompt of prompts)assert.doesNotMatch(prompt,/A woman walks/)
  assert.deepEqual(lines.map(l=>[l.start,l.audio]),[[4,'A man walks.']])
})
