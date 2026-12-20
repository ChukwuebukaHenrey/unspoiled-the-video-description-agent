import assert from 'node:assert/strict'
import test from 'node:test'
import {answerApp} from './voice-app.mjs'

const player = Object.freeze({
  duration: 43.2, volume: .45, muted: false, playing: true, spoken: true, share: false,
  rate: 1.25, hasLocal: false, title: 'Never send me.mp4'
})

function expect(question, topic, match, overrides = {}) {
  const result = answerApp({question, item: 'bowl', time: 22, player, ...overrides})
  assert.equal(result?.topic, topic, question)
  assert.deepEqual(Object.keys(result).sort(), ['reply', 'topic'])
  assert.match(result.reply, match, question)
  assert.doesNotMatch(result.reply, /Never send me|undefined|NaN|Infinity|[<>\n]/)
  assert.ok(result.reply.length <= 250, question)
  return result.reply
}

test('title and library responses use public labels exclusively', () => {
  for (const q of ['What movie am I watching?', 'What’s playing?', 'What’s this film called?',
    'Could you please tell me the name of this movie?', 'What is the title?']) {
    expect(q, 'title', /By the fire.*Sintel/)
  }
  expect('Which film is this?', 'title', /The telephone.*Elephants Dream/, {item: 'telephone'})
  expect('What is playing right now?', 'title', /device/i, {item: 'local'})
  expect('What movies do you have?', 'library', /By the fire.*The telephone.*In the meadow/)
  expect('Which films can I watch?', 'library', /My movie/, {player: {hasLocal: true}})
  assert.equal(answerApp({question: 'What am I watching?', item: 'Never send me.mp4'}), null)
})

test('position and remaining use media time and fail safely without the playhead', () => {
  for (const q of ['How much time is left?', 'How long until the end?', 'How much longer?',
    'How much of this video is left?', 'Can you tell me how long is left in the movie?']) {
    expect(q, 'remaining', /22 seconds/)
  }
  for (const q of ['How far in am I?', 'How much have I watched?', 'Where am I in the movie?',
    'What is my current position?', 'How long have we been watching?']) {
    expect(q, 'elapsed', /22 seconds/)
  }
  expect('How long is the film?', 'duration', /43 seconds/)
  expect('What’s the runtime?', 'duration', /1 hour.*1 minute.*1 second/, {player: {duration: 3661}})
  expect('How much time is left?', 'remaining', /end|0 seconds/, {time: 43.2})
  expect('How much time is left?', 'remaining', /1 second\b/, {time: 43})
  expect('How many seconds are left?', 'remaining', /125 seconds/, {player: {duration: 147}})
  expect('Tell me how many minutes are left', 'remaining', /2 minutes 5 seconds/, {player: {duration: 147}})
  expect('How many minutes remain?', 'remaining', /22 seconds/)
  expect('How long is this clip?', 'duration', /1 minute\b/, {player: {duration: 60}})
  for (const value of [null, '12', [], Infinity, -10, 1e25, NaN]) {
    expect('How much time is left?', 'remaining', /unavailable|can’t tell|isn’t available/i, {player: {duration: value}})
    expect('Where am I in the film?', 'elapsed', /unavailable|can’t tell|isn’t available/i, {time: value})
  }
})

test('reports volume, speed and the state from just before the assistant paused', () => {
  expect('What is my current volume?', 'volume', /45 percent/)
  expect('Is the sound muted?', 'volume', /muted/i, {player: {muted: true, volume: .45}})
  expect('How loud is the movie?', 'volume', /0 percent/, {player: {muted: false, volume: 0}})
  expect('What speed is the movie playing at?', 'rate', /1\.25/)
  expect('What’s the playback rate?', 'rate', /normal/i, {player: {rate: 1}})
  expect('Is it playing or paused?', 'playing', /was playing/i)
  expect('Are we playing or paused?', 'playing', /was playing/i)
  expect('Is the film still running?', 'playing', /was playing/i)
  expect('Is the video paused?', 'playing', /was paused/i, {player: {playing: false}})
  const bad = {volume: 9, muted: 'yes', playing: '<play>', rate: 'Never send me.mp4'}
  for (const [q, topic] of [['What is the volume?', 'volume'], ['What is the playback speed?', 'rate'], ['Is it paused?', 'playing']]) {
    expect(q, topic, /unavailable|can’t tell|isn’t available/i, {player: bad})
  }
})

test('explains real playback, upload, narration, accessibility and input controls', () => {
  expect('What can you do?', 'capabilities', /play.*scene/i)
  expect('How do I use Unspoiled?', 'capabilities', /play.*scene/i)
  for (const q of ['How do I change the voice?', 'How do I change the narrator’s voice?',
    'Can I switch narrators?', 'Which narrator voices are available?']) {
    expect(q, 'narrator', /Voice and timing.*Heart.*Michael/i)
  }
  expect('How can I upload my movie?', 'file', /Choose movie.*Describe a clip/i)
  expect('How can I play a video from my phone?', 'file', /Choose movie/i)
  expect('How can I close my local video?', 'file', /Close local movie/i, {item: 'local'})
  expect('How do I add audio description to my video?', 'descriptions', /Describe a clip/)
  expect('How do I turn off audio description?', 'descriptions', /Voice and timing/)
  expect('Which keyboard shortcuts are available?', 'keyboard', /Alt.*M.*Escape/)
  expect('How do I use the microphone?', 'microphone', /Talk to Unspoiled/)
  expect('How can I ask a question?', 'microphone', /Talk to Unspoiled/)
  expect('How do I ask by voice?', 'microphone', /Talk to Unspoiled/)
  expect('How can I speak to the agent?', 'microphone', /Talk to Unspoiled/)
  expect('How do I go back ten seconds?', 'navigation', /back/i)
  expect('How do I pause the movie?', 'navigation', /pause/i)
  expect('How do I increase the volume?', 'navigation', /turn it up/i)
  expect('How can I get to the home page?', 'navigation', /Unspoiled home/i)
  expect('How can I change the playback speed?', 'navigation', /browser/i)
})

test('distinguishes app speech, movie narration, permissions and what leaves the device', () => {
  expect('Are spoken replies on?', 'spoken', /on\b/)
  expect('How do I turn off spoken replies?', 'spoken', /Speak replies/)
  expect('Why can’t I hear your answers?', 'spoken', /Speak replies/, {player: {spoken: false}})
  expect('How do I use a screen reader?', 'spoken', /Speak replies/)
  expect('Can you read your answers aloud?', 'spoken', /Speak replies/)
  expect('Is frame sharing enabled?', 'share', /off\b/, {item: 'local'})
  expect('Are you sharing my screen?', 'share', /one (?:still|frame)/i, {item: 'local', player: {share: true}})
  expect('How do I share the current frame?', 'share', /Share current frame/)
  expect('Do you upload my video?', 'privacy', /device/i)
  expect('What do you do with my voice?', 'privacy', /workspace/i)
  expect('Are you always listening?', 'privacy', /microphone|tap|press/i)
  expect('What gets sent to Sentry?', 'privacy', /timing/i)
  expect('Does my video leave my device?', 'privacy', /device/i)
  expect('Do you send my film to the cloud?', 'privacy', /device/i)
})

test('status answers do not intercept movie questions, mixed requests or direct actions', () => {
  for (const question of ['What is he playing?', 'Who is playing the man?', 'Where am I?', 'What is the ending?',
    'How does the movie end?', 'How long until the man leaves?', 'What happens when the film ends?',
    'How much time does she have left?', 'What did the narrator just say?', 'Whose voice is that?',
    'Why did he change his voice?', 'Which movie did they discuss?', 'What is the speed of light?',
    'How do I change the volume of a cylinder?', 'Can you help me with taxes?', 'How do I upload a photo to Instagram?',
    'What is the weather?', 'Play the telephone', 'Open a movie', 'Pause', 'Skip ahead 30 seconds',
    'Turn off spoken replies', 'What is my volume and pause?', 'What is the movie title? Then play.', 'What did I miss?',
    'How long?', 'What is his name?', 'Is she playing?', 'Which clip does he hold?', 'Name', 'What is the name?',
    null, {}, 'x'.repeat(300)]) {
    assert.equal(answerApp({question, item: 'bowl', time: 22, player}), null, String(question))
  }
})

test('personal movie advice explains consent, processing limits and the separate clip editor',()=>{
  const local={item:'local'}
  expect('How can I upload my movie?', 'file', /Choose movie.*Start descriptions.*Describe a clip/i)
  expect('Which video formats are supported?', 'file', /MP4.*MOV.*4K.*24 hours/i)
  expect('How do I add audio descriptions to my own movie?', 'descriptions', /Start descriptions.*Describe a clip/i,local)
  expect('How do I start descriptions?', 'descriptions', /Start descriptions.*workspace/i,local)
  expect('How do I stop audio descriptions?', 'descriptions', /Stop descriptions/i,local)
  expect('Can you describe my own movie?', 'descriptions', /Start descriptions.*workspace/i,local)
  expect('What happens if I start descriptions?', 'privacy', /video and audio.*workspace.*whole file/i,local)
  expect('Do you upload my whole video?', 'privacy', /device.*Start descriptions.*whole file/i,local)
  expect('Are you sending my movie to Kaggle?', 'privacy', /workspace.*Kaggle/i,local)
  expect('What are my privacy options?', 'privacy', /device.*Start descriptions.*whole file.*frame/i,local)
  expect('Why are descriptions late?', 'descriptions', /pause.*catch up/i,local)
  expect('What does Wait for descriptions do?', 'descriptions', /pause.*16 seconds.*minutes/i,local)
  expect('How can I stop waiting for descriptions?', 'descriptions', /uncheck.*Play now/i,local)
  expect('Do I have to wait for descriptions?', 'descriptions', /uncheck.*Play now/i,local)
  expect('Can I wait for descriptions?', 'descriptions', /Wait for descriptions.*pause/i,local)
  expect('What can I ask about my movie?', 'descriptions', /completed descriptions.*frame.*subtitles/i,local)
  expect('Can I ask you questions about my own video?', 'descriptions', /completed descriptions.*frame.*subtitles/i,local)
  expect('How do I ask about a movie on my phone?', 'descriptions', /completed descriptions.*frame.*subtitles/i)
  for(const question of ['What happened in my movie?','Describe this scene','What is she saying in my video?',
    'Why did he start recording?', 'How do I start descriptions on YouTube?', 'Upload this movie and start descriptions']) {
    assert.equal(answerApp({question, ...local}),null,question)
  }
})

test('personal description status is independent of spoken replies and never invented',()=>{
  const status = value=>({item:'local',player:{spoken:!value,descriptions:value}})
  expect('Is audio description on?', 'descriptions', /description is on.*Stop descriptions/i,status(true))
  expect('Are descriptions enabled?', 'descriptions', /description is off.*Start descriptions/i,status(false))
  const unknown=expect('Is narration available?', 'descriptions', /Start descriptions/i,status('on'))
  assert.doesNotMatch(unknown,/description is (?:on|off)/i)
  expect('Is audio description on?', 'descriptions', /library clips/i,{player:{descriptions:true}})
})

test('conversational app questions preserve the boundary with real-world, account and story questions', async t => {
  for (const [q, topic, pattern] of [
    ['What can I ask?', 'capabilities', /play.*scene/i],
    ['What can you help me with?', 'capabilities', /play.*scene/i],
    ['Is the microphone always listening?', 'privacy', /activate.*workspace/i],
    ['How much time has passed?', 'elapsed', /22 seconds/],
    ['How long before the movie ends?', 'remaining', /22 seconds/],
    ['Tell me how many seconds remain', 'remaining', /22 seconds/],
    ['What does this app do?', 'capabilities', /play.*scene/i],
    ['What are my privacy options?', 'privacy', /device.*frame/i],
    ['What if I share the current frame?', 'share', /one still/i],
    ['Can you change the narrator?', 'narrator', /Voice and timing.*Heart.*Michael/],
  ]) await t.test(q, () => expect(q, topic, pattern))
  for (const question of ['What can I ask my bank?', 'What can you help me with on my account?',
    'What are my privacy options on Facebook?', 'How much time has passed since yesterday?',
    'How much time has passed in the story?', 'How much time has passed since she came in?',
    'What did the narrator say?', 'Can you change my account name?', 'Can you change the narrator and play?',
    'Is the microphone in the film always listening?', 'How long before he dies?', 'Why?', 'And why?',
    'What if I share the current frame on Instagram?', 'How many seconds remain until midnight?']) {
    assert.equal(answerApp({question, item: 'bowl', time: 22, player}), null, question)
  }
})
