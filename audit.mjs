import fs from 'node:fs'
import assert from 'node:assert/strict'
const data=fs.readFileSync('.local/traces.jsonl','utf8').trim()
const traces=Map.groupBy(data.split('\n').flatMap(line=>JSON.parse(line)[1].flatMap(([,payload])=>payload.items)),s=>s.trace_id)
assert(!/data:image|input_messages|output_messages|\.wav|\.mp4|Peter Joshua|grey-haired|looks down/i.test(data))
for(const [id,spans] of traces){
 const roots=spans.filter(s=>s.is_segment)
 assert.equal(roots.length,1,id)
 for(const s of spans){
  if(!s.is_segment)assert.equal(s.parent_span_id,roots[0].span_id)
  if(s.name.startsWith('chat ')&&s.attributes['gen_ai.usage.input_tokens']){
    assert(s.attributes['gen_ai.usage.output_tokens'].value>0)
  }
 }
}
console.log(traces.size,'local traces checked for parentage and known content markers')
