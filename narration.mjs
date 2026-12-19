import {context} from './policy.mjs'

// This is a writing target only. Measured audio is still the hard limit.
export function wordBudget(cue,retry=false){
 const available=Math.min(cue.speech??cue.gap,cue.gap)
 return Math.max(2,Math.floor(available*(retry?1.8:2.45)))
}

export function draftRequest(cue,images,retry=false){
 // Do not anchor the rewrite to an unverified first attempt.
 const instruction=[
  'Three film frames in order. Write one natural present-tense sentence for a blind viewer.',
  'Use at most '+wordBudget(cue,retry)+' words, including articles. Start with a person or pronoun.',
  'Describe the most important clearly visible change. Check who holds what at the end.',
  'Shots can cut. Do not assume that different people across a cut are the same person.',
  'If an object or movement is unclear, describe a simple visible pose or gaze instead.',
  'Avoid guesses, intentions, names, camera language and background details.',
  retry?'The last take overran. Use just a subject and a short verb phrase.':'',
  'Only output the sentence, with punctuation. Timing and context: '+JSON.stringify(context(cue))
 ].filter(Boolean).join(' ')
 return [{type:'text',text:instruction},...images.flatMap((frame,index)=>[
  {type:'text',text:['Start','Middle','End'][index]},frame
 ])]
}

export function previewFilter(seconds){
 if(!Number.isFinite(seconds)||seconds<=0)throw Error('Invalid speech length')
 // Ease the original audio back up inside the gap, before dialogue resumes.
 const release=Math.min(0.12,seconds/2)
 return "[0:a]volume='clip(0.45+0.55*(t-"+(seconds-release).toFixed(4)+")/"+release+",0.45,1)':eval=frame[film];"+
  '[film][1:a]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.94:level=false:latency=1[a]'
}
