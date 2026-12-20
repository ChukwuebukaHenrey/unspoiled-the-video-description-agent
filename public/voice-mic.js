const targetRate = 16000
const setupTimeout = 12000
const noSpeechTimeout = 4500
const captureTimeout = 10500
const processorName = 'unspoiled-voice-input'

// The same URL is loaded in the AudioWorklet, whose global has no DOM.
if (typeof globalThis.registerProcessor === 'function') {
 class VoiceInput extends AudioWorkletProcessor {
  buffer = new Float32Array(1024)
  length = 0

  process(inputs) {
   const channel = inputs[0]?.[0]
   if (!channel) return true
   for (const sample of channel) {
    this.buffer[this.length++] = sample
    if (this.length === this.buffer.length) {
     this.port.postMessage(this.buffer, [this.buffer.buffer])
     this.buffer = new Float32Array(1024)
     this.length = 0
    }
   }
   return true
  }
 }
 globalThis.registerProcessor(processorName, VoiceInput)
}

function namedError(name, message) {
 return Object.assign(new Error(message), {name})
}

function wav(chunks, length, rate) {
 const input = new Float32Array(length)
 let offset = 0
 for (const chunk of chunks) {
  input.set(chunk, offset)
  offset += chunk.length
 }
 const step = rate / targetRate
 const count = Math.floor(length / step)
 const data = new DataView(new ArrayBuffer(44 + count * 2))
 const writeTag = (position, tag) => {
  for (let i = 0; i < tag.length; i++) data.setUint8(position + i, tag.charCodeAt(i))
 }
 writeTag(0, 'RIFF')
 data.setUint32(4, 36 + count * 2, true)
 writeTag(8, 'WAVE')
 writeTag(12, 'fmt ')
 data.setUint32(16, 16, true)
 data.setUint16(20, 1, true)
 data.setUint16(22, 1, true)
 data.setUint32(24, targetRate, true)
 data.setUint32(28, targetRate * 2, true)
 data.setUint16(32, 2, true)
 data.setUint16(34, 16, true)
 writeTag(36, 'data')
 data.setUint32(40, count * 2, true)
 for (let i = 0; i < count; i++) {
  const from = i * step
  let sample = 0
  if (step >= 1) {
   // Average each output sample's interval to attenuate frequencies above its band.
   const to = Math.min((i + 1) * step, length)
   for (let j = Math.floor(from); j < to; j++) {
    sample += input[j] * (Math.min(j + 1, to) - Math.max(j, from))
   }
   sample /= step
  } else {
   const a = Math.floor(from)
   sample = input[a] + (input[Math.min(a + 1, length - 1)] - input[a]) * (from - a)
  }
  const clamped = Math.max(-1, Math.min(1, sample))
  data.setInt16(44 + i * 2, clamped * (clamped < 0 ? 32768 : 32767), true)
 }
 return new Blob([data.buffer], {type: 'audio/wav'})
}

// Call directly from the listening button's click handler to unlock Web Audio on mobile.
export function startMic({onReady, onLevel} = {}) {
 let resolveResult, rejectResult
 const result = new Promise((resolve, reject) => {
  resolveResult = resolve
  rejectResult = reject
 })
 let context, stream, source, worklet, script, gain
 let setupTimer, noSpeechTimer, captureTimer
 let ended = false
 let chunks = []
 let length = 0
 let recorded = 0
 let consecutiveVoice = 0
 let quiet = 0
 let noise = 0.002
 let heardSpeech = false

 function finish(error) {
  if (ended) return
  ended = true
  clearTimeout(setupTimer)
  clearTimeout(noSpeechTimer)
  clearTimeout(captureTimer)
  globalThis.removeEventListener('pagehide', cancel)
  for (const track of stream?.getTracks() ?? []) {
   track.removeEventListener('ended', trackEnded)
   track.stop()
  }
  if (worklet) {
   worklet.port.onmessage = null
   worklet.port.close()
   worklet.removeEventListener('processorerror', trackEnded)
  }
  if (script) script.onaudioprocess = null
  source?.disconnect()
  worklet?.disconnect()
  script?.disconnect()
  gain?.disconnect()
  if (context && context.state !== 'closed') context.close().catch(() => {})
  try {
   if (error) rejectResult(error)
   else resolveResult(wav(chunks, length, context.sampleRate))
  } catch (encodingError) {
   rejectResult(encodingError)
  } finally {
   chunks = []
   context = stream = source = worklet = script = gain = null
  }
 }

 function noSpeech() {
  finish(namedError('NoSpeechError', 'No speech was detected.'))
 }

 function stop() {
  if (heardSpeech) finish()
  else noSpeech()
 }

 function cancel() {
  finish(namedError('AbortError', 'Listening was canceled.'))
 }

 function trackEnded() {
  finish(namedError('NotReadableError', 'The microphone stopped working.'))
 }

 function receive(samples) {
  if (ended) return
  const rate = context.sampleRate
  const limit = Math.floor(rate * captureTimeout / 1000)
  samples = samples.subarray(0, limit - recorded)
  if (!samples.length) return
  recorded += samples.length
  let power = 0
  for (const sample of samples) power += sample * sample
  const rms = Math.sqrt(power / samples.length)
  const voiced = rms >= Math.max(0.006, Math.min(0.022, noise * 3))
  chunks.push(samples)
  length += samples.length
  if (!heardSpeech) {
   if (!voiced) noise = 0.95 * noise + 0.05 * rms
   consecutiveVoice = voiced ? consecutiveVoice + samples.length : Math.max(0, consecutiveVoice - samples.length)
   const preRoll = rate * 0.4
   while (length - chunks[0].length >= preRoll) length -= chunks.shift().length
   if (consecutiveVoice >= rate * 0.06) {
    heardSpeech = true
    clearTimeout(noSpeechTimer)
   }
  }
  quiet = voiced ? 0 : quiet + samples.length
  if (recorded >= limit || (heardSpeech && quiet >= rate * 0.8)) stop()
  else onLevel?.(Math.min(1, rms * 8))
 }

 async function connect() {
  const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext
  if (!AudioContext || !navigator.mediaDevices?.getUserMedia) {
   throw namedError('NotSupportedError', 'Microphone input is unavailable in this browser or connection.')
  }
  context = new AudioContext()
  // Both calls start before yielding. Safari and Chromium may require the click's activation.
  const microphone = navigator.mediaDevices.getUserMedia({
   audio: {channelCount: {ideal: 1}, echoCancellation: true, noiseSuppression: true, autoGainControl: true},
  }).then(input => {
   if (ended) {
    for (const track of input.getTracks()) track.stop()
    return
   }
   stream = input
   for (const track of stream.getTracks()) track.addEventListener('ended', trackEnded)
  })
  await Promise.all([microphone, context.resume()])
  if (ended) return
  if (!stream.getAudioTracks().some(track => track.readyState === 'live')) {
   return trackEnded()
  }
  source = context.createMediaStreamSource(stream)
  gain = context.createGain()
  gain.gain.value = 0
  if (context.audioWorklet && typeof globalThis.AudioWorkletNode === 'function') {
   try {
    await context.audioWorklet.addModule(import.meta.url)
    if (ended) return
    worklet = new AudioWorkletNode(context, processorName, {channelCount: 1, channelCountMode: 'explicit'})
    worklet.port.onmessage = event => receive(event.data)
    worklet.addEventListener('processorerror', trackEnded)
   } catch {
    // Older WebKit and pages without an available worklet can capture through Web Audio.
    if (ended) return
   }
  }
  if (!worklet) {
   if (!context.createScriptProcessor) throw namedError('NotSupportedError', 'Audio capture is unavailable.')
   script = context.createScriptProcessor(1024, 1, 1)
   script.onaudioprocess = event => receive(event.inputBuffer.getChannelData(0).slice())
  }
  const processor = worklet || script
  source.connect(processor)
  processor.connect(gain)
  gain.connect(context.destination)
  clearTimeout(setupTimer)
  noSpeechTimer = setTimeout(noSpeech, noSpeechTimeout)
  captureTimer = setTimeout(stop, captureTimeout)
  onReady?.()
 }

 globalThis.addEventListener('pagehide', cancel)
 setupTimer = setTimeout(() => finish(namedError('TimeoutError', 'The microphone took too long to start.')), setupTimeout)
 connect().catch(finish)
 return {result, stop, cancel}
}
