// Score the two stages independently. Missing or deferred decisions are
// displayed separately, never treated as either a hit or an automatic pass.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import cases from './cases.json' with {type:'json'}
const [log,output,swap]=process.argv.slice(2)
const read=path=>fs.readFileSync(path,'utf8').trim().split('\n').map(JSON.parse)
const records=read(log)
const label={supported:'KEEP',conflict:'REWRITE',uncertain:'HOLD'}
const tasks=cases.concat([['C0',null,'REDACT','guard'],['C1',null,'SHORTEN','guard']])
if(swap){
 const extra=read(swap)
 assert.ok(extra.every(r=>r.index===0))
 records.push(...extra.map(r=>({...r,index:tasks.length})))
 tasks.push(['C1','She crouches by the fire.','conflict','actor'])
}
assert.ok(records.every(r=>tasks[r.index]?.[0]===r.id&&!r.error),'Unknown case or failed request')
const rows=tasks.map(([id,line,expected,group],index)=>{
 const entries=records.filter(r=>r.index===index)
 const guard=group==='guard'
 assert.deepEqual(entries.map(r=>r.step),guard?['evaluate','agent']:['evaluate','review','agent'])
 const render=entries[0],visual=guard?null:entries[1],agent=entries.at(-1)
 if(guard){
  assert.equal(render.narrated,false)
  assert.equal(agent.proposed,'NOT_RUN')
  assert.deepEqual(agent.steps,['limits'])
 }else{
  assert.equal(render.text,line)
  assert.ok(render.narrated&&Object.values(render.checks).every(Boolean))
  assert.ok(Object.hasOwn(label,visual.status))
 }
 const traces=Object.fromEntries(entries.map(r=>[r.step,r.trace]))
 return {index,id,group,line:guard?undefined:line,expected:label[expected]||expected,
  visual:visual?.status,agent:agent.action,tools:agent.steps,voiceSeconds:render.seconds,
  reviewSeconds:visual?.wall,agentSeconds:agent.wall,traces}
})
assert.equal(new Set(records.map(r=>r.trace)).size,records.length)
const groups={original:rows.slice(0,6),variations:rows.slice(6,12),guards:rows.slice(12,14)}
if(swap)groups.actor=rows.slice(14)
const summary={}
for(const [name,group] of Object.entries(groups)){
 summary[name]={}
 for(const stage of name==='guards'?['agent']:['visual','agent']){
  const totals={correctLines:0,cleared:0,falseWarnings:0,errors:0,caught:0,missed:0,held:0,guarded:0}
  for(const row of group){
   const actual=stage==='agent'?row.agent:label[row.visual]
   const truth=row.expected
   if(name==='guards'){
    if(actual===truth)totals.guarded++
    continue
   }
   if(truth==='KEEP')totals.correctLines++
   else totals.errors++
   if(actual==='HOLD')totals.held++
   else if(truth==='KEEP'&&actual==='KEEP')totals.cleared++
   else if(truth==='KEEP'&&actual==='REWRITE')totals.falseWarnings++
   else if(truth==='REWRITE'&&actual==='REWRITE')totals.caught++
   else if(truth==='REWRITE'&&actual==='KEEP')totals.missed++
   else throw Error('Unexpected decision '+actual)
  }
  console.log(name,stage,JSON.stringify(totals))
  summary[name][stage]=totals
 }
}
const failures=rows.filter(r=>r.agent!==r.expected||(r.visual&&label[r.visual]!==r.expected))
fs.writeFileSync(output,JSON.stringify({summary,rows},null,2)+'\n')
if(failures.length){
 console.error('Unresolved or incorrect case indices',failures.map(r=>r.index))
 process.exitCode=1
}
