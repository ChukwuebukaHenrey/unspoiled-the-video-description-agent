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
// Match whole words and punctuation-linked names in either spelling. Keep
// the individual aliases, but never join adjacent words across a space.
const nameWord=/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’‘.\u2010\u2011-][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu
function variants(word){
 // U+02BC is a modifier letter and therefore also appears inside a word.
 const plain=word.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/\u02bc/gu,"'")
 const parts=plain.match(/[\p{L}\p{N}]+/gu)||[]
 if(parts.length<2)return parts
 // A possessive can follow a compound name. Do not turn “she’ll” into “Shell”.
 const joined=plain.replace(/['’‘](?:s|ll|re|ve|d|m|t)$/u,'').replace(/[^\p{L}\p{N}]/gu,'')
 // The initials in A.J. belong together. The article “a” is still usable.
 return [...parts.filter(p=>p.length>1),joined]
}
const nameWords=text=>text.normalize('NFKC').match(nameWord)||[]
export function nameGuard(name=''){
 const reserved=new Set(nameWords(name).flatMap(variants))
 const matches=word=>variants(word).some(part=>reserved.has(part))
 return {
  contains:text=>reserved.size>0&&nameWords(text).some(matches),
  redact:text=>text.normalize('NFKC').replace(nameWord,word=>matches(word)?'…':word)
 }
}
export function check(c,text,seconds){
 const early=(c.project?[c]:cues).some(x=>c.start<x.reveal&&nameGuard(x.name).contains(text))
 return {
  identity:!early, timing:seconds>0 && seconds<=c.gap,
  dialogue:c.speech===undefined || seconds<=c.speech,
  sentence:/[\p{L}\p{N}]/u.test(text.normalize('NFKC')) && /[.!?]$/.test(text.trim())
 }
}
