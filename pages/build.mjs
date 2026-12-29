import {readFileSync, writeFileSync, mkdirSync, readdirSync, lstatSync, rmSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import ts from 'typescript'
import {validateRights} from '../rights/check.mjs'
import {validatePublication} from '../pilot/gate.mjs'
const root=fileURLToPath(new URL('../',import.meta.url))
const output=join(root,'.local/pages-out')
const files=new Map([
  ...['index.html','404.html','watch.html','listen.html','_headers','_redirects','demo.css','dialogue.json','unspoiled-share.jpg'].map(
    /** @returns {[string,string]} */ name=>[name,'pages/'+name]),
  ...['home/dm-sans.woff2','home/OFL.txt','home/marks.svg','skydive.svg','watch.css'].map(
    /** @returns {[string,string]} */ name=>[name,'public/'+name]),
  ['sample/original.mp4','pages/original.mp4'],['agent-listen.html','pages/listen.html'],
  ['public/voice-captions.js','public/voice-captions.js'],['public/voice-intent.js','public/voice-intent.js'],
  ['voice-scope.mjs','voice-scope.mjs'],['voice-dialogue.mjs','voice-dialogue.mjs'],['player.js','pages/player.ts']
])
/** @param {string} name @param {string} source */
function render(name,source){
  const bytes=readFileSync(join(root,source))
  if(name==='player.js')return Buffer.from(ts.transpileModule(bytes.toString(),{
    compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,removeComments:true}
  }).outputText.replaceAll("from '../","from './"))
  if(name==='voice-dialogue.mjs'){
    const script=bytes.toString().replace("import tracks from './data/sample/dialogue/lines.json' with {type:'json'}",
      'const tracks='+readFileSync(join(root,'pages/dialogue.json'),'utf8'))
    if(script.includes('data/sample/')||!script.includes('const tracks='))throw Error('Unverified dialogue import')
    return Buffer.from(script)
  }
  return bytes
}
/** @param {string} name @param {Buffer} bytes */
export function rejectFixtures(name,bytes){
  if(/\.(?:html|m?js|json|vtt|srt|css)$/i.test(name)&&
     /\b(?:a safe line|a later line|the train leaves at four|future[_ -]canary|test subtitle|spoiler[_ -]canary)\b/iu.test(bytes.toString())){
    throw Error('Test fixture in '+name)
  }
}
/** @param {string} dir */
export function verify(dir){
  validateRights(dir)
  validatePublication(dir)
  for(const path of readdirSync(dir,{recursive:true,encoding:'utf8'})){
    const name=path.replaceAll('\\','/')
    if(lstatSync(join(dir,path)).isDirectory()||name==='credits.html')continue
    const bytes=readFileSync(join(dir,path))
    rejectFixtures(name,bytes)
    const from=files.get(name)
    if(!from||!render(name,from).equals(bytes))throw Error('Unexpected release content '+name)
  }
  for(const name of [...files.keys(),'credits.html'])if(!lstatSync(join(dir,name)).isFile())throw Error('Missing '+name)
}
if(import.meta.main){
  execFileSync(process.execPath,['node_modules/typescript/bin/tsc','--noEmit'],{cwd:root,stdio:'inherit'})
  rmSync(output,{recursive:true,force:true})
  for(const [name,source] of files){
    const dest=join(output,name)
    mkdirSync(dirname(dest),{recursive:true})
    writeFileSync(dest,render(name,source))
  }
  verify(output)
  console.log('Validated '+(files.size+1)+' release files')
}
