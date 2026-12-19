import {test} from 'node:test'
import assert from 'node:assert/strict'
import {directScene,directShot} from './story-agent.mjs'
import {buildVisualMemory} from './story-memory.mjs'

const source={name:'Élise Quinn',reveal:60}
const shot=(index,action,start=index*48,end=start+48)=>({
 index,start,end,frames:[start+1,start+12,start+24,start+36,end-1],
 observation:{first:'A person in view.',last:action,action}
})
const invoke=(_name,fn)=>fn()
test('only a verified speaker substitution can support an alias in the contact timeline',()=>{
 const e={index:0,begin:0,end:3,seen:2,decision:'PROPOSE',reason:'observed_lift',
  line:'The hooded figure lifts and holds out the tool box.',contact:{actor:'person',state:'EXTEND',action:'LIFT_EXTEND',item:'box'},
  motion:{kind:'lift',verified:true,frames:[10,20,30]},speaker:{label:'hooded figure',verified:true}}
 const [memory]=buildVisualMemory([e]).timeline
 assert.equal(memory.holder,'figure')
 assert.equal(memory.action,'LIFT_EXTEND')
 assert.equal(buildVisualMemory([{...e,speaker:undefined}]).timeline[0].action,'UNKNOWN')
 const colour={...e,reason:'verified_fact',line:'A yellow-green object falls.',contact:undefined,
  fact:{action:'FALL',verified:true,item:'yellow-green object',status:'observed'}}
 assert.equal(buildVisualMemory([colour]).timeline[0].item,'yellow-green object')
})
async function direct(shots,answers){
 const calls=[]
 const events=await directScene({survey:{shots},source,images:ids=>ids,invoke,
  ask:(request,role)=>{calls.push({...request,role});return answers.shift()}})
 return {calls,events}
}
const draft='The woman reaches for the cup.'
const inspection='FIRST: A cup on the table.\nLAST: A hand near the cup.\nACTION: Fingers reach toward it.'
test('A pending reach checks the current images once without passing along a draft or a future result',async()=>{
 const shots=[shot(0,draft,0,49),shot(1,'A hand closes around the cup.',49,97),shot(2,'Unseen destination.',97,145)]
 const {calls,events}=await direct(shots,['MAIN: '+draft,'YES',inspection,'MAIN: A hand reaches for a cup.','UNKNOWN','QUIET'])
 assert.deepEqual(events[1].investigation,{view:'HANDS',previousIndex:0})
 assert.deepEqual(events[1].steps,['follow_hands','verify_action'])
 assert.equal(calls[2].role,'review')
 assert.deepEqual(calls[2].images,[50,61,85,96])
 assert(!JSON.stringify(calls.slice(2,5)).includes(draft))
 assert(!JSON.stringify(calls.slice(0,5)).includes('Unseen destination'))
 assert.equal(events[1].decision,'HOLD')
 assert(!calls[5].prompt.includes('CONTEXT for'))
 assert(!calls[5].prompt.includes('cup'))
})
test('Only relevant follow-ups use the one extra view. A second request is refused.',async()=>{
 const prior=shot(0,'The man starts to sit.')
 const answers=['MAIN: The man starts to sit.','YES']
 const {events}=await direct([prior,shot(1,'The man bends over.')],[...answers,inspection,'HANDS'])
 assert.deepEqual(events[1].steps,['compare_postures'])
 assert.equal(events[1].reason,'invalid_choice')
 for(const next of [shot(1,'A bird flies by.'),shot(1,'The man sits down.',96),shot(2,'The man sits down.')]){
  const {calls,events}=await direct([prior,next],[...answers,'QUIET'])
  assert.equal(calls.at(-1).stage,'direct')
  assert.equal(events[1].investigation,undefined)
 }
})
test('Neither rejected descriptions nor protected identities persist in prompts or a second view',async()=>{
 const first=shot(0,'ÉLISE Ｑｕｉｎｎ turns.')
 const {events,calls}=await direct([first,shot(1,'She holds the cup.')],
  ['HANDS',inspection.replace('A hand','Élise Quinn'),'MAIN: '+draft,'NO','MAIN: She turns.','YES','QUIET'])
 assert(!/élise|quinn/i.test(JSON.stringify({events,calls}).normalize('NFKC')))
 assert.equal(calls.at(-1).stage,'direct')
 assert(!calls.at(-1).prompt.includes(draft))
 assert(!calls.at(-1).prompt.includes('table'))
 assert(!events[1].investigation)
})
test('Expired descriptions cannot suppress a new action and unrelated calls cannot preload future records',async()=>{
 const line='The woman turns.'
 const shots=Array.from({length:7},(_,i)=>shot(i,line))
 const {events}=await direct(shots,['MAIN: '+line,'YES','MAIN: '+line,'QUIET','QUIET','QUIET','QUIET','MAIN: '+line,'YES'])
 assert.equal(events[1].reason,'repeated')
 assert.equal(events.at(-1).decision,'PROPOSE')
 const prompts=[]
 await directShot({shot:shot(1,'A woman turns.'),previous:shot(2,'Future view.'),source,invoke,
  memory:[{index:2,seen:5,line:'Later conclusion.'},{index:0,seen:1,line:'Quinn turns.'}],
  ask:r=>{prompts.push(r.prompt);return 'QUIET'}})
 assert(!/Later conclusion|Quinn|CONTEXT for/.test(prompts[0]))
})

function event(index,line,fields={}){
 return {index,begin:2*index,end:2*index+2,seen:2*index+1.75,decision:'PROPOSE',line,...fields}
}
const fact=(action,actor,item,status='observed')=>({fact:{action,actor,item,status,verified:true}})
const work=event(0,'The woman cuts the cake with a knife.',{reason:'observed_work',
 contact:{state:'USE',action:'CUT',item:'cake',other:'knife',actor:'woman',holder:'original'}})
const exchange=event(1,'The woman gives the cake to the man.',{reason:'observed_participants',
 contact:{state:'TRANSFER',actor:'woman',recipient:'man',item:'cake',history:true,previousIndex:0,holder:'recipient'},
 motion:{kind:'approach',verified:true,frames:[49,57,64]},
 lead:{...event(1,'The woman brings the cake closer.'),phase:'lead',end:3.75,seen:2.667,reason:'observed_approach'}})
const build=events=>buildVisualMemory(events,source)
test('An approach has its own time and evidence. Only the later exchange identifies a recipient.',()=>{
 const original=structuredClone([work,exchange])
 const {timeline}=build([work,exchange])
 assert.deepEqual(timeline.map(r=>[r.action,r.phase,r.seen]),[['CUT','main',1.75],['APPROACH','lead',2.667],['TRANSFER','main',3.75]])
 assert.deepEqual(timeline.map(r=>r.holder),[undefined,'woman','man'])
 assert.equal(timeline[0].other,'knife')
 assert.equal(timeline[1].previousIndex,0)
 assert.equal(timeline[2].previousIndex,0)
 assert.deepEqual(build([work]).timeline,timeline.slice(0,1))
 const changed={...exchange,line:'The woman gives the cake to the boy.',contact:{...exchange.contact,recipient:'boy'}}
 assert.deepEqual(build([work,changed]).timeline.slice(0,2),timeline.slice(0,2))
 assert.deepEqual([work,exchange],original)
 for(const change of [{verified:false},{frames:[49,57,70]}]){
  const review={...exchange,motion:{...exchange.motion,...change}}
  assert.equal(build([work,review]).timeline[1].status,'uncertain')
 }
 const disputed={...work,decision:'HOLD'}
 assert(!build([disputed,exchange]).timeline.some(r=>r.action==='APPROACH'))
})
test('Attempts are retained without completing them. A use, lift or shared touch gives no one sole possession.',()=>{
 const attempt=event(0,'The rabbit tries to pick up a box.',fact('PICKUP','rabbit','box','attempt'))
 const success=event(1,'The rabbit picks up a box.',fact('PICKUP','rabbit','box'))
 const {timeline}=build([attempt,success])
 assert.deepEqual(timeline.map(r=>r.status),['attempt','observed'])
 assert.deepEqual(timeline.map(r=>r.holder),[undefined,'rabbit'])
 const poses=build([event(0,'He starts to sit.',{reason:'second_view'}),event(1,'The man sits.',{
  reason:'observed_posture',motion:{verified:true,kind:'posture',frames:[49,51,61]}})])
 assert.deepEqual(poses.timeline.map(r=>[r.action,r.status]),[['SIT','attempt'],['SIT','observed']])
 for(const [state,verb] of [['SHARE','touches'],['LIFT','lifts'],['EXTEND','offers']]){
  const contact={item:'box',actor:'woman',state,holder:'recipient',recipient:'man'}
  const [row]=build([event(0,'The woman '+verb+' the box.',{contact})]).timeline
  assert.equal(row.holder,state==='EXTEND'?'woman':undefined)
  assert.equal(row.recipient,undefined)
 }
})
test('Held, speculative, rejected, reversed and stale records break the chain without exposing labels',()=>{
 const bad=[
  {...exchange,decision:'HOLD',reason:'unconfirmed_release'},
  {...exchange,line:'The woman offers the cake to the man.'},
  {...exchange,line:'The man gives the cake to the woman.'},
  {...exchange,line:'The woman might give the cake to the man.'},
  event(1,'The woman holds a box.',{fact:{...fact('HOLD','woman','box').fact,verified:false}}),
  event(1,'The woman holds a box.',{...fact('HOLD','woman','box'),reason:'verified_draft'}),
  event(1,'The woman turns.',fact('HOLD','woman','box')),
  event(1,'The bird lands.',{reason:'reviewer_edit'}),
  event(1,'Quinn holds a box.',fact('HOLD','quinn','box'))
 ]
 for(const entry of bad){
  const {recent,timeline}=build([work,{...entry,lead:undefined}])
  assert.deepEqual(recent,[])
  assert.equal(timeline.at(-1).status,'uncertain')
  assert(!/quinn|box|woman|cake|line/i.test(JSON.stringify(timeline.at(-1))))
 }
})
test('Repeated acts and inconsistent holders are warnings only. A barrier blocks cross-cut assumptions.',()=>{
 const first=event(0,'The woman holds a box.',fact('HOLD','woman','box'))
 const again=event(1,'The woman holds the box.',fact('HOLD','woman','box'))
 const current=event(1,'The man offers the box.',{contact:{state:'EXTEND',actor:'man',item:'box',history:true,previousIndex:0}})
 assert.deepEqual(build([first,again]).flags,[{index:1,previousIndex:0,rule:'possible_repeat'}])
 assert.deepEqual(build([first,current]).flags,[{index:1,previousIndex:0,rule:'holder_conflict'}])
 assert.equal(build([first,current]).timeline.at(-1).holder,'man')
 assert.deepEqual(build([first,{...current,contact:{...current.contact,history:false}}]).flags,[])
 const quiet=event(1,undefined,{decision:'HOLD'})
 assert.deepEqual(build([first,quiet,event(2,again.line,again.fact&&{fact:again.fact})]).flags,[])
 assert(!first.approved&&!current.approved)
})
test('A film has a bounded active history, a chronological log and no implicit state in another run',()=>{
 const events=Array.from({length:20},(_,i)=>event(i,'The rabbit tracks an object.',fact('TRACK','rabbit','object')))
 const result=build(events)
 assert.equal(result.timeline.length,20)
 assert.equal(result.recent.length,4)
 assert.deepEqual(build([]),{timeline:[],recent:[],flags:[]})
 assert.deepEqual(JSON.parse(JSON.stringify(result)),result)
 const order=build([events[3],events[1],{...events[4],seen:11},events[5]])
 assert.deepEqual(order.timeline.map(r=>r.index),[3,5])
 assert.deepEqual(order.recent.map(r=>r.index),[5])
})
