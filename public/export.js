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
