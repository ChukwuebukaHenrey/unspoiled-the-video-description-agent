// Run after the browser and language tests. The SDK flush is asynchronous.
// Read trace IDs from the test logs and compare ALL emitted span envelopes to
// the transport receipts. Never echo the bodies of traces or test requests.
import {createReadStream, readFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'

const reports = process.argv.slice(2)
assert.ok(reports.length, 'Provide a replay, browser or grounding log')
const rows = new Map()
for (const path of reports) {
  const traceIds = new Set(readFileSync(path, 'utf8').match(/\b[0-9a-f]{32}\b/g))
  assert.ok(traceIds.size, 'Missing trace IDs in ' + path)
  for (const id of traceIds) rows.set(id, {spans: 0, envelopes: 0, received: 0, names: new Set()})
}
const records = path => createInterface({input: createReadStream(path), crlfDelay: Infinity})
for await (const line of records('.local/traces.jsonl')) {
  const ids = new Set()
  for (const [header, body] of JSON.parse(line)[1]) {
    if (header.type !== 'span') continue
    for (const span of body.items ?? [body]) {
      const row = rows.get(span.trace_id)
      if (!row) continue
      ids.add(span.trace_id)
      row.spans++
      row.names.add(span.name)
      // Check the actual instrumented payloads, not HTTP responses to the client.
      const serialized = JSON.stringify(span)
      const marker = /What did he give|What did she say|Why\?|the kettle is ready|Wait outside|adaptive-heart\.mp4|traveling alone|data:image\/|She takes the bowl|What is the weather in Lagos|What is on his mind|private-movie-2918/i
      assert.ok(!marker.test(serialized), 'Private test marker in ' + span.trace_id)
      for (const key of Object.keys(span.attributes ?? {})) {
        assert.ok(!/^(?:voice\.(?:question|context|transcript|reply|image|audio|filename|ticket)|gen_ai\.(?:prompt|completion|input\.messages|output\.messages))$/.test(key), 'Unexpected raw field in ' + span.trace_id)
      }
    }
  }
  for (const id of ids) rows.get(id).envelopes++
}
for await (const line of records('.local/transport.jsonl')) {
  const {trace, status} = JSON.parse(line)
  if (rows.has(trace) && status >= 200 && status < 300) rows.get(trace).received++
}
let envelopes = 0, spans = 0, microphone = 0, models = 0
for (const [id, row] of rows) {
  assert.ok(row.spans > 0 && row.names.has('invoke_agent Unspoiled Voice'), 'Missing agent root for ' + id)
  assert.equal(row.received, row.envelopes, 'Unconfirmed transport for ' + id)
  envelopes += row.envelopes
  spans += row.spans
  if ([...row.names].some(name => /transcribe/i.test(name))) microphone++
  if ([...row.names].some(name => /^chat /i.test(name))) models++
}
console.log(JSON.stringify({traces: rows.size, envelopes, spans, microphone, models}))
