import windows from './data/windows.json' with {type:'json'}
import vad from './data/voice-detection.json' with {type:'json'}
import examples from './data/takes.json' with {type:'json'}
const names=['Snowy terrace','The struggle','A brief kiss','Dinner outside','Leaving the table','Under the lights','In the car','On the ledge','At the desk','The telephone','In the office']
export const cues=windows.map(([start,end,appearance,name,reveal],i)=>({
 id:'V'+i,title:names[i],start,gap:Math.round((end-start)*1000)/1000,
 appearance,name,reveal,takes:examples['V'+i],speech:vad['V'+i].find(t=>t>=0)
})).sort((a,b)=>a.start-b.start)
export function context(c){
 return {appearance:c.appearance,gapSeconds:c.gap,...(c.name&&c.start>=c.reveal?{name:c.name}:{})}
}
const tokens=text=>text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
export function check(c,text,seconds){
 const words=tokens(text)
 const early=(c.project?[c]:cues).some(x=>c.start<x.reveal && tokens(x.name).some(w=>words.includes(w)))
 return {
  identity:!early, timing:seconds>0 && seconds<=c.gap,
  dialogue:c.speech===undefined || seconds<=c.speech,
  sentence:words.length>0 && /[.!?]$/.test(text.trim())
 }
}
