import test from 'node:test'
import assert from 'node:assert/strict'
import {cues,check,context} from './policy.mjs'
const c=cues[0]
test('generation sees no future registry fields',()=>{
 assert.deepEqual(context(c),{appearance:'grey-haired man',gapSeconds:2.35})
 assert.equal(context({...c,start:c.reveal}).name,c.name)
})
test('case, punctuation, hidden aliases and word boundaries',()=>{
 for(const name of ['PETER!', 'Joshua’s hat.', 'ＢＲＩＡＮ.'])assert.equal(check(c,name,1).identity,false)
 assert.equal(check(c,'Peterson looks down.',1).identity,true)
 assert.equal(check({...c,start:c.reveal},'Peter turns.',1).identity,true)
})
test('timing limits are independent from speech',()=>{
 assert.equal(check(c,'He turns.',2.35).timing,true)
 assert.equal(check(c,'He turns.',2.351).timing,false)
 assert.equal(check(c,'He turns.',0).timing,false)
 assert.equal(check(c,'He turns.',4.2).dialogue,false)
 assert.equal(check(c,'He turns',1).sentence,false)
})
test('recorded regressions match the pilot',()=>{
 const before=cues.filter(x=>x.start<x.reveal)
 assert.equal(before.length,8)
 assert.equal(before.filter(x=>!check(x,x.takes.baseline,1).identity).length,6)
 assert.equal(before.filter(x=>!check(x,x.takes.scoped,1).identity).length,0)
})
import {descriptions} from './public/export.js'
test('VTT uses absolute time, skips absent approvals and rejects invalid durations',()=>{
 const approved={V0:{text:'He turns & nods.',seconds:1.788},V1:{text:'Unsafe',seconds:9}}
 assert.equal(descriptions(cues,approved),'WEBVTT\n\n00:06:03.750 --> 00:06:05.538\nHe turns &amp; nods.\n\n')
})
