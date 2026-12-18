import {time,descriptions} from './export.js'
const $=s=>document.querySelector(s)
const {cues,hosted}=await (await fetch('/cues')).json()
const key='unspoiled.charade.v1'
const approvals=JSON.parse(localStorage.getItem(key)||'{}')
const video=$('video'),line=$('#line'),take=$('#take'),message=$('#message')
let index=0,cue,version=0,result
const buttons=cues.map((c,i)=>{
 const button=document.createElement('button')
 button.title=c.title
 button.onclick=()=>select(i)
 const image=new Image()
 image.src='/'+c.id+'.jpg'
 image.alt=c.title
 button.append(image,document.createElement('span'))
 $('.strip').append(button)
 return button
})
function refresh(){
 const count=Object.keys(approvals).length
 $('#progress').textContent=count+' / '+cues.length+' approved'
 $('#export').disabled=!count
 $('#undo').hidden=!approvals[cue.id]
 buttons.forEach((button,i)=>{
  button.setAttribute('aria-current',i===index)
  button.lastChild.textContent=(approvals[cues[i].id]?'✓ ':'')+String(i+1).padStart(2,'0')
 })
}
function invalidate(){
 version++
 result=null
 video.pause()
 video.removeAttribute('src')
 video.load()
 $('#approve').disabled=true
 $('#results').replaceChildren()
 $('#trace').textContent=''
 message.textContent='Render this draft to check it.'
 $('#generate').disabled=$('#render').disabled=false
}
function select(i){
 index=i
 cue=cues[i]
 $('#scene').textContent=cue.title
 $('#position').textContent='CUE '+(i+1)+'  /  '+time(cue.start)+'  ·  '+cue.gap.toFixed(2)+'s'
 $('#prev').disabled=!i
 $('#next').disabled=i===cues.length-1
 video.poster='/'+cue.id+'.jpg'
 take.value=approvals[cue.id]?'custom':'short'
 line.value=approvals[cue.id]?.text??cue.takes.short
 refresh()
 const b=buttons[i]
 $('.strip').scrollLeft=b.offsetLeft-buttons[0].offsetLeft-100
 render(false,false)
}
function change(){
 if(approvals[cue.id]){
  delete approvals[cue.id]
  save()
 }
 invalidate()
}
function save(){
 localStorage.setItem(key,JSON.stringify(approvals))
 refresh()
}
line.oninput=()=>{take.value='custom';change()}
take.onchange=()=>{line.value=cue.takes[take.value];change();render(false,false)}
$('#prev').onclick=()=>select(index-1)
$('#next').onclick=()=>select(index+1)
$('#render').onclick=()=>render(false,true)
$('#generate').onclick=()=>{change();render(true,false)}
async function render(live,play){
 invalidate()
 const current=version
 $('#generate').disabled=$('#render').disabled=true
 message.textContent=live?'Generating from three film frames…':'Mixing preview…'
 try{
  const response=await fetch('/evaluate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:cue.id,text:line.value.trim(),live})})
  if(!response.ok)throw Error(response.status===400?'Use one plain-text line with no brackets.':live?'Live generation failed. Check the local model or choose a saved take.':'Render failed. Check the voice service and retry.')
  const data=await response.json()
  if(current!==version)return
  result=data
  if(live)take.value='live'
  line.value=data.text
  const ok=Object.values(data.checks).every(Boolean)
  message.textContent=(data.first?'Rewritten from '+data.first.seconds+'s. ':'')+(ok?'Listen and verify the action.':'Held for correction.')
  const labels={identity:['Protected names','Clear','Early name'],timing:['Voice / window',data.seconds.toFixed(2)+'s / '+cue.gap.toFixed(2)+'s'],dialogue:['Speech overlap','None detected','Possible overlap'],sentence:['Ending','Punctuated','Check sentence']}
  for(const [k,passed] of Object.entries(data.checks)){
   const row=document.createElement('div'),value=document.createElement('b')
   const [name,good,bad]=labels[k]
   value.textContent=passed?good:bad||good
   if(!passed)value.className='bad'
   row.append(name,value)
   $('#results').append(row)
  }
  $('#trace').textContent=(hosted?'Sentry configured':'Local SDK')+' · '+data.trace+(data.first?' · First attempt — '+data.first.text:'')
  video.src='/'+data.trace+'.mp4'
  video.oncanplay=()=>{if(current===version)$('#approve').disabled=!ok}
  video.onerror=()=>{if(current===version){message.textContent='Preview unavailable.';$('#approve').disabled=true}}
  if(play)video.play().catch(()=>{if(current===version)message.textContent='Press play on the video to listen.'})
 }catch(e){if(current===version)message.textContent=e.message}
 finally{if(current===version)$('#generate').disabled=$('#render').disabled=false}
}
$('#approve').onclick=()=>{
 if(!result||!Object.values(result.checks).every(Boolean)||result.text!==line.value)return
 approvals[cue.id]={text:result.text,seconds:result.seconds}
 save()
 message.textContent='Approved and saved in this browser.'
}
$('#undo').onclick=()=>{delete approvals[cue.id];save();message.textContent='Approval removed.'}
$('#export').onclick=()=>{
 const out=descriptions(cues,approvals)
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([out],{type:'text/vtt'}))
 a.download='charade-descriptions.vtt'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
select(0)
