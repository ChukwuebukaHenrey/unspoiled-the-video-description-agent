import assert from 'node:assert/strict'
import test from 'node:test'
import {answerDialogue,readDialogue} from './voice-dialogue.mjs'

const dialogue = [
 {start:1,end:2,text:'I have a question.',speaker:'she'},
 {start:3,end:4,text:'I can help.',speaker:'he'},
 {start:5,end:6,text:'Here is the answer.',speaker:'unknown'},
 {start:7,end:8,text:'The hidden key.',speaker:'she'},
]
function ask(question, time=7.99) {
 return answerDialogue({question,dialogue,time})
}

test('quotes only completed speech, resolving the most recent requested speaker',()=>{
 assert.match(ask('What did she say?'), /I have a question./)
 assert.match(ask('Could you repeat what the man just said?'), /I can help./)
 assert.match(ask('What was the last line of dialogue?'), /Here is the answer./)
 assert.match(ask('What did she say?',8), /The hidden key./)
 assert.match(ask('What did she say?',3), /I have a question./)
 assert.doesNotMatch(ask('What did she say?',1.9), /question.|hidden key/)
 assert.doesNotMatch(ask('What did he say?',3.9), /I can help./)
})
test('finds a completed topic or distinctive phrase without crossing a speaker or time boundary',()=>{
 const search=(question,time=22)=>answerDialogue({question,dialogue:readDialogue('bowl'),time})
 assert.match(search('What did he warn her about traveling?'),/traveling alone/)
 assert.match(search('What did the man remind her about the blade?'),/dark past/)
 assert.doesNotMatch(search('What did she warn him about traveling?'),/traveling/)
 assert.doesNotMatch(search('What did he warn her about traveling?',14.44),/traveling/)
 assert.match(search('Which object is connected to a dark past in their conversation?'),/blade/)
 assert.match(search('What did they mention in their conversation about innocent blood?'),/shed much/)
 assert.doesNotMatch(search('Which object is connected to a dark past in their conversation?',3.35)??'',/blade/)
 assert.doesNotMatch(search('Which item did they mention in their conversation about dark magic?')??'',/blade/)
 assert.equal(search('What colour is his shirt in their conversation?'),null)
 const track=['A mysterious red door.', 'He left through a red door.'].map((text,i)=>({start:i,end:i+1,text,speaker:'unknown'}))
 assert.doesNotMatch(answerDialogue({question:'What place is linked to a red door in the dialogue?',dialogue:track,time:2}),/mysterious|left through/)
})
test('never conflates original film dialogue with narrator, player or intent questions',()=>{
 for(const question of ['What did the narrator just say?', 'What did you say?', 'What can I say?', 'What did she do?', 'Why did he say that?', 'Play the telephone.', 'What does the sign say?']) assert.equal(ask(question),null,question)
})
test('no implicit attribution or invented dialogue when a speaker or a track is missing',()=>{
 const unlabelled=[{start:1,end:2,text:'I am not identified.',speaker:'unknown'}]
 for (const entries of [unlabelled,[]]) {
  const reply=answerDialogue({question:'What did the girl say?',time:3,dialogue:entries})
  assert.equal(typeof reply,'string')
  assert.doesNotMatch(reply,/I am not identified/)
  assert.match(reply,/can’t|cannot|couldn’t|don’t|unable|unavailable|no verified/i)
 }
 assert.deepEqual(readDialogue('local'),[])
 assert.deepEqual(readDialogue('../private'),[])
 assert.deepEqual(readDialogue(['bowl']),[])
})

test('the bowl handoff already occurred but her first line has to finish separately',()=>{
 const askAt=(time,question='What did she say?')=>answerDialogue({question,dialogue:readDialogue('bowl'),time})
 for (const time of [0,19,21.05,21.97]) assert.equal(askAt(time),'I don’t have a verified line from her up to this point.')
 assert.equal(askAt(21.98),'She said, “Thank you.”')
 assert.equal(askAt(22),'She said, “Thank you.”')
 assert.equal(askAt(22,'What did the man just say?'),'He said, “You’re lucky your blood’s still flowing.”')
 assert.equal(askAt(41.49),'She said, “I’m searching for someone.”')
 assert.equal(askAt(41.5),'She said, “A dragon.”')
 assert.doesNotMatch(askAt(22,'What did she say about the dragon?'),/dragon|Thank you/i)
 assert.equal(askAt(22),'She said, “Thank you.”')
})
test('narration is excluded in The telephone and In the meadow',()=>{
 const line=answerDialogue({question:'What did they say?',dialogue:readDialogue('telephone'),time:12.9})
 assert.equal(line,'The line was “I just want to answer the phone.”')
 const he=answerDialogue({question:'What did he say?',dialogue:readDialogue('telephone'),time:12.9})
 assert.doesNotMatch(he,/phone|attention|arms/i)
 assert.deepEqual(readDialogue('meadow'),[])
 assert.doesNotMatch(answerDialogue({question:'What did they say?',dialogue:readDialogue('meadow'),time:22}),/rabbit|object/i)
})
test('sample dialogue spans are immutable, ordered and do not overlap narration',async()=>{
 const {readCues}=await import('./voice-http.mjs')
 for (const id of ['bowl','telephone','meadow']) {
  const track=readDialogue(id)
  assert.ok(Object.isFrozen(track))
  for (const [i,line] of track.entries()){
   assert.ok(Object.isFrozen(line))
   assert.ok(line.start>=(track[i-1]?.end??0) && line.start<line.end)
   assert.equal(readCues(id).some(cue=>line.start<cue.end&&cue.start<line.end),false)
  }
 }
})
test('malformed times and incorrect evidence fail closed',()=>{
 for(const time of [NaN,Infinity,-1,null,undefined]) assert.doesNotMatch(answerDialogue({question:'What did she say?',dialogue,time}),/key|question/)
 const malformed=[{speaker:'she',start:2,end:1,text:'Not supported.'}, {speaker:'she',start:-1,end:0,text:'Not supported.'}]
 assert.doesNotMatch(answerDialogue({question:'What did she say?',time:22,dialogue:malformed}),/supported/)
})

test('recognizes direct references to speech without quoting unrelated lines',()=>{
 const track=readDialogue('bowl')
 const questionAt=(question,time=42)=>answerDialogue({question,time,dialogue:track})
 for(const text of ['What was the last thing she said?', 'I didn’t hear what the woman said.', 'Can you repeat her last line?', 'What did she just say?']) {
  assert.equal(questionAt(text),'She said, “A dragon.”',text)
 }
 assert.equal(questionAt('What did she say before that?'),'She said, “I’m searching for someone.”')
 assert.equal(questionAt('What did she say first?'),'She said, “Thank you.”')
 assert.equal(questionAt('What was he saying about the blade?'),'He said, “This blade has a dark past.”')
 assert.equal(questionAt('What was the last line spoken?',22),'She said, “Thank you.”')
 assert.equal(questionAt('What was the dialogue just now?',22),'She said, “Thank you.”')
 assert.equal(questionAt('What did the man say to her?',22),'He said, “You’re lucky your blood’s still flowing.”')
 assert.equal(questionAt('What did she say before that?',22),'I don’t have a verified line from her up to this point.')
 for (const text of ['What did she say after he left?', 'What did he say before she entered?', 'How do I change the dialogue volume?', 'Mute dialogue', 'Who is he talking to?', 'What does the narrator say about her last line?', 'What is the character going to say?']){
  assert.equal(questionAt(text),null,text)
 }
})

test('the self-hosted research player still uses the recorded mixes, including their inserted pauses',async()=>{
 const {library}=await import('./public/voice-library.js')
 const {createHash}=await import('node:crypto')
 const {readFileSync}=await import('node:fs')
 const expected={
  bowl:'056be320c7e47bbb1c602f903678a2d5867f3f21dc0289bd9e1deda42ee7a985',
  telephone:'3f2b37e97ea7ce9a2d1bb29fd2adb699ada8d3bdd9fbc22573e9d3e650450019',
  meadow:'d4f2c7a03988d758d3d401a9ab51e3e2d8f90608306da74cebbfeeee020441fc'
 }
 for (const [id,hash] of Object.entries(expected)) {
  const src=library.find(entry=>entry.id===id).src
  const audio=readFileSync(new URL('./data'+src,import.meta.url))
  assert.equal(createHash('sha256').update(audio).digest('hex'),hash,'Recheck '+id+' dialogue against the new player timeline.')
 }
})

test('topic matching keeps qualifiers, chronology and speaker boundaries',()=>{
 const ask=(question,time=22)=>answerDialogue({question,dialogue:readDialogue('bowl'),time})
 assert.match(ask('What did he say about travelling alone?'),/traveling alone/)
 assert.match(ask('What did he say about being unprepared?'),/completely unprepared/)
 assert.doesNotMatch(ask('What did he say about not being unprepared?'),/“/)
 assert.doesNotMatch(ask('What did he say about travelling?',14.449),/“/)
 assert.doesNotMatch(ask('What did she say about travelling?'),/“/)
 assert.doesNotMatch(ask('What did he mention about blood?'),/“/)
 assert.match(ask('What did he first say about blood?'),/shed much/)
 assert.match(ask('What did he last say about blood?'),/still flowing/)
 assert.match(ask('What did he say about the sword?'),/related.*“This blade/i)
 assert.doesNotMatch(ask('What did she say about the sword?'),/“/)
 assert.doesNotMatch(ask('What did he say about the sword?',3.35),/“/)
})

test('unattributed captions must still match the requested topic',()=>{
 const dialogue=['The fan blade broke.','Good night.'].map((text,i)=>({start:i,end:i+1,text,speaker:'unknown'}))
 const ask=topic=>answerDialogue({dialogue,time:2,unattributed:true,question:'What did he say'+topic+'?'})
 assert.match(ask(' about the fan'),/can’t identify.*fan blade/)
 assert.doesNotMatch(ask(' about the sword'),/“/)
 assert.doesNotMatch(ask(' about the concert'),/“/)
 assert.match(ask(''),/can’t identify.*Good night/)
})

test('speaker-neutral topic inflections resolve a unique line on time',()=>{
 const quote=time=>answerDialogue({question:'What did the voice say about answering the phone?',dialogue:readDialogue('telephone'),time})
 assert.doesNotMatch(quote(9.139),/“/)
 assert.match(quote(9.14),/The line was.*answer the phone/)
})

test('train paraphrases, different conditions and requests for questions never guess the latest line',()=>{
 const ask=question=>answerDialogue({question,dialogue:readDialogue('bowl'),time:22})
 for(const tail of ['regarding the train','on the train','concerning the train','to the train conductor','when she missed the train','about the train']){
  assert.doesNotMatch(ask('What did she say '+tail+'?')??'',/“/,tail)
 }
 for(const prefix of ['On the train','When they were on the train','The train is coming']){
  assert.doesNotMatch(ask(prefix+', what did she say?')??'',/“/)
 }
 assert.doesNotMatch(ask('What did she ask?')??'',/“/)
 assert.match(ask('What did he say regarding the blade?'),/dark past/)
})
