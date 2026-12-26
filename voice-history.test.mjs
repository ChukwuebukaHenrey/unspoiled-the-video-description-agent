import assert from 'node:assert/strict'
import test from 'node:test'
import {readCues} from './voice-http.mjs'
import {answerHistory} from './voice-history.mjs'

const bowl = readCues('bowl')
const meadow = readCues('meadow')
const telephone = readCues('telephone')
const ask = (question, time = 22, cues = bowl, dialogue = []) => answerHistory({question, time, cues, dialogue})
const cue = (text, end, speaker) => ({start: end - 1, end, text, speaker})

function known(answer, expected, source = 'narration') {
  assert.ok(answer)
  assert.equal(answer.outcome, 'answered')
  assert.equal(answer.source, source)
  assert.match(answer.reply, expected)
}

function uncertain(answer) {
  assert.ok(answer)
  assert.equal(answer.outcome, 'unknown')
  assert.ok(answer.reply)
}

test('other tools keep current frame, direct dialogue, repeat, recap, controls and unrelated prompts', () => {
  for (const question of [
    'What just happened?', 'Repeat the last description.', 'Tell me what she said earlier.',
    'What is she holding?', 'What did she say?', 'How many people are there?',
    'What did I miss?', 'Who is she?', 'What is the weather?', 'Why is my phone slow?',
    'Why is the video muted?', 'Go back five seconds.', 'How much time is left?'
  ]) assert.equal(ask(question), null, question)
})

test('before, after and earlier refer to completed events in chronological order', () => {
  for (const q of ['What was he doing earlier?', 'What happened before he gave her the bowl?',
    'Before he gave her the bowl?', 'What did the man do before offering her the bowl?']) {
    known(ask(q), /tips a ladle over a bowl/i)
  }
  known(ask('What did she do after he offered it to her?'), /she takes the bowl/i)
  known(ask('What did he do after she took the bowl?', 27), /sits opposite her/i)
  uncertain(ask('What did he do after she took the bowl?', 25.5))
  known(ask('What did he do first?', 43, [...bowl].reverse()), /lowers his staff/i)
  known(ask('What happened at the beginning?', 43), /lowers his staff/i)
  known(ask('What happened before that?', 22), /offers it to her/i)
})

test('a split handoff is only a completed event at receipt and retrieval works beyond the short window', () => {
  for (const time of [15, 19.82, 21.036]) uncertain(ask('What happened before he handed her the bowl?', time))
  known(ask('What happened before he handed her the bowl?', 21.037), /tips a ladle/i)
  known(ask('What did he give her earlier?', 43), /offers it to her.*takes the bowl/i)
  known(ask('Who received the bowl?', 43), /she takes the bowl/i)
  known(ask('What happened to the staff?', 43), /he lowers his staff/i)
  known(ask('What happened to the bowl?', 43), /she takes the bowl/i)
  known(ask('What was the man doing with the ladle?', 43), /he tips a ladle/i)
  uncertain(ask('What happened before he gave her the book?', 43))
  uncertain(ask('What happened before she gave him the bowl?', 43))
})

test('handoffs are not manufactured from unrelated objects, actors, gaps or user assumptions', () => {
  for (const mismatch of [
    cue('She takes the book.', 6), cue('He takes the bowl.', 6), cue('She takes the bowl.', 40)
  ]) {
    const cues = [cue('He picks up the bowl.', 2), cue('He offers it to her.', 4), mismatch]
    uncertain(ask('What did he give her earlier?', 43, cues))
  }
  const cues = [cue('She opens a book.', 2), cue('She hands him the book.', 4)]
  known(ask('What did she give him earlier?', 43, cues), /hands him the book/i)
  uncertain(ask('What did he give her earlier?', 43, cues))
})

test('object and actor retrieval also work with nonhuman subjects and specific appearances', () => {
  known(ask('What did the rabbit do first?', 24, meadow), /sniffs flowers/i)
  known(ask('What did the rabbit pick up?', 24, meadow), /picks up the red object/i)
  known(ask('What did the rabbit do after picking it up?', 24, meadow), /brings red object to mouth/i)
  known(ask('What happened before the rabbit picked up the red object?', 24, meadow), /red object falls/i)
  known(ask('What happened to the red object?', 12, meadow), /red object falls/i)
  known(ask('What happened to the butterfly?', 24, meadow), /butterfly flies past/i)
  known(ask('What did the bald figure lift?', 21, telephone), /telephone receiver/i)
  known(ask('What happened before the receiver was lifted?', 21, telephone), /moves away from phone/i)
  uncertain(ask('What did the bald figure lift?', 19, telephone))
  uncertain(ask('What did the rabbit lift?', 21, telephone))
})

test('an observed handoff can be repeated without claiming to know a motive', () => {
  for (const q of ['Why did he give it to her?', 'Can you tell me why the man handed the bowl to the girl?']) {
    const answer = ask(q)
    uncertain(answer)
    assert.equal(answer.source, 'narration')
    assert.match(answer.reply, /bowl/i)
    assert.match(answer.reply, /why|reason|motive/i)
    assert.doesNotMatch(answer.reply, /water|thirst|because|drink/i)
  }
  const earlier = ask('Why did he give her the bowl?', 20)
  uncertain(earlier)
  assert.doesNotMatch(earlier.reply, /takes|accepted|bowl/i)
  const falsePremise = ask('Why did he give her the poison?', 22)
  uncertain(falsePremise)
  assert.doesNotMatch(falsePremise.reply, /poison|bowl/i)
})

test('only a completed explicit reason for the relevant action can ground why', () => {
  const question = 'Why did he give it to her?'
  const reason = cue('I gave you the bowl because you asked for it.', 28, 'he')
  known(ask(question, 29, bowl, [reason]), /because you asked for it/i, 'dialogue')
  for (const evidence of [
    {...reason, speaker: 'she'}, cue('I sat down because I was tired.', 27, 'he'),
    cue('I gave you the knife because you asked for it.', 27, 'he'), {...reason, end: 30},
    cue('Did I give you the bowl because you asked for it?', 27, 'he')
  ]) uncertain(ask(question, 29, bowl, [evidence]))
})

test('prior encounters and relationships require explicit evidence, never mere proximity', () => {
  for (const q of ['Did they meet before?', 'Have these two met before?', 'Do they know each other?',
    'What is their relationship?', 'Are they related?', 'Are they friends?', 'Is she his daughter?']) {
    const answer = ask(q)
    uncertain(answer)
    assert.equal(answer.source, 'none')
    assert.doesNotMatch(answer.reply, /daughter|friends|family|strangers/i)
  }
  const met = cue('We met before in the mountains.', 27, 'she')
  const family = cue('I am your sister.', 30, 'she')
  known(ask('Did they meet before?', 29, bowl, [met, family]), /we met before/i, 'dialogue')
  uncertain(ask('What is their relationship?', 29, bowl, [met, family]))
  known(ask('How are they related?', 30, bowl, [met, family]), /your sister/i, 'dialogue')
  uncertain(ask('Are they friends?', 30, bowl, [cue('Are we friends?', 15, 'she')]))
  known(ask('Are they friends?', 30, [...bowl, cue('They are old friends.', 29)]), /old friends/i)
})

test('cues ending after the playhead and invalid lines are never read, even on a rewind', () => {
  const future = {start: 21.5, end: 23, get text() { assert.fail('Read future text') }}
  const corrupt = {start: 4, end: 2, get text() { assert.fail('Read invalid text') }}
  for (const q of ['Did they meet before?', 'Why did he give her the bowl?', 'What happened first?']) {
    assert.doesNotThrow(() => ask(q, 22, [future, corrupt, ...bowl], [future, corrupt]))
  }
  const dialogue = [cue('We were friends.', 17, 'he')]
  known(ask('How do they know each other?', 22, bowl, dialogue), /friends/i, 'dialogue')
  uncertain(ask('How do they know each other?', 12, bowl, dialogue))
  uncertain(ask('What happened first?', 3, bowl))
})

test('search goals come from the same speaker up to the cutoff, without adopting a suggested name', async () => {
  const {readDialogue} = await import('./voice-dialogue.mjs')
  const spoken = readDialogue('bowl')
  for (const q of ['What was she looking for?', 'Who is she searching for?', 'Who is the girl trying to find?']) {
    uncertain(ask(q, 34.219, bowl, spoken))
    const partial = ask(q, 41.49, bowl, spoken)
    known(partial, /searching for someone/i, 'dialogue')
    assert.doesNotMatch(partial.reply, /dragon|kindred|dear/i)
    known(ask(q, 41.5, bowl, spoken), /dragon/i, 'dialogue')
    uncertain(ask(q.replace(/she|the girl/, 'he'), 41.5, bowl, spoken))
  }
  const altered = spoken.map(line => line.end === 41.5 ? {...line, speaker: 'he'} : line)
  assert.doesNotMatch(ask('What was she looking for?', 43, bowl, altered).reply, /dragon/i)
  const wish = ask('What do they want?', 12, telephone, readDialogue('telephone'))
  known(wish, /want to answer the phone/i, 'dialogue')
  assert.doesNotMatch(wish.reply, /\b(?:he|she)\b/i)
})

test('receiver and pickup questions quote the observed figure without confirming guesses about identity', () => {
  for (const q of ['Did he pick up the receiver?', 'Who lifted the telephone receiver?', 'What did the bald figure pick up?']) {
    uncertain(ask(q, 19.849, telephone))
    const answer = ask(q, 19.85, telephone)
    known(answer, /the bald figure lifts and holds out the telephone receiver/i)
    assert.doesNotMatch(answer.reply, /\byes\b|\bhe\b/i)
  }
  uncertain(ask('Did the woman in green pick up the receiver?', 21, telephone))
  uncertain(ask('Did he pick up the receiver?', 21, bowl))
})

test('unrelated uses of time and relationship words do not read out a movie action', () => {
  for (const q of ['What is the first prime number?', 'Which film should I watch first?', 'How do I share this with friends?',
    'What did I do before that?', 'What was I doing earlier?', 'What happened earlier in the news?']) {
    assert.equal(ask(q), null, q)
  }
  const premise = ask('Why did he give her poison?')
  uncertain(premise)
  assert.doesNotMatch(premise.reply, /bowl|takes/i)
  uncertain(ask('What happened before the man did something?', 27))
  assert.doesNotMatch(ask('What happened to her?', 27).reply, /he sits/i)
  known(ask('What did he do before that?', 19.82), /tips a ladle/i)
  known(ask('And before that?', 16.415), /crouches by the fire/i)
})

test('time questions preserve the requested detail or abstain instead of picking any older cue', () => {
  for (const question of ['What was in his hand earlier?', 'What color was the bowl before?',
    'What was he doing by the river earlier?', 'What did he do after tipping water into a bowl?',
    'What happened before she took the poisoned bowl?', 'Have we seen her before?']) {
    assert.notEqual(ask(question)?.outcome, 'answered', question)
  }
  known(ask('What was he doing by the fire earlier?'), /crouches by the fire/i)
  known(ask('What did the man do to the bowl?'), /ladle/i)
  known(ask('Which person took the bowl?'), /she takes the bowl/i)
  known(ask('What did he do with the bowl earlier?', 43), /ladle/i)
  known(ask('How did the bowl get to the woman?', 22), /offers it to her.*takes the bowl/i)
  uncertain(ask('How did the bowl get to the woman?', 20))
  uncertain(ask('How come he gave the girl the bowl?'))
  uncertain(ask('Are those two strangers?'))
  uncertain(ask('Do these two have any history together?'))
  uncertain(ask('Did they meet each other previously?'))
  known(ask('What was the first thing in the scene?'), /lowers his staff/i)
})

test('earliest repeated handoff and earlier meetings use the requested evidence type', () => {
  const exchanges = [cue('He gives her the book.', 5), cue('He gives her the cup.', 30)]
  known(ask('What did he give her first?', 40, exchanges), /the book/i)
  known(ask('What did he give her earlier?', 40, exchanges), /the cup/i)
  const family = [cue('I am your sister.', 12, 'she')]
  uncertain(ask('Have they met before?', 22, bowl, family))
  uncertain(ask('Are they friends?', 22, bowl, family))
  const speculative = [cue('We were friends in another life.', 14, 'she')]
  uncertain(ask('Are they married?', 22, bowl, speculative))
  const unrelated = [cue('We met before dawn.', 18, 'she')]
  uncertain(ask('Have they met before?', 22, bowl, unrelated))
})

test('place names need a unique completed location reference from the requested speaker',()=>{
 const text='What did the woman call this place?'
 const track=[cue('Welcome to the city of Ash.',3,'she'),cue('Welcome to the valley of Rain.',7,'she')]
 uncertain(ask(text,2.999,[],track))
 known(ask(text,3,[],track),/city of Ash/,'dialogue')
 uncertain(ask('What did the man call this place?',4,[],track))
 uncertain(ask(text,8,[],track))
 uncertain(ask(text,8,[],[cue('Are we going to the city of Ash?',4,'she')]))
})

test('present-tense requests for the next action respect the latest completed event',()=>{
 const text='What does the rabbit do after picking it up?'
 assert.equal(ask(text,15,meadow).outcome,'spoiler')
 known(ask(text,24,meadow),/mouth/)
 uncertain(ask('Who built the woman’s umbrella?',8,[cue('She closes her umbrella.',7)]))
})

test('a passing subject anchors a later event without guessing the object or action',()=>{
 const track=[cue('A bird flies past.',2),cue('The blue object breaks.',5)]
 const q='What happens to the blue thing after the bird goes by?'
 assert.equal(ask(q,4.999,track).outcome,'spoiler')
 known(ask(q,5,track),/breaks/)
 uncertain(ask(q.replace('blue','red'),5,track))
 uncertain(ask(q.replace('bird','plane'),5,track))
 uncertain(ask(q.replace('goes by','lands'),5,track))
})
