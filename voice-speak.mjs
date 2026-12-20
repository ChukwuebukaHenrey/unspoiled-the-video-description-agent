import {spawn} from 'node:child_process'
import {accessSync, constants} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const voiceDir = join(root, '.local', 'voicesample')
const helper = join(root, 'voice-speak.py')
const dependencies = join(root, '.deps')
const assets = ['model_quantized.onnx', 'vocab.json', 'af_heart.bin']
  .map(file => join(voiceDir, file))
const maxWaveBytes = 44 + 30 * 24000 * 2
const requestTimeout = 20_000
const idleTimeout = 60_000
const requests = []
let worker

export function canSpeak() {
  try {
    for (const path of [helper, ...assets]) accessSync(path, constants.R_OK)
    return true
  } catch {
    return false
  }
}

function setReferenced(child, referenced) {
  const method = referenced ? 'ref' : 'unref'
  child[method]()
  child.stdin[method]?.()
  child.stdout[method]?.()
}

function failWorker(instance, error) {
  if (instance.stopping) return
  instance.stopping = true
  clearTimeout(instance.idleTimer)
  if (instance.request) {
    instance.request.reject(error)
    instance.request = null
  }
  instance.child.kill('SIGKILL')
}

function validWave(audio) {
  return audio.length > 44 && audio.length % 2 === 0
    && audio.toString('ascii', 0, 4) === 'RIFF'
    && audio.readUInt32LE(4) === audio.length - 8
    && audio.toString('ascii', 8, 16) === 'WAVEfmt '
    && audio.readUInt32LE(16) === 16
    && audio.readUInt16LE(20) === 1
    && audio.readUInt16LE(22) === 1
    && audio.readUInt32LE(24) === 24000
    && audio.readUInt16LE(34) === 16
    && audio.toString('ascii', 36, 40) === 'data'
    && audio.readUInt32LE(40) === audio.length - 44
}

function receive(instance, chunk) {
  if (instance.stopping) return
  const request = instance.request
  const invalid = () => failWorker(instance, new Error('Invalid spoken reply'))
  if (!request) return invalid()

  if (!request.audio) {
    const copied = chunk.copy(request.header, request.headerSize)
    request.headerSize += copied
    if (request.headerSize < 4) return
    chunk = chunk.subarray(copied)
    const size = request.header.readUInt32BE()
    if (size === 0 && !chunk.length) {
      instance.request = null
      request.reject(new Error('Could not synthesize spoken reply'))
      return dispatch()
    }
    if (size <= 44 || size > maxWaveBytes) return invalid()
    request.audio = Buffer.allocUnsafe(size)
  }

  if (chunk.length > request.audio.length - request.offset) return invalid()
  request.offset += chunk.copy(request.audio, request.offset)
  if (request.offset !== request.audio.length) return
  if (!validWave(request.audio)) return invalid()
  instance.request = null
  request.resolve(request.audio)
  dispatch()
}

function startWorker() {
  const child = spawn('python3', ['-B', helper, String(process.pid)], {
    cwd: root,
    env: {PATH: process.env.PATH, PYTHONPATH: dependencies, OPENBLAS_NUM_THREADS: '1'},
    stdio: ['pipe', 'pipe', 'ignore']
  })
  const instance = {child, request: null, stopping: false, idleTimer: null}
  const failed = () => failWorker(instance, new Error('Speech unavailable'))
  const onExit = () => {
    setReferenced(child, true)
    child.stdin.end()
  }
  child.stdout.on('data', chunk => receive(instance, chunk))
  child.stdout.on('error', failed)
  child.stdin.on('error', failed)
  child.on('error', failed)
  process.once('beforeExit', onExit)
  child.once('close', () => {
    process.removeListener('beforeExit', onExit)
    clearTimeout(instance.idleTimer)
    instance.request?.reject(new Error('Speech unavailable'))
    worker = undefined
    dispatch()
  })
  return instance
}

function dispatch() {
  if (worker?.request || worker?.stopping) return
  if (!requests.length) {
    if (!worker) return
    const instance = worker
    clearTimeout(instance.idleTimer)
    instance.idleTimer = setTimeout(() => failWorker(instance), idleTimeout).unref()
    setReferenced(instance.child, false)
    return
  }
  worker ??= startWorker()
  clearTimeout(worker.idleTimer)
  setReferenced(worker.child, true)
  const request = requests.shift()
  worker.request = request
  worker.child.stdin.write(JSON.stringify(request.text) + '\n')
}

export function warmSpeech() {
  if (!worker && canSpeak()) worker = startWorker()
  dispatch()
}

export async function speakReply(text, {signal} = {}) {
  signal?.throwIfAborted()
  if (typeof text !== 'string' || text.length > 360 || !text.trim()
      || /[\x00-\x1f\x7f<>[\]]/.test(text)) throw new TypeError('Invalid spoken reply text')
  if (!canSpeak()) throw new Error('Speech unavailable')
  if (requests.length + Number(Boolean(worker?.request)) >= 3) throw new Error('Speech busy')

  return new Promise((resolve, reject) => {
    const request = {
      text: text.trim(),
      header: Buffer.alloc(4),
      headerSize: 0,
      audio: null,
      offset: 0,
      resolve: audio => {cleanup(); resolve(audio)},
      reject: error => {cleanup(); reject(error)}
    }
    function cancel(error) {
      if (worker?.request === request) {
        failWorker(worker, error)
      } else {
        const index = requests.indexOf(request)
        if (index !== -1) requests.splice(index, 1)
        request.reject(error)
      }
    }
    const onAbort = () => cancel(signal.reason)
    const timer = setTimeout(() => {
      cancel(new DOMException('Spoken reply timed out', 'TimeoutError'))
    }, requestTimeout)
    function cleanup() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
    signal?.addEventListener('abort', onAbort, {once: true})
    requests.push(request)
    dispatch()
  })
}
