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
