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
import {withinShot} from './uploads.mjs'
test('A camera cut cannot leak the following shot into the draft or its timing',()=>{
 const p={start:8.232,gap:3.344,speech:3.544}
 const later=withinShot(p,[3.33,9.833333,12.125])
 assert.deepEqual(later,{start:9.834,gap:1.742,speech:1.942,trimmed:true})
 assert.equal(withinShot({start:19.624,gap:1.552},[20.333333]),undefined)
 assert.deepEqual(withinShot(p,[10.14533]),{...p,gap:1.913,trimmed:true})
 assert.equal(withinShot(p,[1,12]),p)
 assert.deepEqual(gaps(3,[],[.6,1.4,2.5]),[])
})
