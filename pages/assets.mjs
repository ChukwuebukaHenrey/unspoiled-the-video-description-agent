import {mkdirSync, linkSync, readFileSync, statSync, existsSync, copyFileSync} from 'node:fs'
import {dirname,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chdir} from 'node:process'

chdir(fileURLToPath(new URL('../',import.meta.url)))
export const out='.local/pages-out'
function asset(name,src='public/'+name) {
 const dst=out+'/'+name
 mkdirSync(dirname(dst),{recursive:true})
 if(existsSync(dst)){
  if(readFileSync(src).equals(readFileSync(dst)))return
  throw new Error('Build in a fresh output directory. Stale asset '+name)
 }
 // Hard links keep the build small on shared disks. All assets are read-only inputs.
 try{linkSync(src,dst)}catch(e){if(!['EXDEV','EPERM','EACCES'].includes(e.code))throw e;copyFileSync(src,dst)}
}
for(const f of ['skydive.svg','home/dm-sans.woff2','home/OFL.txt','home/marks.svg',
 'style.css','home.js','home.css','listen.js','listen.css','agent-listen.js','agent-listen.css','watch.css'])asset(f)
for(let i=1;i<=5;i++)asset('home/scene'+i+'.webp')
for(let i=0;i<10;i++)asset('V'+i+'.jpg','data/frames/'+i+'-1.jpg')
asset('unspoiled-share.jpg','pages/unspoiled-share.jpg')
asset('sample/modes/index.json','data/sample/modes/index.json')
const modes=['standard','adaptive','extended'].flatMap(m=>['heart','michael'].map(v=>'modes/'+m+'-'+v))
const agent=['telephone','meadow','bowl','short','grip','llamigos'].map(x=>'agent/'+x)
for(const path of [...modes,...agent,'original']){
 const name='sample/'+path
 const src='data/'+name
 if(path!=='original')for(const ext of ['.vtt','.m4a'])asset(name+ext,src+ext)
 if(agent.includes(path))asset(name+'-voice.m4a',src+'-voice.m4a')
 const mobile=statSync(src+'.mp4').size>3000000
 asset(name+'.mp4',mobile?'.local/mobile/'+basename(name)+'.mp4':src+'.mp4')
}

for(const key of ['adaptive-heart','telephone','meadow'])asset(key+'.jpg','.local/mobile/'+key+'.jpg')
