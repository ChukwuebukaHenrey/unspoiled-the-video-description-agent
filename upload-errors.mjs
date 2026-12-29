import {ingest} from './uploads.mjs'
import {Readable} from 'node:stream'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
fs.mkdirSync('.local',{recursive:true})
const before=fs.readdirSync('.local').filter(n=>/^[a-f0-9]{32}$/.test(n))
const silent=execFileSync('ffmpeg',['-v','error','-i','pages/original.mp4','-t','2','-an','-c:v','copy','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1'])
for(const [data,policy,pattern] of [[Buffer.from('invalid'),'{}',/ffprobe/],[silent,'{}',/audio track/],[silent,'{"reveal":-1}',/reveal time/]]){
 const body=Readable.from([data])
 body.headers={'x-policy':policy}
 await assert.rejects(ingest(body),pattern)
}
assert.deepEqual(fs.readdirSync('.local').filter(n=>/^[a-f0-9]{32}$/.test(n)),before)
console.log('Invalid files and metadata rejected and temporary folders removed')
