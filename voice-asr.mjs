import { spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const runtime = fileURLToPath(new URL('.local/voice-asr/', import.meta.url));
const workerScript = fileURLToPath(new URL('voice-asr.py', import.meta.url));
const packages = join(runtime, 'packages');
const model = join(runtime, 'base.en');
const requiredFiles = [
  workerScript,
  join(packages, 'faster_whisper', '__init__.py'),
  ...['config.json', 'tokenizer.json', 'vocabulary.txt', 'model.bin'].map(file => join(model, file)),
];
const bytesPerSecond = 32_000;
export const maxVoiceWavBytes = 12 * bytesPerSecond + 4096;
const maxPending = 3;
const timeoutMs = 20_000;
const idleMs = 120_000;
const pending = [];
let worker;

function asrError(code, message) {
  return Object.assign(new Error(message), { code });
}

export function asrReady() {
  try {
    for (const file of requiredFiles) accessSync(file, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function wavPcm(wav) {
  const invalid = () => asrError('ASR_INVALID_AUDIO', 'Expected a 16 kHz mono PCM16 WAV of at most 12 seconds.');
  if (!Buffer.isBuffer(wav) || wav.length < 44 || wav.length > maxVoiceWavBytes
      || wav.toString('latin1', 0, 4) !== 'RIFF' || wav.toString('latin1', 8, 12) !== 'WAVE'
      || wav.readUInt32LE(4) !== wav.length - 8) throw invalid();

  let format;
  let pcm;
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const kind = wav.toString('latin1', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    const end = start + size;
    offset = end + (size % 2);
    if (offset > wav.length) throw invalid();
    if (kind === 'fmt ') {
      if (format || (size !== 16 && (size !== 18 || wav.readUInt16LE(start + 16) !== 0))
          || wav.readUInt16LE(start) !== 1 || wav.readUInt16LE(start + 2) !== 1
          || wav.readUInt32LE(start + 4) !== 16_000 || wav.readUInt32LE(start + 8) !== bytesPerSecond
          || wav.readUInt16LE(start + 12) !== 2 || wav.readUInt16LE(start + 14) !== 16) throw invalid();
      format = true;
    } else if (kind === 'data') {
      if (!format || pcm || size % 2 || size > 12 * bytesPerSecond) throw invalid();
      pcm = wav.subarray(start, end);
    }
  }
  if (!pcm || offset !== wav.length) throw invalid();
  if (pcm.length < bytesPerSecond / 4 || !hasSignal(pcm)) {
    throw asrError('ASR_NO_SPEECH', 'No intelligible speech was captured.');
  }
  return pcm;
}

function hasSignal(pcm) {
  // Look for several 20 ms windows above the noise floor after removing DC offset.
  const samplesPerWindow = 320;
  const bytesPerWindow = samplesPerWindow * 2;
  let activeWindows = 0;
  for (let start = 0; start + bytesPerWindow <= pcm.length; start += bytesPerWindow) {
    let sum = 0;
    let squared = 0;
    for (let offset = start; offset < start + bytesPerWindow; offset += 2) {
      const sample = pcm.readInt16LE(offset);
      sum += sample;
      squared += sample * sample;
    }
    const variance = squared / samplesPerWindow - (sum / samplesPerWindow) ** 2;
    if (variance > 60 ** 2 && ++activeWindows >= 3) return true;
  }
  return false;
}

function refWorker(instance, ref) {
  const method = ref ? 'ref' : 'unref';
  for (const handle of [instance.child, instance.child.stdin, instance.child.stdout]) handle[method]();
}

function unavailable() {
  return asrError('ASR_UNAVAILABLE', 'Local speech recognition is unavailable.');
}

function stopWorker(instance, error) {
  if (instance.stopping) return;
  instance.stopping = true;
  clearTimeout(instance.idleTimer);
  instance.job?.finish(error);
  instance.job = undefined;
  instance.child.kill('SIGKILL');
}

function startWorker() {
  const child = spawn('python3', ['-B', '-u', workerScript, model], {
    env: {
      PATH: process.env.PATH,
      PYTHONPATH: packages,
      PYTHONNOUSERSITE: '1',
      HF_HUB_OFFLINE: '1',
      HF_HUB_DISABLE_TELEMETRY: '1',
      OPENBLAS_NUM_THREADS: '1',
    },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  let finishStartup;
  const ready = new Promise(resolve => { finishStartup = resolve; });
  const instance = { child, ready };
  const startupTimer = setTimeout(() => stopWorker(instance, unavailable()), timeoutMs).unref();
  child.on('error', () => stopWorker(instance, unavailable()));
  child.stdin.on('error', () => stopWorker(instance, unavailable()));
  child.stdout.on('error', () => stopWorker(instance, unavailable()));
  child.once('close', () => {
    clearTimeout(startupTimer);
    clearTimeout(instance.idleTimer);
    finishStartup(false);
    instance.job?.finish(unavailable());
    worker = undefined;
    dispatch();
  });

  const output = createInterface({ input: child.stdout });
  output.on('error', () => stopWorker(instance, unavailable()));
  output.on('line', line => {
    if (instance.stopping) return;
    let transcript;
    try {
      transcript = JSON.parse(line);
    } catch {
      stopWorker(instance, unavailable());
      return;
    }
    if (transcript === null && !instance.started) {
      clearTimeout(startupTimer);
      instance.started = true;
      finishStartup(true);
      dispatch();
      return;
    }
    if (typeof transcript !== 'string' || !instance.job) {
      stopWorker(instance, unavailable());
      return;
    }
    const job = instance.job;
    instance.job = undefined;
    if (transcript) job.finish(null, transcript);
    else job.finish(asrError('ASR_NO_SPEECH', 'No intelligible speech was captured.'));
    dispatch();
  });
  return instance;
}

function dispatch() {
  if (worker?.job || worker?.stopping) return;
  if (!pending.length) {
    if (worker?.started) {
      const instance = worker;
      clearTimeout(instance.idleTimer);
      instance.idleTimer = setTimeout(() => stopWorker(instance, unavailable()), idleMs).unref();
      refWorker(instance, false);
    }
    return;
  }
  worker ??= startWorker();
  clearTimeout(worker.idleTimer);
  refWorker(worker, true);
  worker.job = pending.shift();
  worker.child.stdin.write(worker.job.audio + '\n');
  worker.job.audio = undefined;
}

export async function warmAsr() {
  if (!asrReady()) return false;
  worker ??= startWorker();
  dispatch();
  return !worker.stopping && worker.ready;
}

export async function transcribe(wavBuffer, { signal } = {}) {
  signal?.throwIfAborted();
  const pcm = wavPcm(wavBuffer);
  if (!asrReady()) throw unavailable();
  if (pending.length >= maxPending) throw asrError('ASR_BUSY', 'Speech recognition is busy. Please try again.');

  return new Promise((resolve, reject) => {
    const removePending = () => {
      const index = pending.indexOf(job);
      if (index !== -1) pending.splice(index, 1);
    };
    const abort = () => {
      signal.removeEventListener('abort', abort);
      if (worker?.job !== job) {
        removePending();
        job.cleanUp();
      }
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      const error = asrError('ASR_TIMEOUT', 'Local speech recognition timed out.');
      if (worker?.job === job) stopWorker(worker, error);
      else {
        removePending();
        job.finish(error);
      }
    }, timeoutMs);
    const job = {
      audio: pcm.toString('base64'),
      cleanUp() {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
      },
      finish(error, transcript) {
        job.cleanUp();
        if (error) reject(error);
        else resolve(transcript);
      },
    };
    signal?.addEventListener('abort', abort, { once: true });
    pending.push(job);
    dispatch();
  });
}
