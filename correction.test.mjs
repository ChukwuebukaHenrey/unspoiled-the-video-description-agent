import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectDraft} from './story-review.mjs'

const shot={index:2,start:24,end:48,frames:[25,30,36,41,46],observation:{
 first:'A hand holds a small yellow creature.',last:'The hand rises.',action:'The hand lifts the yellow creature.'}}
const recovery={index:2,seen:1.92,steps:[],decision:'HOLD',reason:'revision_limit'}
const proposal={...recovery,decision:'PROPOSE',reason:'verified_draft',line:'A hand lifts the creature.'}
const source={duration:3,name:'Joan',reveal:2.5}
const reply='MAIN: A hand lifts a yellow frog over a notebook.'
async function run(first=reply,second=null,event=recovery,current=shot){
 const calls=[],tools=[]
 const output=await inspectDraft({shot:current,event,source,images:f=>f,
  invoke:(name,fn)=>{tools.push(name);return fn()},
  ask:(request,role)=>{calls.push({role,...request});return role==='review'?first:second}})
 return {output,calls,tools}
}
test('A new object inside a recovery needs independent evidence before it can be spoken',async()=>{
 const {output,calls,tools}=await run(reply,'VISIBLE: hand, yellow bird, notebook\nCHANGE: SAME')
 assert.equal(output.decision,'HOLD')
 assert.equal(output.line,undefined)
 assert.deepEqual(tools,['recover_action','inspect_correction'])
 assert.deepEqual(calls.map(c=>c.role),['review','primary'])
 assert.deepEqual(calls[1].images,[25,30,46])
 assert.doesNotMatch(JSON.stringify(calls[1]),/frog|bird|yellow|notebook|creature|Joan|yellow hand/i)
 assert.deepEqual(recovery.steps,[])
})
test('Independent corroboration keeps real new details in both replacements and recoveries',async()=>{
 for(const draft of [proposal,recovery]){
  const {output,calls}=await run(reply,'VISIBLE: hand, yellow frog, notebook\nCHANGE: SAME',draft)
  assert.equal(output.decision,'PROPOSE')
  assert.equal(output.line,reply.slice(6))
  assert.equal(calls.length,2)
  assert.equal(output.approved,undefined)
 }
})
test('A partial, uncertain, negated or malformed inventory cannot confirm a label',async()=>{
 for(const answer of [null,'KEEP','VISIBLE: frog\nCHANGE: SAME','VISIBLE: frogspawn, notebook\nCHANGE: SAME',
  'VISIBLE: maybe a frog, notebook\nCHANGE: SAME','VISIBLE: not a frog, notebook\nCHANGE: SAME',
  'VISIBLE: frog, notebook\nCHANGE: SAME\nOTHER: invented']){
  assert.equal((await run(reply,answer,proposal)).output.decision,'HOLD')
 }
})
test('Previously seen shapes cannot prove that two distinct objects were exchanged',async()=>{
 const view={...shot,observation:{first:'Girl holds cylinder.',last:'Girl holds flat rectangle.',action:'Girl moves hand.'}}
 const draft={...proposal,line:'Girl switches objects.'}
 const correction='MAIN: Girl holds cylinder, then flat rectangle.'
 for(const state of ['SAME','UNCLEAR','SWITCH']){
  const {output}=await run(correction,'VISIBLE: girl, cylinder, flat rectangle\nCHANGE: '+state,draft,view)
  assert.equal(output.decision,state==='SWITCH'?'PROPOSE':'HOLD')
 }
})
test('Known words, affirmations and disallowed content never invoke the extra visual pass',async()=>{
 for(const text of ['KEEP','HOLD','QUIET','MAIN: Joan lifts the creature.','MAIN: The hand lifts the yellow creature.']){
  const {output,calls}=await run(text,null,proposal)
  assert.equal(calls.length,1)
  if(text==='KEEP'||text.startsWith('MAIN: The'))assert.equal(output.decision,'PROPOSE')
 }
})
const crowded={...shot,observation:{
 first:'The man holds the cup. The woman holds the book.',
 last:'Both objects are visible.',action:'The man lifts the cup while the woman holds the book.'}}
const original={...proposal,line:'The man lifts the cup.'}
test('A different actor cannot inherit an action just because both subjects are visible',async()=>{
 for(const answer of [null,'HOLD','VISIBLE: woman, cup, man, book\nCHANGE: SAME',
  'ACTION: The man lifts the cup.','ACTION: The woman holds the cup.','ACTION: The woman lifts the book.',
  'ACTION: The woman lifts the cup.\nACTION: The man lifts the cup.']){
  const {output,calls,tools}=await run('MAIN: The woman lifts the cup.',answer,original,crowded)
  assert.equal(output.decision,'HOLD')
  assert.equal(output.line,undefined)
  assert.deepEqual(tools,['compare_draft_to_film','inspect_correction'])
  assert.deepEqual(calls.map(c=>c.role),['review','primary'])
  assert.deepEqual(calls[1].images,[25,30,46])
  assert.doesNotMatch(JSON.stringify(calls[1]),/\b(?:woman|cup|man|book|lifts)\b/i)
 }
})
test('A substituted object needs the complete relation and ordinary article edits stay fast',async()=>{
 const edit='MAIN: The man lifts the book.'
 const unsupported=await run(edit,'ACTION: The woman lifts the book.',original,crowded)
 assert.equal(unsupported.output.decision,'HOLD')
 const supported=await run(edit,'ACTION: A man lifts a book.',original,crowded)
 assert.equal(supported.output.line,'The man lifts the book.')
 assert.equal(supported.calls.length,2)
 const same=await run('MAIN: A man lifts a cup.',null,original,crowded)
 assert.equal(same.output.line,'A man lifts a cup.')
 assert.equal(same.calls.length,1)
})
test('A direction reversal needs evidence even when actor and object are unchanged',async()=>{
 const edit='MAIN: The man lowers the cup.'
 for(const answer of ['ACTION: The man lifts the cup.','ACTION: The man holds the cup.',null])
  assert.equal((await run(edit,answer,original,crowded)).output.decision,'HOLD')
 const fresh=await run(edit,'ACTION: A man lowers a cup.',original,crowded)
 assert.equal(fresh.output.line,'The man lowers the cup.')
 assert.equal(fresh.calls.length,2)
 const grounded={...crowded,observation:{...crowded.observation,action:'A man lowers a cup.'}}
 const supported=await run(edit,null,original,grounded)
 assert.equal(supported.output.decision,'PROPOSE')
 assert.equal(supported.calls.length,1)
})
test('A correct reassignment can pass with independent agreement including visible modifiers',async()=>{
 const draft={...proposal,line:'The older man picks up the blue cup.'}
 const edit='MAIN: The younger man picks up the red cup.'
 for(const answer of ['ACTION: A younger man picks up a blue cup.','ACTION: The man picks up the red cup.'])
  assert.equal((await run(edit,answer,draft,crowded)).output.decision,'HOLD')
 const verified=await run(edit,'ACTION: Younger man picks up red cup.',draft,crowded)
 assert.equal(verified.output.line,edit.slice(6))
 assert.equal(verified.calls.length,2)
})
test('No correction can request an image from after its disclosure time or outside the shot',async()=>{
 for(const frames of [[25,30,36,41,47],[21,30,36,41,46],[25,25,36,41,46]]){
  const {output,calls}=await run(reply,'VISIBLE: frog, notebook\nCHANGE: SAME',recovery,{...shot,frames})
  assert.equal(output.decision,'HOLD')
  assert.equal(calls.length,0)
 }
})
