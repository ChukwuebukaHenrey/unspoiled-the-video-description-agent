import {survey} from './story-tools.mjs'
import {inspectObjects,inspectDisputes} from './story-contact.mjs'
import {direct} from './story.mjs'
import {reviewStory} from './story-review.mjs'
import {finalizeStory} from './story-final.mjs'

// Browser uploads and private GPU runs use precisely the same observation,
// investigation and review steps. Each analysis starts with an empty ledger.
export async function analyzeStory(dir,{progress,stop=()=>false,traces=[]}={}){
 const options={progress,stop}
 const step=async task=>{
  if(stop())throw Error('Stopped')
  const result=await task()
  traces.push(result.trace)
  return result
 }
 const surveyData=await step(()=>survey(dir,options))
 const ledger=await step(()=>inspectObjects(dir,surveyData,options))
 const planned=await step(()=>direct(dir,surveyData,options))
 const contacts=await step(()=>inspectDisputes(dir,surveyData,ledger,options))
 const checked=await step(()=>reviewStory(dir,surveyData,planned,{...options,contacts}))
 const suggestions=await step(()=>finalizeStory(dir,surveyData,planned,checked))
 return {survey:surveyData,ledger,planned,contacts,checked,suggestions,traces}
}
