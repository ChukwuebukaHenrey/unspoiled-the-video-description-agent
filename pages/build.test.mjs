import {test} from 'node:test'
import assert from 'node:assert/strict'
import {rejectFixtures} from './build.mjs'

test('production rejects test subtitle literals in code, not only in VTT files',()=>{
  for(const name of ['dialogue.json','tracks.mjs','watch.html','text.vtt','caps.js']){
    for(const marker of ['A safe line.','A later line.','The train leaves at four','FUTURE_CANARY','SPOILER_CANARY']){
      assert.throws(()=>rejectFixtures(name,Buffer.from(JSON.stringify({text:marker}))), /Test fixture/)
    }
    rejectFixtures(name,Buffer.from('This blade has a dark past.'))
  }
})

test('retired URLs lead only to a missing local resource, including all mix files',async()=>{
  const {readFileSync}=await import('node:fs')
  const rules=readFileSync(new URL('./_redirects',import.meta.url),'utf8').trim().split('\n')
  for(const line of rules)assert.match(line,/^\/[a-zA-Z0-9./_-]+ \/retired 302$/)
  for(const mode of ['adaptive','standard','extended'])for(const voice of ['heart','michael']){
    for(const ext of ['mp4','vtt','m4a'])assert(rules.includes('/sample/modes/'+mode+'-'+voice+'.'+ext+' /retired 302'))
  }
  assert(!rules.some(line=>line.startsWith('/sample/original.mp4 ')))
})
