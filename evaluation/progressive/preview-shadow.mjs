// Re-synthesize a private audition from the unedited shadow run. Never invent
// a sentence, a timestamp or an observation when the selected run is quiet.
import {readFileSync, writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {speakReply} from '../../voice-speak.mjs'
import * as S from '@sentry/node'
import {hosted} from '../../pipeline.mjs'
const source='.local/transfer/sintel.mp4'
const folder='.local/progressive'
const output=folder+'/observation.m4a'
const rows=readFileSync(folder+'/shadow.log','utf8').trim().split('\n').map(s=>JSON.parse(s))
const [meta,...windows]=rows
assert.equal(meta.experiment,'shadow')
assert.deepEqual(windows.map(w=>w.start),[112,120,128])
assert.equal(createHash('sha256').update(readFileSync(source)).digest('hex'),'24820089e5882c604eec07d6a2382ab28d28a951909aea29b0ab63fb63d80299')
const media=JSON.parse(readFileSync('.local/progressive-gpu/full/measured.json')).windows
await S.startNewTrace(()=>S.startSpan({name:'Recreate shot sampling audition',op:'progressive.render'},async root=>{
 const args=['-ss','112','-t','24','-i',source],mix=[]
 for(const {start,times,observedThrough,result,spoken} of windows){
  if(!spoken)continue
  const event=result.events[0]
  assert.equal(event.text,spoken.text)
  assert.ok(spoken.text.length<=160&&/^[A-Z][a-z ]+\.$/.test(spoken.text))
  assert.ok(event.at===times.at(-1)&&event.at<=observedThrough&&spoken.start>=observedThrough)
  assert.ok(media[start/8].gaps.some(g=>spoken.start>=g.start&&spoken.end<=g.end))
  const audio=await S.startSpan({op:'gen_ai.execute_tool',name:'execute_tool fit_speech',
   attributes:{'gen_ai.tool.name':'fit_speech','gen_ai.operation.name':'execute_tool'}},()=>speakReply(spoken.text,{}))
  const duration=audio.readUInt32LE(40)/48000
  assert.ok(spoken.start+duration<=spoken.end+.00001&&spoken.start+duration>=spoken.end-.001)
  const path=folder+'/audition-'+start+'.wav'
  writeFileSync(path,audio,{mode:0o600})
  args.push('-i',path)
  const key='n'+mix.length
  mix.push('['+(mix.length+1)+':a]aresample=48000,adelay='+Math.round((spoken.start-112)*1000)+':all=1['+key+']')
 }
 assert.ok(mix.length>0)
 const filters=mix.join(';')+';[0:a]'+mix.map((_,i)=>'[n'+i+']').join('')+'amix=inputs='+(mix.length+1)+':normalize=0:duration=first,alimiter=limit=0.95:level=0[a]'
 execFileSync('ffmpeg',['-loglevel','error','-nostdin','-y','-filter_complex_threads','1',...args,
  '-filter_complex',filters,'-map','[a]','-t','24','-c:a','aac','-b:a','160k','-ar','48000',
  '-metadata','title=Unspoiled | Sintel, shot sampling trial (1:52–2:16)',
  '-metadata','artist=Blender Foundation, 2010. CC BY 3.0. Excerpt and voiceover by Unspoiled.',
  '-metadata','comment=https://durian.blender.org/ | https://creativecommons.org/licenses/by/3.0/',output])
 root.setAttribute('progressive.audition_cues',mix.length)
 console.log({hosted,trace:root.spanContext().traceId,lines:mix.length})
}))
await S.flush(5000)
