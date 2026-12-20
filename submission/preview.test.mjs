import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewFile} from './preview.mjs'
test('owner review exposes an explicit list only, disabled on the regular app',()=>{
 for(const s of ['/submission/Review.html','/submission/Unspoiled.mp4','/submission/evidence/06-progressive.png','/submission/Unspoiled-submission.zip']){
  assert.equal(reviewFile(s),null)
  assert.ok(reviewFile(s,'/workspace/Unspoiled-submission'))
 }
 for(const s of ['../../.env.sentry','../../.git/config','README.md?raw','evidence/../DEV.md','%2e%2e/file','trace.json','.local/key','draft.html','Review.html\n']){
  assert.equal(reviewFile('/submission/'+s,'/workspace/Unspoiled-submission'),null)
 }
})
