import fs from 'node:fs'
import assert from 'node:assert/strict'
const runs=process.argv.slice(2).flatMap(file=>JSON.parse(fs.readFileSync(file,'utf8')).filter(r=>r.case>0))
const expected=new Map(runs.map(r=>[r.trace,r]))
assert.equal(expected.size,runs.length)
const data=fs.readFileSync('.local/traces.jsonl','utf8').trim()
const traces=Map.groupBy(data.split('\n').flatMap(line=>JSON.parse(line)[1].flatMap(([,payload])=>payload.items)),s=>s.trace_id)
if(process.argv.length>2){
 assert.ok(runs.length,'No scored runs')
 for(const id of traces.keys())if(!expected.has(id))traces.delete(id)
 assert.equal(traces.size,runs.length,'Missing traces')
}
assert(!/data:image|input_messages|output_messages|\.wav|\.mp4|Peter Joshua|grey-haired|looks down/i.test(data))
for(const [id,spans] of traces){
 const roots=spans.filter(s=>s.is_segment)
 assert.equal(roots.length,1,id)
 if(expected.has(id)){
  const row=expected.get(id)
  const root=roots[0]
  assert.equal(root.name,'invoke_agent Narration reviewer')
  for(const key of ['proposed','action','overridden','steps']){
   assert.equal(root.attributes['review.'+key].value,key==='steps'?row.steps.join(','):row[key],id)
  }
  const tools=spans.filter(s=>s.name.startsWith('execute_tool ')).map(s=>s.attributes['gen_ai.tool.name'].value)
  assert.deepEqual(tools.sort(),[...row.steps,'safety_check'].sort())
  const chats=spans.filter(s=>s.name.startsWith('chat '))
  const timedOut=chats.filter(s=>s.attributes['review.timeout']?.value)
  assert.equal(timedOut.length,row.calls.filter(c=>c.timeout).length,id)
  if(timedOut.length){
   assert.equal(root.attributes['review.timeout'].value,true,id)
   assert.equal(row.action,'HOLD',id)
  }
  const counts=chats.filter(s=>!timedOut.includes(s)).map(({attributes:a})=>[a['review.stage'].value,a['gen_ai.usage.input_tokens'].value,a['gen_ai.usage.output_tokens'].value])
  assert.deepEqual(counts.sort(),row.calls.filter(c=>!c.timeout).map(c=>[c.stage,c.usage.prompt_tokens,c.usage.completion_tokens]).sort(),id)
 }
 const byId=new Map(spans.map(s=>[s.span_id,s]))
 assert.equal(byId.size,spans.length,id)
 for(const s of spans){
  if(!s.is_segment){
   const parent=byId.get(s.parent_span_id)
   assert.ok(parent,id)
   if(parent!==roots[0]){
    assert.match(s.name,/^chat /)
    assert.match(parent.name,/^execute_tool (motion|detail|wide|second_opinion)$/)
    assert.equal(parent.parent_span_id,roots[0].span_id)
   }
  }
  if(s.name.startsWith('chat ')&&s.attributes['gen_ai.usage.input_tokens']){
    assert(s.attributes['gen_ai.usage.output_tokens'].value>0)
  }
 }
}
console.log(traces.size,'local traces checked for parentage and known content markers')
