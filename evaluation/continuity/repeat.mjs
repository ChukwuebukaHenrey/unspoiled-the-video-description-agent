// All passes share the same imported footage, model evidence and
// initial decisions. Never seed the repeat with the review or soundtrack.
import fs from 'node:fs'
import {read} from '../../story-tools.mjs'
for(const film of ['a','b']){
 const dir='.local/continuity/'+film+'/'
 const version=process.argv.includes('--linked')?'linked':'followup'
 const dest='.local/continuity/'+version+'/'+film+'/'
 if(fs.existsSync(dest))throw Error('Keep previous results. Choose a fresh directory for another trial.')
 if(!fs.existsSync(dir+'provenance.json')||read(dir+'mix.json').origin!=='agent_audition')throw Error('First trial incomplete')
 fs.mkdirSync(dest,{recursive:true,mode:0o700})
 for(const name of ['input','observed','detail','contacts','drafts','recheck']){
  for(const prefix of ['','hosted-']){
   const file=prefix+name+'.json'
   if(!prefix||fs.existsSync(dir+file))fs.copyFileSync(dir+file,dest+file)
  }
 }
}
