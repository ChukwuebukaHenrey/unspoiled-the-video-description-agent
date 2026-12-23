// Run against a local copy only. Replays the five published, typed questions.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const base = new URL(process.env.APP_URL || 'http://127.0.0.1:4317')
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Use a local server')
const cases = JSON.parse(await readFile(new URL('./scene-check.json', import.meta.url), 'utf8'))
for (const { time, text, reply, source, outcome } of cases) {
  const response = await fetch(new URL('/voice/turn', base), {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item: 'bowl', time, text, spoken: false }),
    signal: AbortSignal.timeout(10000)
  })
  assert.equal(response.status, 200, text)
  const result = await response.json()
  assert.deepEqual({ reply: result.reply, source: result.source, outcome: result.outcome },
    { reply, source, outcome }, `At ${time}s, ${text}`)
  console.log(`${time}s · ${text} → ${result.reply}`)
}
