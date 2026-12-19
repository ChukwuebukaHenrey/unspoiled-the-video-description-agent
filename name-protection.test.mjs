import {test} from 'node:test'
import assert from 'node:assert/strict'
import {check} from './policy.mjs'
import {permitted} from './story-agent.mjs'
import {buildVisualMemory,visibleNotes} from './story-memory.mjs'

test('Protected spellings stay out of narration and visual notes until the reveal',()=>{
 for(const [name,variant] of [
  ['Élise Quinn','Elise'],['Elise','E\u0301LISE'],['Élise','ＥＬＩＳＥ'],
  ['O’Connor','OConnor'],['OConnor','O’Connor’s'],['O’Connor','Connor'],['O’Connor','O\u02bcConnor'],
  ['Jo-Anne','Joanne'],['Joanne','Jo‑Anne'],['Jo-Anne','Anne'],
  ['Renée O’Néil','ONEIL'],['A.J. Lee','Lee'],['A.J. Lee','AJ']
 ]){
  const source={name,reveal:4}
  const line=variant+' turns.'
  const notes={first:line,last:'A door closes.',action:line}
  assert.equal(permitted(source,line,3.999),false,name+' / '+variant)
  assert.deepEqual(visibleNotes(notes,source,3.999),{first:'… turns.',last:notes.last,action:'… turns.'})
  assert.equal(permitted(source,line,4),true)
  assert.equal(visibleNotes(notes,source,4),notes)
 }
})

test('A name never matches part of a longer word, a contraction or unrelated adjacent words',()=>{
 for(const [name,line] of [
  ['Ann','An annual dinner.'],['Lee','A sleeper stirs.'],['Shell','She’ll turn.'],
  ['Elise','El is eating.'],['O’Connor','OConnorson turns.'],['Jo-Anne','Joannes runs.'],
  ['Élise','Elisette turns.'],['O’Connor','O’Brien turns.'],['A.J.','A man stands.']
 ]){
  const source={name,reveal:4}
  const notes={first:line,last:line,action:line}
  assert.equal(permitted(source,line,1),true,name+' / '+line)
  assert.deepEqual(visibleNotes(notes,source,1),notes)
 }
})

test('An empty project registry never inherits the sample identities or changes note text',()=>{
 const notes={action:'Ｐｅｔｅｒ turns.'}
 const source={name:'',reveal:61,project:true,start:0,gap:5}
 assert.equal(check(source,notes.action,1).identity,true)
 assert.equal(visibleNotes(notes,source,1),notes)
 assert.equal(check(source,'…!',1).sentence,false)
})

test('Visual memory never treats a protected spelling as an anonymous actor label',()=>{
 const event={index:0,begin:0,end:2,seen:1,decision:'PROPOSE',line:'Elise holds a cup.',
  fact:{verified:true,status:'observed',actor:'elise',item:'cup',action:'HOLD'}}
 for(const reveal of [0,2]){
  const memory=buildVisualMemory([event],{name:'Élise',reveal})
  assert.equal(memory.timeline[0].status,'uncertain')
  assert.doesNotMatch(JSON.stringify(memory),/elise/i)
 }
})
