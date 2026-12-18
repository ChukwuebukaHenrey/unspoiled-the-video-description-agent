import test from 'node:test'
import assert from 'node:assert/strict'
import {gaps,project} from './uploads.mjs'
import {check,context} from './policy.mjs'
test('continuous speech yields no suggestions',()=>assert.deepEqual(gaps(6,[[0,6]]),[]))
test('pad around speech, split long gaps and preserve clip time',()=>{
 const rows=gaps(15,[[2,6],[13,15]])
 assert.deepEqual(rows.map(x=>[x.start,x.gap]),[[0,1.8],[6.2,3.3],[9.5,3.3]])
})
test('project names stay isolated across films',()=>{
 const c={project:'test',name:'Tess',start:0,reveal:4}
 assert.equal(check(c,'Peter turns.',1).identity,true)
 assert.equal(check(c,'Tess turns.',1).identity,false)
 assert.equal(context(c).name,undefined)
 assert.equal(context({...c,start:4}).name,'Tess')
 assert.equal(check({...c,start:4},'Tess turns.',1).identity,true)
})
test('invalid project IDs do not resolve files',()=>{
 for(const id of [null,{},'../data','', 'a'.repeat(33)])assert.equal(project(id),null)
})
