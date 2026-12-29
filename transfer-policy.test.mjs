// @ts-check
import assert from 'node:assert/strict'
import test from 'node:test'
import {denyMovieTransfer} from './transfer-policy.mjs'

test('the operator and viewer both opt in before any movie data is accepted',()=>{
 for(const url of ['/upload','/stories','/progressive/start','/progressive/data','/stories/'+'a'.repeat(32)+'/result']){
  const method='POST'
  const headers={'x-unspoiled-upload':'allow'}
  assert.ok(denyMovieTransfer({method,url,headers},false))
  assert.ok(denyMovieTransfer({method,url,headers:{}},true))
  assert.ok(denyMovieTransfer({method,url,headers:{'x-unspoiled-upload':'yes'}},true))
  for(const site of ['same-site','cross-site','none']){
   assert.ok(denyMovieTransfer({method,url,headers:{...headers,'sec-fetch-site':site}},true))
  }
  assert.equal(denyMovieTransfer({method,url,headers:{...headers,'sec-fetch-site':'same-origin'}},true),false)
  assert.equal(denyMovieTransfer({method,url,headers},true),false)
 }
})

test('disabling uploads never blocks revocation, deletion or playback',()=>{
 for(const url of ['/progressive/stop','/progressive/status','/progressive/read','/watch','/voice/turn','/stories/example/telephone']){
  assert.equal(denyMovieTransfer({method:'POST',url,headers:{}},false),false)
 }
 assert.equal(denyMovieTransfer({method:'DELETE',url:'/stories/'+'a'.repeat(32),headers:{}},false),false)
 assert.equal(denyMovieTransfer({method:'GET',headers:{}},false),false)
})
