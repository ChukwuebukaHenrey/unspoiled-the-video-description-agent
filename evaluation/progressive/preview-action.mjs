// Recreate only the cue that the private browser test actually finished.
// The original film clock is preserved. Buffering pauses are excluded.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,createReadStream} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import * as S from '@sentry/node'
import {hosted} from '../../pipeline.mjs'
import {fitSpeech} from '../../progressive-media.mjs'

const dir='.local/progressive', film=dir+'/feature/film.mp4'
const sha=createHash('sha256')
for await(const chunk of createReadStream(film))sha.update(chunk)
assert.equal(sha.digest('hex'),'78d45753dac2771e765e608d9894219a3532f24cac3ab1438aa8b06dcf0f0f27')
const log=readFileSync(dir+'/movie-crossing.log','utf8').split('\n')
const rows=key=>log.filter(row=>row.startsWith('LIVE '+key+' ')).map(row=>JSON.parse(row.slice(key.length+6)))
const [cue]=rows('proposed')
assert.equal(rows('open')[0].start,2616)
assert.equal(rows('proposed').length,1)
assert.deepEqual(rows('stopped')[0].playback,{finished:1,interrupted:0,waits:1})
assert.ok(rows('playback')[0].last.time>=2648)
assert.equal(rows('answer').find(r=>r.stage==='after').source,'narration')
assert.ok(rows('answer').find(r=>r.stage==='after').reply.includes(cue.text))
assert.equal(rows('answer').find(r=>r.stage==='rewind').source,'none')
assert.ok(/^[A-Z][a-z ]{1,100}\.$/.test(cue.text)&&cue.start>=2636&&cue.end<=2640)
const {gaps,timestamps}=JSON.parse(readFileSync('.local/progressive-gpu/feature/measured.json')).windows[329]
assert.equal(timestamps.at(-1),2636)
await S.startNewTrace(()=>S.startSpan({op:'progressive.render',name:'Recreate feature film audition'},async root=>{
 const line=await S.startSpan({op:'gen_ai.execute_tool',name:'execute_tool fit_speech',
   attributes:{'gen_ai.operation.name':'execute_tool','gen_ai.tool.name':'fit_speech'}},
   ()=>fitSpeech({text:cue.text,at:timestamps.at(-1),gaps}))
 assert.equal(line.start,cue.start)
 assert.equal(line.end,cue.end)
 const wav=dir+'/feature-cue.wav'
 writeFileSync(wav,Buffer.from(line.audio,'base64'),{mode:0o600})
 const delay=Math.round((line.start-2632)*1000)
 const filter='[1:a]aresample=48000,adelay='+delay+':all=1[n];[0:a][n]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95:level=0:latency=1[a]'
 execFileSync('ffmpeg',['-nostdin','-y','-loglevel','error','-ss','2632','-t','16','-i',film,'-i',wav,
  '-filter_complex',filter,'-map','[a]','-t','16','-map_metadata','-1','-c:a','aac','-b:a','160k','-ar','48000',
  '-metadata','title=Unspoiled | His Girl Friday, 43:52–44:08',
  '-metadata','artist=Columbia Pictures, 1940. Excerpt with automatic description by Unspoiled.',
  '-metadata','comment=https://archive.org/details/HisGirlFriday',dir+'/feature-listening.m4a'])
 root.setAttribute('progressive.audition_cues',1)
 console.log({hosted,trace:root.spanContext().traceId,lines:1})
}))
await S.flush(5000)
