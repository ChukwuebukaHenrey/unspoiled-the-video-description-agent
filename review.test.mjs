import test from 'node:test'
import assert from 'node:assert/strict'
import {verdict,hasChange} from './review.mjs'
import {endpoints} from './visual.mjs'
test('unparseable evidence cannot generate a replacement',()=>{
 for(const text of ['','FIRST: hand','LAST: head','ACTION: runs'])assert.throws(()=>endpoints(text))
})
test('only verdict prefixes are trusted',()=>{
 for(const text of ['perhaps YES','NOISE','yesman','UNKNOWN',''])assert.equal(verdict(text),'uncertain')
 assert.equal(verdict('NO\nThe claim is incorrect'),'conflict')
 assert.equal(verdict('YES.'),'supported')
})
test('motion is not inferred from identical endpoint notes',()=>{
 assert.equal(hasChange('FIRST: face up\nLAST: Face up\nACTION: falling'),false)
 assert.equal(hasChange('FIRST: hand at cheek\nLAST: hand at waist'),true)
})
import {repeatsInference} from './review.mjs'
test('a copy of the inferred action alone is not a correction',()=>{
 assert.equal(repeatsInference('ACTION: Man clasps hands on lap','Man clasps hands on lap.'),true)
 assert.equal(repeatsInference('ACTION: Man crawls over ledge','Hands grip ledge, body low.'),false)
})
