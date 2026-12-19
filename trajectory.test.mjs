import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectTrajectory,parseTrajectory,pathTask,resolveTrajectory,checkTrajectoryLine,checkManipulation} from './story-facts.mjs'
import {reconcileScene} from './story-continuity.mjs'

const shot={index:0,start:24,end:120,frames:[28,39,66,94,116],
 observation:{first:'A child stands.',action:'Child reaches to pick up a key.',last:'Child holds a key.'}}
const event={index:0,begin:1,end:5,seen:4.834,steps:[],decision:'PROPOSE',reason:'reviewer_edit',
 line:'A child picks up a golden key.',priority:'main'}
const path={frames:[36,40,48],colour:'blue',x:35,y:70,travel:-70,direction:'UP'}
const view=(who='child',action='PICKUP',item='key')=>'ACTOR: '+who+'\nITEM: '+item+'\nMOTION: '+action
const line='The child picks up the blue object.'
function trial({readings=[view(),view()],wording=line,selected=path,overrides={}}={}){
 const calls=[]
 const ctx={shot,event,source:{},stop:()=>false,invoke:(stage,fn)=>fn(),
  scanPath:async(start,stop)=>{assert.deepEqual([start,stop],[24,117]);return selected},
  sample:async frames=>calls.push({frames}),images:frames=>[...frames],
  ask:async(req,role)=>{
   calls.push({req,role})
   if(req.stage==='describe_trajectory')return wording
   return readings.shift()
  },...overrides}
 return {run:()=>inspectTrajectory(ctx),calls}
}

test('use only the sampled prefix, ask independently and preserve the verified relation',async()=>{
 const {run,calls}=trial()
 const out=await run()
 assert.deepEqual(calls.map(c=>c.role),[undefined,'primary','review','primary'])
 assert.deepEqual(calls[0].frames,path.frames)
 for(const {req} of calls.slice(1,3)){
  assert.deepEqual(req.images,path.frames)
  assert.doesNotMatch(req.prompt,/child|key|golden/i)
 }
 assert.equal(out.line,line)
 assert.equal(out.seen,2)
 assert.ok(out.bounded)
 assert.deepEqual(out.fact,{action:'PICKUP',actor:'child',item:'blue object',verified:true,status:'observed'})
 assert.equal(event.line,'A child picks up a golden key.')
})

test('a disputed contact, unverified actor or wrong direction cannot rescue a claim',async()=>{
 for(const readings of [[view(),view('child','LIFT')],[view(),view('man')],[view(),null],
    [view(),view('child','FALL')],[view(),view()+'\nEXTRA']]){
  const {run,calls}=trial({readings})
  const out=await run()
  assert.equal(out.decision,'HOLD')
  assert.ok(!out.line&&!out.fact)
  assert.equal(calls.length,3)
 }
 const fall=[1,2].map(()=>parseTrajectory(view('unknown','FALL')))
 assert.equal(resolveTrajectory(path,fall),undefined)
 assert.deepEqual(resolveTrajectory({...path,direction:'DOWN'},fall),{action:'FALL',item:'blue object'})
})

test('missing, out-of-bounds, repeated or inverted evidence cannot reach the models',async()=>{
 for(const frames of [[23,30,42],[28,90,117],[28,90,90],[28,33,30],[28,45],[28,41.5,54]]){
  const {run,calls}=trial({selected:{...path,frames}})
  assert.equal((await run()).decision,'HOLD')
  assert.equal(calls.length,0)
 }
 assert.equal((await trial({selected:null}).run()).decision,'HOLD')
 await assert.rejects(trial({overrides:{stop:()=>true}}).run(),/Stopped/)
})

test('unchanged dialogue, unverified drafts, contact review and edits stay on their own paths',()=>{
 for(const extra of [{decision:'HOLD'},{approved:true},{approved:false},{reason:'verified_draft'},{contact:{state:'EXTEND'}}]){
  assert.equal(pathTask({event:{...event,...extra},shot}),undefined)
 }
 assert.equal(pathTask({event,shot,record:{}}),undefined)
 const single={...shot,observation:{action:'One person talks.'}}
 assert.equal(pathTask({event:{...event,line:'A person speaks.'},shot:single}),undefined)
})

test('a crossing is not a landing and a shared wrong noun is never taken from the draft',async()=>{
 const overrides={event:{...event,line:'A drone lands on her head.'},
  shot:{...shot,observation:{action:'The drone flies past her.'}}}
 const aerial=view('woman','AIRBORNE','kite')
 const result=await trial({overrides,readings:[aerial,aerial],wording:'A kite flies by.'}).run()
 assert.equal(result.fact.action,'TRACK')
 assert.equal(result.line,'A kite flies by.')
 for(const other of [view('woman','LANDED','kite'),view('woman','AIRBORNE','bird')]){
  assert.equal((await trial({overrides,readings:[aerial,other]}).run()).decision,'HOLD')
 }
})

test('a writer cannot add a destination, identify a prop, or move a protected word earlier',async()=>{
 const fact={actor:'child',action:'PICKUP',item:'blue object'}
 assert.ok(checkTrajectoryLine(line,fact,{},2))
 for(const wording of ['The child takes a key.','The child picks up the blue object and runs.',
    'The child picks up the blue key.','The blue object lifts a child.','HOLD',null]){
  assert.equal((await trial({wording}).run()).decision,'HOLD')
 }
 const out=await trial({overrides:{source:{name:'Child',reveal:4}}}).run()
 assert.equal(out.decision,'HOLD')
})

test('enum labels are not nouns. A separate observation must name the airborne subject directly',()=>{
 const path={kind:'flight'}
 const malformed=parseTrajectory(view('STILL','AIRBORNE','AIRBORNE'))
 assert.equal(malformed.item,undefined)
 assert.equal(malformed.actor,undefined)
 const bird=parseTrajectory(view('boy','AIRBORNE','bird'))
 const seen={first:'At a fence.',last:'The bird flies past the boy.'}
 assert.equal(resolveTrajectory(path,[malformed,bird]),undefined)
 assert.equal(resolveTrajectory(path,[bird,malformed],seen),undefined)
 assert.equal(resolveTrajectory(path,[malformed,bird],{action:'A bird watches as a kite flies.'}),undefined)
 assert.equal(resolveTrajectory(path,[malformed,bird],{action:'A bird never flies.'}),undefined)
 assert.equal(resolveTrajectory(path,[{...malformed,item:'kite'},bird],seen),undefined)
 assert.deepEqual(resolveTrajectory(path,[malformed,bird],seen),{action:'TRACK',item:'bird'})
})

test('only a malformed label can trigger a new height check, never a valid contrary vote',async()=>{
 const drop={...path,direction:'DOWN',travel:120}
 const confirm=async (first,next,held='FREE')=>{
  const replies=[first,view('unknown','FALL','stone'),next,held,'HOLD','A blue object falls.']
  const {run}=trial({selected:drop,overrides:{ask:async()=>replies.shift()}})
  return run()
 }
 const invalid=view('unknown','STILL','STILL')
 const result=await confirm(invalid,'DOWN')
 assert.equal(result.line,'A blue object falls.')
 assert.equal(result.trajectory.writer,'review')
 assert.equal((await confirm(invalid,'UP')).decision,'HOLD')
 assert.equal((await confirm(invalid,'DOWN','HELD')).decision,'HOLD')
 assert.equal((await confirm(view('woman','LOWER','STILL'),'DOWN')).decision,'HOLD')
 assert.equal((await confirm(view('unknown','STILL','stone'),'DOWN')).decision,'HOLD')
})

test('ordinary speech stays clear, a simultaneous action or silent mouthing is retained',()=>{
 const verdict=(line,dialogue=true)=>reconcileScene({shots:[shot]},{events:[event]},
   {events:[{...event,line,dialogue}]},{}).events[0]
 assert.equal(verdict('A woman’s lips move as she talks.').reason,'speech_only')
 assert.equal(verdict("The man's mouth opens and closes as he speaks.").decision,'QUIET')
 assert.equal(verdict('She is speaking.').decision,'QUIET')
 for(const text of ['She speaks and rises.','She holds a finger to her lips.','She mouths a warning.'])
  assert.equal(verdict(text).decision,'PROPOSE')
 assert.equal(verdict('The man speaks.',false).decision,'PROPOSE')
})

test('do not infer tool use from positioning, recover only a separately observed posture',async()=>{
 const current={...event,line:'A woman cuts the bread.'}
 const first='A woman kneels beside a table.'
 const verify=(answers,change={})=>checkManipulation({event:current,source:{},stop:()=>false,
  shot:{...shot,observation:{first,action:'A woman moves the knife toward the bread.',...change}},
  images:f=>f,invoke:(name,fn)=>fn(),
  ask:async req=>{
   assert.deepEqual(req.images,[28])
   assert.doesNotMatch(req.prompt,/knife|bread|kneel/)
   return answers.shift()
  }})
 const verified=await verify(['The woman kneels.','A woman kneels.'])
 assert.equal(verified.reason,'opening_posture')
 assert.equal(verified.seen,1.167)
 assert.equal(verified.line,'A woman kneels.')
 assert.equal((await verify(['A person kneels.','HOLD'])).decision,'HOLD')
 assert.equal((await verify(['A man kneels.','A woman kneels.'])).decision,'HOLD')
 assert.equal((await verify([],{first:'She almost kneels.'})).decision,'HOLD')
 assert.equal((await verify([],{first:'She stands.',action:'She almost cuts bread.'})).decision,'HOLD')
 assert.equal(await verify([],{action:'The woman cuts bread.'}),current)
})

test('unconfirmed landings and split phrasal pickups are held',async()=>{
 for(const line of ['A bird lands.','She picks the cup up.']){
  const result=await trial({overrides:{event:{...event,line}},
   readings:[view('woman','STILL'),view('woman','UNCLEAR')]}).run()
  assert.equal(result.decision,'HOLD')
  assert.equal(result.line,undefined)
 }
})

test('when activity is localized, both pose readers get only the same crop and its own time',async()=>{
 const calls=[]
 const result=await checkManipulation({event:{...event,line:'The man pours liquid.'},
  shot:{...shot,observation:{first:'One person crouches near a table.',last:'He remains crouched.',action:'He tilts a cup.'}},
  source:{},stop:()=>false,invoke:(stage,fn)=>fn(),images:()=>assert.fail('wide view not expected'),
  focus:async(frames,subject)=>{
   assert.deepEqual(frames,[28,39,66])
   assert.equal(subject,true)
   return {images:['early','middle','prefix-end'],box:[4,0,380,360]}
  },
  ask:async (req,role)=>{
   calls.push(role)
   assert.deepEqual(req.images,[{type:'image_url',image_url:{url:'data:image/jpeg;base64,prefix-end'}}])
   return 'A man crouches.'
  }})
 assert.deepEqual(calls,['primary','review'])
 assert.equal(result.reason,'posture_only')
 assert.equal(result.seen,66/24)
 assert.equal(result.bounded,true)
 assert.equal(result.line,'A man crouches.')
 assert(!JSON.stringify(result).includes('prefix-end'))
})
