export const time=t=>new Date(Math.round(t*1000)).toISOString().slice(11,23)
export function descriptions(cues,approved){
 let out='WEBVTT\n\n'
 for(const c of cues){
  const a=approved[c.id]
  if(!a||typeof a.text!=='string'||!a.text.trim()||/[\r\n]/.test(a.text)||
    !Number.isFinite(a.seconds)||a.seconds<=0||a.seconds>c.gap||a.seconds>c.speech)continue
  const text=a.text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  out+=time(c.start)+' --> '+time(c.start+a.seconds)+'\n'+text+'\n\n'
 }
 return out
}

// An exact repeat in consecutive pauses can narrate one action twice.
// Warn about it, while allowing an editor to confirm a deliberate repetition.
export function repeatsNearby(cues,index,text,lookup){
 const normalize=s=>s?.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ')
 const line=normalize(text)
 return !!line&&[index-1,index+1].some(i=>{
  if(!cues[i])return false
  const before=cues[Math.min(i,index)],after=cues[Math.max(i,index)]
  return after.start-before.start-before.gap<=5&&normalize(lookup(cues[i].id))===line
 })
}
