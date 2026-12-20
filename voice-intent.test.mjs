import test from 'node:test';
import assert from 'node:assert/strict';
import { interpret } from './public/voice-intent.js';
import { library } from './public/voice-library.js';

const items = [
  { id: 'fire', title: 'By the fire', aliases: ['fireside'] },
  { id: 'telephone', title: 'The telephone', aliases: ['phone call'] },
  { id: 'meadow', title: 'In the meadow', aliases: [] },
];
const options = { items, selected: 'fire' };
const check = (text, expected, opts = options) => assert.deepEqual(interpret(text, opts), expected, text);

test('selects catalog titles and aliases from complete polite requests', () => {
  for (const text of ['play the telephone', 'Please play telephone.', 'Could you please play the telephone for me?', 'I’d like to watch The Telephone, please!', 'start the movie called The telephone']) {
    check(text, { action: 'select', id: 'telephone', autoplay: true });
  }
  check('choose fireside', { action: 'select', id: 'fire', autoplay: false });
  check('open the film In the meadow', { action: 'select', id: 'meadow', autoplay: false });
  check('play phone call', { action: 'select', id: 'telephone', autoplay: true });
});

test('uses supplied titles rather than a hardcoded film list or fuzzy guesses', () => {
  const custom = { items: [{ id: 'a', title: 'Stop and Go', aliases: [] }, { id: 'b', title: "Don’t Look Up", aliases: [] }] };
  check('play Stop and Go', { action: 'select', id: 'a', autoplay: true }, custom);
  check('choose Don’t Look Up', { action: 'select', id: 'b', autoplay: false }, custom);
  for (const text of ['play the telephone', 'play stop go', 'choose the telephones']) check(text, { action: 'unknown' }, custom);
  check('play telephone', { action: 'unknown' }, { items: [...items, { id: 'other', title: 'Telephone', aliases: [] }] });
});

test('selects ordinals with stable catalog order and rejects missing entries', () => {
  for (const text of ['choose the second one', 'select second', 'pick the 2nd video', 'choose number two']) check(text, { action: 'select', id: 'telephone', autoplay: false });
  check('play the third one', { action: 'select', id: 'meadow', autoplay: true });
  for (const text of ['choose the fourth one', 'choose number zero', 'choose number 0', 'choose the last one']) check(text, { action: 'unknown' });
});

test('handles current-player controls and polite ASR forms', () => {
  for (const [action, phrases] of Object.entries({
    play: ['play', 'resume', 'continue', 'un pause', 'please start the movie', 'can you play it?', 'play that one'],
    pause: ['pause', 'paws', 'pause the video', 'could you pause playback please?', 'hold on'],
    stop: ['stop', 'stop the movie', 'please stop it'],
    restart: ['restart', 'start over', 'start again', 'play from the beginning', 'play the video from the start', 'go back to the beginning'],
    help: ['help', 'show me the commands', 'what can I say?', 'what can you do?'],
    cancel: ['cancel', 'cancel that', 'never mind', 'forget it'],
    clear: ['Clear context', 'Could you clear the conversation please?', 'Forget this conversation'],
  })) for (const phrase of phrases) check(phrase, { action });
  check('play that one', { action: 'unknown' }, { items });
});

test('opens device picker and lists the library', () => {
  for (const text of ['open a movie from my phone', 'open a movie', 'choose a video', 'choose a file', 'I want to select a movie', 'select a movie', 'upload a video', 'open the file picker', 'browse', 'play my movie', 'play my video']) check(text, { action: 'picker' });
  for (const text of ['show my movies', 'show me the movies', 'list available films', 'open the library', 'what movies do I have?']) check(text, { action: 'list' });
  const local = { items: [...items, { id: 'local', title: 'holiday.mp4', aliases: ['my movie', 'my video', 'local movie', 'local video'] }], selected: 'local' };
  for (const text of ['play my movie', 'play my video', 'play local video']) check(text, { action: 'select', id: 'local', autoplay: true }, local);
});

test('seeks by bounded relative seconds, including spoken numbers', () => {
  for (const [text, seconds] of [
    ['rewind', -10], ['go back', -10], ['skip backwards', -10], ['back up a bit', -10],
    ['fast forward', 10], ['skip ahead', 10], ['go forward a little', 10],
    ['rewind fifteen seconds', -15], ['go back twenty five seconds', -25], ['skip forward 30 seconds', 30],
    ['go back a minute', -60], ['fast forward two minutes', 120], ['skip ahead 999999 seconds', 600], ['rewind 9999 minutes', -600],
  ]) check(text, { action: 'seek', seconds });
  for (const text of ['rewind zero seconds', 'go back 0 seconds', 'skip ahead tomorrow', 'rewind -10 seconds', 'seek to 30 seconds']) check(text, { action: 'unknown' });
});

test('adjusts volume with bounded signed fractions and explicit mute state', () => {
  for (const text of ['volume up', 'turn the volume up', 'make it louder', 'increase the sound']) check(text, { action: 'volume', delta: 0.1 });
  for (const text of ['volume down', 'turn down the volume', 'quieter', 'make the audio softer', 'lower the volume']) check(text, { action: 'volume', delta: -0.1 });
  check('turn the volume down by twenty percent', { action: 'volume', delta: -0.2 });
  check('volume up 200 percent', { action: 'volume', delta: 1 });
  for (const text of ['mute', 'mute the audio', 'turn the sound off']) check(text, { action: 'mute', muted: true });
  for (const text of ['unmute', 'un mute', 'turn on the sound']) check(text, { action: 'mute', muted: false });
});

test('routes contextual film questions and description replay without taking control', () => {
  for (const text of ['what did he give her?', 'who just came in?', 'what happens next?', 'what happened?', 'what happened then?', 'what’s happening?', 'who’s that?', 'where did she go?', 'what is he holding?', 'why is the woman crying?', 'did he say stop?', 'what did the man say about play?', 'what didn’t she notice?', 'what happened and why?', 'replay the last description', 'play the previous audio description again', 'could you repeat that again please?', 'describe the scene']) {
    check(text, { action: 'question', text });
  }
});

test('normalizes a short spoken recap only when the entire phrase is unambiguous', () => {
  for (const text of ['Which just happened.', 'What’s just happened?', 'What has just happened?']) {
    check(text, {action: 'question', text: 'What just happened?'}, {items: library});
  }
  for (const text of ['Which just happened then play', 'Which just happened next?', 'Which one?']) {
    check(text, {action: 'unknown'}, {items: library});
  }
});

test('routes natural scene questions with the integrated public library', () => {
  for (const selected of [null, ...library.map(item => item.id)]) {
    for (const text of [
      'What just happened?', 'What do you see?', 'What happened?',
      'What just happened.', 'What’s going on?', 'What happens at the end?',
      'describe this scene', 'Who is on screen?', 'Could you tell me what just happened?',
      'What can you see?', 'What do you hear?',
    ]) check(text, { action: 'question', text }, { items: library, selected });
  }
});

test('routes scene QA types, description repetition, and future questions', () => {
  for (const text of [
    'What color is the bowl?', 'What colour is her coat?', 'How many people are there?',
    'What is in her hand?', 'What’s in his left hand?', 'Who is on screen?',
    'Are they indoors or outside?', 'Is it indoors?', 'Are they outside or inside?',
    'Repeat the last description', 'play the previous audio description again',
    'What will happen?', 'tell me the ending', 'Can you tell me the ending please?',
    'recap', 'summarize the story so far', 'catch me up', 'What have we seen?',
    'What has happened?', 'What did the narrator just say?', 'Repeat the last line',
    'Who gave her the bowl?', 'Where are we?', 'Describe what you can see',
  ]) check(text, { action: 'question', text }, { items: library, selected: 'bowl' });
  check('turn it down', { action: 'volume', delta: -0.1 }, { items: library });
  check('please turn it up', { action: 'volume', delta: 0.1 }, { items: library });
  check('list movies', { action: 'list' }, { items: library });
  for (const text of ['turn it down and stop', 'are they indoors or pause', 'is it indoors then play', 'tell me the ending and pause']) check(text, { action: 'unknown' }, { items: library });
});

test('rejects negated, compound, conflicting, ambiguous, or unrelated utterances', () => {
  for (const text of [
    'do not play', 'don’t pause', 'please don’t stop', 'can you not play?', 'never rewind',
    'play and pause', 'pause then rewind', 'play or stop', 'stop but play', 'play the telephone and rewind',
    'what happened and pause', 'what happened? Pause.', 'what did he say then stop', 'volume down -10 percent', 'play the unknown movie', 'choose something',
    'I like to play tennis', 'the word pause is interesting', 'I said stop yesterday', 'playful conversation',
    'what time is it?', 'what is the weather?', 'who is the president?', 'how do I cook rice?', 'recap my meeting', 'summarize the weather',
    'would you stop by the shop?', 'play the telephone maybe', 'pause maybe', 'pause. play.', '', '   ',
  ]) check(text, { action: 'unknown' });
});

test('is pure and tolerates missing or malformed input', () => {
  const before = JSON.stringify(options);
  for (const text of [undefined, null, 123, {}, [], 'x'.repeat(1001)]) check(text, { action: 'unknown' });
  assert.deepEqual(interpret('pause'), { action: 'pause' });
  check('choose the first one', { action: 'unknown' }, { items: null });
  check('play telephone', { action: 'unknown' }, { items: [null, { id: 'x', title: null, aliases: null }] });
  assert.equal(JSON.stringify(options), before);
});

test('only a complete instruction can revoke movie descriptions or all movie sharing', () => {
  const local = { selected: 'local' };
  for (const text of [
    'Stop descriptions', 'Turn off audio description', 'Switch the audio descriptions off.',
    'Please stop the narration.', 'Stop describing my movie', 'Disable audio descriptions',
    'Could you please switch off narration for me?', 'Unspoiled, stop descriptions now.'
  ]) check(text, {action: 'stop_descriptions'},local);
  for (const text of [
    'Stop uploading my movie', 'Stop sending my movie', 'Stop uploading this video.',
    'Please stop sharing my film.', 'Cancel the movie upload', 'Stop the upload',
    'Do not upload my video', 'Don’t send my movie', 'Stop sending parts of my movie.',
    'Hey Unspoiled, please stop uploading my file.'
  ]) check(text, {action: 'stop_descriptions', stopSharing:true},local);
  for (const text of ['Stop my movie', 'stop movie', 'stop playing this film'])
    check(text, {action:'stop'},local);
  for (const text of [
    'Why did she stop describing my movie?', 'Did he say stop descriptions?',
    'How do I stop descriptions?', 'Can I stop uploading my movie?',
    'Stop waiting for descriptions', 'Do not stop sending my movie', 'Never turn off narration',
    'Stop descriptions and show the ending', 'Stop uploading my movie and play',
    'Tell me what happens when I stop descriptions', 'Stop uploads on YouTube',
    'Start descriptions', 'Turn on audio description', 'Begin uploading my movie'
  ]) assert.ok(!['stop','stop_descriptions'].includes(interpret(text,local).action),text);
});
