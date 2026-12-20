import {test} from 'node:test'
import assert from 'node:assert/strict'
import {makeMemory,followUp} from './voice-memory.mjs'
import {readCues} from './voice-http.mjs'
const shot={item:'bowl',time:22,cues:readCues('bowl').filter(c=>c.end<=22),dialogue:[]}
const answer={source:'narration',reply:'He offers it to her. She takes the bowl.',outcome:'answered'}

test('bounded short-lived memory contains references and never copies raw questions',()=>{
 let now=0
 const memory=makeMemory(()=>now,2)
 const one=memory.save({...shot,answer,question:'sensitive X'})
 const record=memory.read(one,shot)
 assert.equal(record.start,18.625)
 assert.equal(record.end,21.037)
 assert.ok(!JSON.stringify(record).includes('sensitive'))
 assert.equal(memory.read(one,{...shot,item:'local'}),null)
 assert.equal(memory.read(one,{...shot,time:21.999}),null)
 assert.match(followUp('Which one?',record,shot).answer.reply,/bowl/)
 assert.match(followUp('Go on',record,shot).answer.reply,/seen|up to|further|clarif|which/i)
 memory.save({...shot,answer})
 const last=memory.save({...shot,answer})
 assert.equal(memory.read(one,shot),null)
 now+=16*60*1000
 assert.equal(memory.read(last,shot),null)
})

test('references and repeat only use the latest trusted source, never a new image',()=>{
 const store=makeMemory()
 const primary=store.save({...shot,answer})
 const record=store.read(primary,shot)
 assert.match(followUp('Why?',record,shot).answer.reply,/why|reason/i)
 assert.equal(followUp('Repeat that.',record,shot).answer.reply,answer.reply)
 const dialogue=[{start:21.2,end:21.98,speaker:'she',text:'Thank you.'}]
 const second=store.save({...shot,dialogue,answer:{outcome:'answered',source:'dialogue',reply:'She said, “Thank you.”'}})
 assert.match(followUp('Say that again',store.read(second,shot),{...shot,dialogue}).answer.reply,/Thank you/)
 assert.equal(followUp('Why?',null,shot).answer.outcome,'clarify')
 assert.equal(followUp('What happens next?',record,shot),null)
})
