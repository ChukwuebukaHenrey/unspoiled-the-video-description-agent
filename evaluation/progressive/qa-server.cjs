// Deterministic transport only. The application handles the File, media clock,
// seeking, Web Audio decode/playback, controls and cancellation without stubs.
const { execFileSync } = require('node:child_process')
const { randomBytes } = require('node:crypto')
const id = () => randomBytes(16).toString('hex')

const wav = execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi',
  '-i', 'sine=frequency=440:duration=4:sample_rate=16000', '-f', 'wav', 'pipe:1']).toString('base64')

function cue(start) {
  return {id:id().slice(0, 16), start, end:start + 4, audio:wav, text:'QA audio fixture'}
}

function transport() {
  const sessions = []
  let pending
  const control = {
    sessions,
    delayStart() {
      pending = Promise.withResolvers()
      return pending.resolve
    },
    async handle(route) {
      const req = route.request()
      const method = new URL(req.url()).pathname.split('/').pop()
      const reply = (json, status=200) => route.fulfill({status, json})
      if (method === 'data') return reply({})
      const data = req.postDataJSON()
      if (method === 'start') {
        if (control.fail) return reply({error:'unavailable'}, 503)
        const session = {
          id:id(), trace:id(), start:data, polls:[], lines:[], reads:0, request:id(),
          through:0, stopped:0, releaseRead:Promise.withResolvers()
        }
        sessions.push(session)
        if (pending) { await pending.promise; pending = undefined }
        return reply({id:session.id, trace:session.trace}, 201)
      }
      const current = sessions.find(s => s.id === data.id)
      if (!current) return reply({error:'unknown session'}, 404)
      if (method === 'read') {
        // Leave a real pending read until after cancellation, then ask for
        // a different block. There must never be a second /data request.
        if (current.reads >= 2) return reply({error:'session ended'}, 410)
        const start = current.reads++ === 0 ? 0 : 128
        if (start) await current.releaseRead.promise
        return reply({request:current.request, start, end:start + 128})
      }
      if (method === 'status') {
        current.polls.push(data)
        const {through, lines, trace} = current
        const state = through >= current.start.duration ? 'ended'
          : through - data.time >= 16 ? 'ready' : 'processing'
        return reply({
          state, trace, through, from:0,
          windows:through ? 1 : 0, skips:0, duration:current.start.duration,
          lines:lines.filter(line => !data.known?.includes(line.id))
        })
      }
      if (method === 'stop') { current.stopped++; return reply({}) }
      return reply({error:'unhandled endpoint'}, 404)
    },
    dispose() {
      pending?.resolve()
      for (const session of sessions) session.releaseRead.resolve()
    }
  }
  return control
}

module.exports = {transport, cue}
