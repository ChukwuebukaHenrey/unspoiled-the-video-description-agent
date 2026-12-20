// Export just the full soundtrack, no film names or container tags. Keep
// the identification key outside the listener's folder. Assign listeners
// in fresh sessions with no access to conversation history.
import {execFileSync} from 'node:child_process'
import {createHash,randomInt} from 'node:crypto'
import fs from 'node:fs'
import assert from 'node:assert/strict'

const [batch,...clips]=process.argv.slice(2)
assert(/^[a-z][a-z0-9-]{0,31}$/.test(batch||'')&&clips.length&&new Set(clips).size===clips.length)
const folder='.local/audience/'+batch
assert(!fs.existsSync(folder))
const followups={short:'.local/walkthrough/direction',grip:'.local/continuity/follow-proof'}
for(const c of clips)assert(/^[abcd]$/.test(c)||Object.hasOwn(followups,c))
fs.mkdirSync(folder,{recursive:true,mode:0o700})
const key={}
const hash=path=>createHash('sha256').update(fs.readFileSync(path)).digest('hex')
for(const clip of clips){
 const source=followups[clip]||'.local/continuity/delivery/'+clip
 const mix=source+'/agent.m4a'
 const provenance=JSON.parse(fs.readFileSync(source+(clip==='short'?'/summary.json':'/provenance.json')))
 assert.equal(hash(mix),provenance.hashes['.m4a'])
 let n
 do{n=randomInt(10,100)}while(key[n])
 const file=folder+'/'+n+'.wav'
 execFileSync('ffmpeg',['-nostdin','-v','error','-i',mix,'-vn','-ar','16000','-ac','1','-map_metadata','-1','-bitexact',file])
 const meta=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file]))
 assert(!meta.format.tags&&meta.streams.length===1&&meta.streams[0].codec_type==='audio')
 key[n]={clip,mix:hash(mix),wave:hash(file)}
}
fs.writeFileSync(folder+'.private.json',JSON.stringify(key),{flag:'wx',mode:0o600})
console.log(Object.keys(key).sort().map(k=>folder+'/'+k+'.wav').join('\n'))
