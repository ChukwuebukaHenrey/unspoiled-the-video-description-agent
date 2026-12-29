// No SDK or account configuration is required for the standalone GPU test.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {cues} from '../../policy.mjs'
import {decide,complete} from '../../agent.mjs'

const [port,modelName,secondaryPort,secondaryName]=process.argv.slice(2)
const {cases,frames}=JSON.parse(readFileSync('inputs.json','utf8'))
async function run({id,scene,line,seconds,gap},port,modelName,paired){
 const cue=id.startsWith('H')?{id,project:'holdout',start:0,reveal:gap,gap,name:''}
                            :cues.find(c=>c.id==='V'+scene)
 const images=()=>frames[scene].map(im=>({type:'image_url',image_url:{url:'data:image/jpeg;base64,'+im}}))
 const fingerprint=createHash('sha256').update(JSON.stringify([cue.id,cue.gap,cue.start,cue.reveal,line,seconds,images()])).digest('hex')
 const calls=[],steps=[]
 const runTool=(name,fn)=>{
  if(name!=='safety_check')steps.push(name)
  return fn()
 }
 const client=(name,endpoint)=>async req=>{
  const meta={stage:req.stage,modelName:name,
   request:createHash('sha256').update(JSON.stringify(req)).digest('hex')}
  const started=performance.now()
  try{
   const {value,usage,ms}=await complete(req,name,endpoint)
   calls.push({...meta,ms,usage,output:value})
   if(!value)throw Error('Incomplete agent response')
   return value
  }catch(error){
   if(error.name==='TimeoutError')calls.push({...meta,ms:Math.round(performance.now()-started),
    usage:null,output:null,timeout:true})
   throw error
  }
 }
 const chat=client(modelName,port)
 const secondOpinion=paired?client(secondaryName,secondaryPort):undefined
 const start=performance.now()
 let decision
 try{
  decision=await decide({cue,line,seconds,images,chat,secondOpinion,runTool})
 }catch(error){
  if(error.name!=='TimeoutError'&&error.message!=='Incomplete agent response')throw error
  decision={steps,inspections:[],proposed:'HOLD',reason:'incomplete',overridden:false,action:'HOLD'}
 }
 console.log(JSON.stringify({id,modelName,fingerprint,...decision,seconds:Math.round(performance.now()-start)/1000,calls}))
}
if(secondaryPort)await run(cases[0],secondaryPort,secondaryName,false)
for(const item of cases)await run(item,port,modelName,secondaryPort&&item.id!=='warmup')
