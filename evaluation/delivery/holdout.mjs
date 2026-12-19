// Run the full held-out protocol with no access to the visual reference.
// No model prompt or film-specific decision is supplied by this runner.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const dest='.local/continuity/delivery/d'
const input=process.argv[2]||'.local/delivery/reserve.mp4'
assert.equal(createHash('sha256').update(fs.readFileSync(input)).digest('hex'),
 '10b05a9d4c8e117e5dcb10295e1c054ac9dfda86bd952a1c134866cb9b030ce2')
assert(!fs.existsSync(dest),'Preserve the first run. Use a clean workspace for a new trial.')
const shared={...process.env,OPENBLAS_NUM_THREADS:'1',PYTHONPATH:'.deps'}
const output=[]
for(const stage of ['observe','contacts','direct','recheck','review','audition','check_audio']){
 const start=Date.now()
 console.log('Starting',stage)
 const python=stage==='check_audio'
 const cmd=python?'python':process.execPath
 const args=python?['-B','evaluation/continuity/check_audio.py',dest]:
  ['evaluation/continuity/'+stage+'.mjs',...(stage==='observe'?[input]:stage==='audition'?['--delivery']:[]),dest]
 try{
  const data=execFileSync(cmd,args,{env:shared,encoding:'utf8',stdio:['ignore','pipe','pipe']})
  fs.writeFileSync(dest+'/'+stage+'.log',data,{mode:0o600})
 }catch(e){
  if(fs.existsSync(dest))fs.writeFileSync(dest+'/'+stage+'.log',(e.stdout||'')+(e.stderr||''),{mode:0o600})
  throw Error('Stopped during '+stage+'. Preserve this project and inspect the private log.')
 }
 const seconds=(Date.now()-start)/1000
 output.push({stage,seconds})
 fs.writeFileSync(dest+'/elapsed.json',JSON.stringify(output),{mode:0o600})
 console.log('Finished',stage,seconds,'seconds')
}
console.log('First pass saved.')
