import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { asrReady, maxVoiceWavBytes, transcribe, warmAsr } from '../../voice-asr.mjs';

const samples = new URL('../../.local/voice-asr/samples/', import.meta.url);
const phrases = new Map([
  ['play', 'Play the telephone.'],
  ['pause', 'Pause the movie.'],
  ['ask', 'What just happened?'],
  ['rewind', 'Go back five seconds.'],
]);

function makeWav(samples = 16_000) {
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16_000, 24);
  wav.writeUInt32LE(32_000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  return wav;
}

const normalize = text => text.toLowerCase().replace(/[.?!]/g, '');
assert.ok(asrReady(), 'Run evaluation/voice/asr-setup.sh first.');

const invalid = { code: 'ASR_INVALID_AUDIO' };
const noSpeech = { code: 'ASR_NO_SPEECH' };
await assert.rejects(transcribe(Buffer.from('not a WAV')), invalid);
await assert.rejects(transcribe(Buffer.alloc(maxVoiceWavBytes + 1)), invalid);
await assert.rejects(transcribe(makeWav(16_000 * 12 + 1)), invalid);
await assert.rejects(transcribe(makeWav(16_000 * 12)), noSpeech);
await assert.rejects(transcribe(makeWav()), noSpeech);
const tooShort = makeWav(1600);
for (let i = 44; i < tooShort.length; i += 2) tooShort.writeInt16LE(i % 4 === 0 ? 5000 : -5000, i);
await assert.rejects(transcribe(tooShort), noSpeech);
const wrongRate = makeWav();
wrongRate.writeUInt32LE(24_000, 24);
await assert.rejects(transcribe(wrongRate), invalid);
const truncated = makeWav();
truncated.writeUInt32LE(truncated.length, 40);
await assert.rejects(transcribe(truncated), invalid);

const warmup = performance.now();
assert.ok(await warmAsr(), 'The local model and speech detector should initialize.');
const warmupMs = Math.round(performance.now() - warmup);
const measurements = [];
for (const voice of ['heart', 'michael']) {
  for (const [name, expected] of phrases) {
    const file = `${name}${voice === 'heart' ? '' : `-${voice}`}.wav`;
    const audio = await readFile(new URL(file, samples));
    const start = performance.now();
    const transcript = await transcribe(audio);
    assert.equal(normalize(transcript), normalize(expected));
    measurements.push({ file, transcript, milliseconds: Math.round(performance.now() - start) });
  }
}

const tone = makeWav();
for (let i = 0; i < 16_000; i++) tone.writeInt16LE(Math.round(5000 * Math.sin(i * Math.PI / 20)), 44 + i * 2);
await assert.rejects(transcribe(tone), noSpeech);

const audio = await readFile(new URL('ask.wav', samples));
await assert.rejects(transcribe(audio, { signal: AbortSignal.abort() }), { name: 'AbortError' });
const active = new AbortController();
const queued = new AbortController();
const requests = [
  assert.rejects(transcribe(audio, { signal: active.signal }), { name: 'AbortError' }),
  assert.rejects(transcribe(audio, { signal: queued.signal }), { name: 'AbortError' }),
  transcribe(audio),
  transcribe(audio),
  assert.rejects(transcribe(audio), { code: 'ASR_BUSY' }),
];
active.abort();
queued.abort();
const [, , first, second] = await Promise.all(requests);
assert.equal(normalize(first), normalize(phrases.get('ask')));
assert.equal(normalize(second), normalize(phrases.get('ask')));
console.log(JSON.stringify({ warmupMs, measurements }, null, 2));
