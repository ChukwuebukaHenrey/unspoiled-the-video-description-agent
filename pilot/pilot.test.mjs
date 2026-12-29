// @ts-check
import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { validatePublication } from './gate.mjs'
import { buildDrafts, validateReceipt, validateTiming } from './review.mjs'
import { orders } from './listener-ui.mjs'
import { listenerServer } from './serve.mjs'

test('only the exact original cut may ship, never review media or draft lines',t => {
  const dir = mkdtempSync(join(tmpdir(),'pilot-gate-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  mkdirSync(join(dir,'sample'))
  const cut = join(dir,'sample/original.mp4')
  assert.throws(()=>validatePublication(dir),/missing/)
  copyFileSync('pages/original.mp4',cut)
  validatePublication(dir)
  for (const [path,value] of [
    ['sample/narration.mp4','new'],['audio.m4a','x'],['agent.WAV','x'],
    ['other.srt','x'],['x.vtt','x'],['cues.mjs','x'],
    ['name.js','WEBVTT'],['other.js','He lowers his staff.'],['other','....ftypisom']
  ]) {
    const target = join(dir,path)
    writeFileSync(target,value)
    assert.throws(()=>validatePublication(dir),/approval/,path)
    unlinkSync(target)
  }
  symlinkSync(cut,join(dir,'copy'))
  assert.throws(()=>validatePublication(dir),/Unexpected/)
  unlinkSync(join(dir,'copy'))
  writeFileSync(cut,'changed')
  assert.throws(()=>validatePublication(dir),/Changed/)
})

test('49 pending lines. Five possible conflicts after mapping speech around holds',()=>{
  const mixes = buildDrafts()
  const lines = mixes.flatMap(m=>m.lines)
  assert.equal(mixes.length,6)
  assert.equal(lines.length,49)
  assert.equal(new Set(lines.map(l=>l.text)).size,10)
  assert.deepEqual(lines.filter(l=>l.conflict).map(l=>l.id).sort(),[
    'adaptive-michael-8','extended-heart-9','extended-michael-8','extended-michael-9','standard-michael-4'
  ])
  for (const mix of mixes) {
    if (mix.lines.some(l=>l.conflict)) assert.throws(()=>validateTiming(mix),/speech/)
    else validateTiming(mix)
    for (const line of mix.lines) {
      assert.equal(line.status,'pending')
      assert.ok(line.who && line.recipient && line.action && line.evidence)
    }
    assert.throws(()=>validateReceipt(mix,null))
    assert.throws(()=>validateReceipt(mix,{edition:mix.id, fingerprint:mix.fingerprint,
      attested:false, decisions:mix.lines}))
  }
})

test('toy receipt fixture is bound to exact content and timings',()=>{
  // Synthetic structural test. No real line or reviewer supplied.
  /** @type {import('./review.mjs').Edition} */
  const toy = { id:'unit-test',fingerprint:'fixture-only',speech:[[1,3]],lines:[
    {id:'A',text:'test',who:'fixture',action:'test',recipient:'none',status:'pending',
      evidence:'fixture',conflict:false,start:3,end:4,reveal:3}
  ]}
  const sample = {edition:toy.id,fingerprint:toy.fingerprint,attested:true,decisions:[{id:'A',status:'approved'}]}
  validateReceipt(toy,sample)
  for (const change of [
    {attested:false},{fingerprint:'changed'},{edition:'different'},{decisions:[]},
    {decisions:[{id:'A',status:'pending'}]},{decisions:[{id:'B',status:'approved'}]}
  ]) assert.throws(()=>validateReceipt(toy,{...sample,...change}))
  assert.throws(()=>validateReceipt({...toy,speech:[[3.999,4.2]]},sample),/speech/)
  assert.throws(()=>validateReceipt({...toy,speech:[[3,2]]},sample),/Invalid/)
  assert.throws(()=>validateReceipt({...toy,lines:[]},sample),/Missing/)
  toy.lines[0].reveal = 3.001
  assert.throws(()=>validateReceipt(toy,sample),/Early/)
  toy.lines[0].end = 3
  assert.throws(()=>validateReceipt(toy,sample),/Invalid/)
})

test('orders balance both scenes and both conditions',()=>{
  const runs = orders()
  for (const i of [0,1]) {
    assert.equal(new Set(runs.map(order=>JSON.stringify(order[i]))).size,4)
  }
  for (const [first,second] of runs) {
    assert.notEqual(first.scene,second.scene)
    assert.notEqual(first.ask,second.ask)
  }
})

test('private study server accepts the single listener URL and no submissions',async t=>{
  const bytes = Buffer.from('listener')
  for (const ip of ['0.0.0.0','172.32.0.1','1.2.3.4','example.com','::']) {
    assert.throws(()=>listenerServer(ip,bytes))
  }
  const {server,path} = listenerServer('127.0.0.1',bytes)
  t.after(()=>server.close())
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const address = server.address()
  assert.ok(address && typeof address==='object')
  const base = 'http://127.0.0.1:' + address.port
  const response = await fetch(base+path)
  assert.equal(response.headers.get('Cache-Control'),'no-store')
  assert.equal(await response.text(),'listener')
  for (const wrong of ['/','/review.html',path+'?query=1']) assert.equal((await fetch(base+wrong)).status,404)
  assert.equal((await fetch(base+path,{method:'POST'})).status,404)
})
