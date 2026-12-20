import assert from 'node:assert/strict'
import test from 'node:test'
import {directShot,parseDraft,commandGrammar} from './story-agent.mjs'
import {inspectDraft,reviewRequest} from './story-review.mjs'

const shot={index:0,start:0,end:72,frames:[1,15,35,55,69],
 observation:{first:'A boy holds a book.',last:'The book is open.',action:'The boy opens a book.'}}
const source={duration:3,name:'Emmett',reveal:2.99}
test('The director can ask for another view while the wire format stays constrained',async()=>{
 const questions=[]
 const answers=['HANDS','FIRST: A book.\nLAST: An open book.\nACTION: The boy opens it.',
  'MAIN: The boy opens the book.','YES']
 const out=await directShot({shot,source,images:x=>x,invoke:(_n,fn)=>fn(),
  ask:req=>{questions.push(req);return answers.shift()}})
 assert.equal(out.decision,'PROPOSE')
 assert.match(questions[0].responseGrammar,/"HANDS"/)
 assert.match(questions[0].responseGrammar,/"POSTURE"/)
 assert.doesNotMatch(questions[0].responseGrammar,/CONTEXT|Emmett|boy|book/)
 assert.doesNotMatch(questions[2].responseGrammar,/HANDS|POSTURE|CONTEXT/)
 assert.match(questions[2].responseGrammar,/"QUIET".*"HOLD".*"MAIN: ".*"DETAIL: "/)
 assert.deepEqual(out.steps,['follow_hands','verify_action'])
 assert.equal(parseDraft('MAIN: The boy opens the book.\nKEEP'),null)
})

test('No KEEP command for a missing proposal and no labels copied into the grammar',()=>{
 const missing=reviewRequest(null,[]),review=reviewRequest('Test subject.',[])
 assert.doesNotMatch(missing.responseGrammar,/KEEP/)
 assert.equal(review.responseGrammar,commandGrammar(['KEEP','QUIET','HOLD']))
 assert.doesNotMatch(review.responseGrammar,/Test subject/)
})

test('Sentry separates a defer, an unusable response and a suppressed identity',async()=>{
 const event={index:0,decision:'PROPOSE',steps:[],priority:'main',line:'The boy opens a book.',seen:2.875}
 for(const [value,expected] of [['HOLD','defer'],['QUIET','quiet'],['KEEP','keep'],['???','malformed'],
   ['MAIN: Emmett opens the book.','protected'],['MAIN: The boy opens a package.','unsupported']]){
  let attributes
  const response=await inspectDraft({shot,event,source,images:x=>x,
   ask:(_,role)=>role==='review'?value:'VISIBLE: boy, book\nCHANGE: SAME',
   invoke:(_name,fn)=>fn({setAttribute:()=>{},setAttributes:obj=>{attributes=obj}})})
  assert.equal(attributes['story.review_result'],expected)
  assert.doesNotMatch(JSON.stringify(attributes),/Emmett|package|boy|opens/)
  if(expected!=='keep')assert.equal(response.line,undefined)
 }
})
