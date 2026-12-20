import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'

const base='data/sample/gpu/'
const read=path=>JSON.parse(readFileSync(path))
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
const proof=read(base+'recordings.json')
const page=readFileSync(base+'listen.html','utf8')
test('The listener and editor use the same three films in order, without mixing trials',()=>{
 assert.deepEqual(proof.map(r=>r.example),['telephone','llamigos','holdout'])
 assert.equal(new Set(proof.map(r=>r.trial)).size,1)
 assert.doesNotMatch(page,/\/stories\/|\/story#|data:audio|\.local\/|[a-f0-9]{32}/)
 assert.equal((page.match(/<audio /g)||[]).length,proof.filter(r=>r.lines).length)
})
for(const [i,record] of proof.entries()){
 test('GPU '+(i+1)+' uses the audited review and its unedited mix or explicit silence',()=>{
  const {example,trial,trace,lines,sha256}=record
  assert(['structured','independent','targeted'].includes(trial))
  const clip=read('evaluation/next/'+trial+'.json').clips[example]
  const saved=read(base+example+'/example.json')
  const file='GPU-'+(i+1)+'.m4a'
  assert.equal(saved.attempt,trial)
  assert.equal(saved.sha256,digest(base+example+'/film.mp4'))
  assert.deepEqual([...saved.traces,trace],Object.values(clip.traces).map(t=>t.trace))
  assert(Object.values(clip.traces).every(t=>t.remoteMatched))
  assert(saved.events.every(e=>!Object.hasOwn(e,'approved')))
  assert.equal(existsSync(base+file),lines>0)
  assert.equal(page.includes('/sample/gpu/'+file),lines>0)
  assert.equal(sha256,lines?digest(base+file):null)
 })
}
