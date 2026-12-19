import fs from 'node:fs'
import {flush} from '@sentry/node'
import {importProject} from '../../pipeline.mjs'
import {survey,read,save} from '../../story-tools.mjs'
const [path,out]=process.argv.slice(2)
if(!/^\.local\/story\/[a-z]+$/.test(out))throw Error('Invalid folder')
fs.mkdirSync(out,{recursive:true,mode:0o700})
try{
 const file=out+'/upload.json'
 if(!fs.existsSync(file)){
  const req=fs.createReadStream(path)
  req.headers={}
  save(file,await importProject(req,true))
 }
 const dir='.local/'+read(file).id
 const result=await survey(dir,{progress:(_,i,n)=>console.log(out,i+1,n)})
 save(out+'/survey.json',result)
 console.log(result.trace)
}finally{await flush(10000)}
