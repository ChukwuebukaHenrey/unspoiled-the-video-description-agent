import {uploadEnabled,disabledMessage,confirmUpload} from './transfer-policy.js'
const $=s=>document.querySelector(s)
const status=$('#status'),form=$('#upload-clip'),review=$('#review'),film=$('#film')
const make=$('#make'),message=$('#message')
const output=$('#output'),retry=$('#retry-progress')
const playbackStatus=$('#playback-status')
const preview=document.createElement('video')
preview.id='shot-preview'
preview.playsInline=true
preview.setAttribute('aria-hidden','true') // The shot button controls this inline preview.
const uploadButton=form.querySelector('button'),fileInput=$('#file')
const compute=$('#compute-option'),gpu=$('#gpu'),remoteNote=$('#remote-note')
const samples=$('#samples'),exampleButtons=[...samples.querySelectorAll('[data-example]')]
const receiptForm=$('#receipt-form'),archive=$('#archive'),receiptMessage=$('#receipt-message')
let id,loaded=false,timer,activeShot,rendering=false,pollRevision=0
const blocked=button=>button.getAttribute('aria-disabled')==='true'
function setBlocked(button,value){
 if(value)button.setAttribute('aria-disabled','true')
 else button.removeAttribute('aria-disabled')
}
function announce(region,text){
 if(region.textContent!==text)region.textContent=text
}
function bindPlayback(video,button,notice,title,failure){
 let rejected=false,revision=0
 function sync(){
  if(button.hidden)return
  const action=rejected||video.error?'Retry':video.ended?'Replay':!video.paused?'Pause':video.currentTime>0?'Resume':'Play'
  announce(button,action+' '+title)
 }
 function failed(){
  if(button.hidden)return
  rejected=true
  sync()
  announce(notice,failure)
 }
 for(const event of ['play','pause','ended','seeked','loadedmetadata','emptied'])video.addEventListener(event,sync)
 video.addEventListener('error',failed)
 video.addEventListener('playing',()=>{
  if(button.hidden||video.paused||video.error)return
  rejected=false
  sync()
  announce(notice,'')
 })
 button.onclick=async()=>{
  if(button.hidden)return
  const attempt=++revision
  if(!video.paused&&!video.ended&&!video.error){
   video.pause()
   sync()
   return
  }
  if(video.error)video.load()
  try{
   if(video.ended)video.currentTime=0
   rejected=false
   const starting=video.play()
   sync()
   await starting
  }catch(error){
   if(attempt===revision&&error.name!=='AbortError')failed()
  }
 }
 return source=>{
  if(video.getAttribute('src')===source)return
  revision++
  rejected=false
  announce(notice,'')
  button.hidden=video.hidden=!source
  announce(button,'Play '+title)
  if(source)video.src=source
  else{
   video.pause()
   video.removeAttribute('src')
   video.load()
  }
 }
}
const setOriginalSource=bindPlayback(film,$('#play-original'),$('#film-status'),'original clip','The original clip could not play. Try again.')
const setMixSource=bindPlayback(output,$('#play-mix'),$('#output-status'),'reviewed mix','The reviewed mix could not play. Try again or use the download links.')
$('.skip').onclick=e=>{
 e.preventDefault()
 $('#story-main').focus()
}
const base=()=>'/stories/'+id
const json=async(path,options,allowEmptyAccepted=false)=>{
 const response=await fetch(path,options).catch(()=>{throw Error('Could not reach the workspace. Check your connection and try again.')})
 if(allowEmptyAccepted&&response.status===202)return
 const data=await response.json().catch(()=>null)
 if(!response.ok||!data)throw Object.assign(Error(data?.error||'Clip unavailable. Try again.'),{status:response.status})
 return data
}
// Permission applies to one upload. Never persist or restore it with the
// listening preferences, including on a browser back/forward restoration.
function clearCompute(){
 gpu.checked=false
 gpu.disabled=compute.hidden||!fileInput.files.length||blocked(uploadButton)
}
fileInput.addEventListener('change',clearCompute)
window.addEventListener('pageshow',clearCompute)
uploadEnabled.then(enabled=>{
 if(!enabled){
  const notice=document.createElement('p')
  notice.textContent=disabledMessage
  const link=document.createElement('a')
  link.href='/watch'
  link.textContent='Open voice player'
  notice.append(' ',link)
  form.prepend(notice)
  for(const field of form.querySelectorAll('input, button'))field.disabled=true
 }
})
json('/stories/compute').then(config=>{
 compute.hidden=config.kaggle!==true
 clearCompute()
 for(const button of exampleButtons)
  button.hidden=!Array.isArray(config.samples)||!config.samples.includes(button.dataset.example)
 samples.hidden=!!id||exampleButtons.every(button=>button.hidden)
}).catch(()=>{}) // Optional service. CPU analysis stays available.
function busy(value){
 setBlocked(uploadButton,value)
 for(const button of exampleButtons)setBlocked(button,value)
 clearCompute()
}
for(const button of exampleButtons)button.onclick=async()=>{
 if(id||blocked(button)||button.hidden)return
 busy(true)
 announce(status,'Opening the saved example…')
 try{
  const data=await json('/stories/example/'+button.dataset.example,
   {method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
  history.replaceState(null,'','#'+data.id)
  open(data.id,true)
 }catch(e){announce(status,e.message);busy(false)}
}
for(const [field,key] of [['#mode','unspoiled.mode'],['#voice','unspoiled.narrator']]){
 const el=$(field)
 try{const saved=localStorage.getItem(key);if([...el.options].some(o=>o.value===saved))el.value=saved}catch{}
 el.onchange=()=>{try{localStorage.setItem(key,el.value)}catch{}}
}
const fragment=id=>$(id).content.firstElementChild.cloneNode(true)
let cueNumber=0
function describeCue(row){
 const side=row.querySelector('.side-check'),lineError=row.querySelector('.line-error'),timeError=row.querySelector('.time-error')
 for(const [field,notices] of [['.line',[lineError,side]],['.seen',[timeError]],['[type=checkbox]',[side]]]){
  const control=row.querySelector(field)
  const ids=notices.filter(notice=>!notice.hidden).map(notice=>notice.id).join(' ')
  if(!ids)control.removeAttribute('aria-describedby')
  else if(control.getAttribute('aria-describedby')!==ids)control.setAttribute('aria-describedby',ids)
 }
}
function cueError(row,field,text){
 const control=row.querySelector(field)
 const notice=row.querySelector(field==='.line'?'.line-error':'.time-error')
 notice.hidden=!text
 notice.textContent=text
 if(text)control.setAttribute('aria-invalid','true')
 else control.removeAttribute('aria-invalid')
 describeCue(row)
 if(text){
  if(document.activeElement===control)announce(message,text)
  else control.focus()
 }
}
function insert(section,e,blank=false,lead=false){
 const row=fragment('#cue'),time=row.querySelector('.seen'),line=row.querySelector('.line')
 const check=row.querySelector('[type=checkbox]')
 const action=lead?'approach':e.lead&&!blank?'handoff':'action '+(section.querySelectorAll('.cue').length+1)
 const label='Shot '+(e.index+1)+', '+action
 row.setAttribute('aria-label',label)
 row.dataset.index=e.index
 if(lead)row.dataset.phase='lead'
 else if(e.lead&&!blank)row.dataset.phase='handoff'
 if(row.dataset.phase)row.querySelector('.line-label').textContent=lead?'Approach description':'Handoff description'
 for(const control of row.querySelectorAll('input,select')){
  control.setAttribute('aria-label',control.closest('label').querySelector('span').textContent+', '+label)
 }
 time.min=e.begin
 time.max=(e.end-.001).toFixed(3)
 time.value=blank?e.begin:e.seen
 line.value=blank?'':e.line||''
 const side=row.querySelector('.side-check')
 const number=++cueNumber
 side.id='side-check-'+number
 row.querySelector('.line-error').id='line-error-'+number
 row.querySelector('.time-error').id='time-error-'+number
 const flagSide=()=>{side.hidden=!/\b(?:left|right)[ -](?:hand(?:ed)?|arm|palm|wrist|fingers?|fist|glove|elbow)\b|\b(?:switches|changes) hands\b|\b(?:other|opposite) hand\b/i.test(line.value)}
 flagSide()
 describeCue(row)
 row.querySelector('.priority').value=e.priority||'main'
 for(const input of row.querySelectorAll('input:not([type=checkbox]),select'))input.oninput=()=>{
  if(input===line)flagSide()
  cueError(row,'.line','')
  cueError(row,'.seen','')
  if(check.checked)announce(message,label+' changed. Check the line again to include it.')
  check.checked=false
 }
 check.oninput=()=>{
  if(check.checked)return
  cueError(row,'.line','')
  cueError(row,'.seen','')
 }
 section.querySelector('.add').before(row)
 if(blank)line.focus()
}
const checked=()=>[...review.querySelectorAll('[type=checkbox]:checked')].map(el=>el.closest('.cue'))
function entries(rows){
 return rows.map(c=>({
  index:Number(c.dataset.index),line:c.querySelector('.line').value.trim(),seen:c.querySelector('.seen').valueAsNumber,
  priority:c.querySelector('.priority').value,approved:true,phase:c.dataset.phase
 }))
}
function update(){
 const count=checked().length
 make.disabled=!rendering&&!count&&document.activeElement!==make
 setBlocked(make,rendering||!count)
 const label='Mix checked lines ('+count+')'
 if(make.textContent!==label)make.textContent=label
}
make.onblur=()=>{if(!rendering&&!checked().length)make.disabled=true}
review.oninput=e=>{
 if(e.target.type==='checkbox'&&!rendering)announce(message,'')
 update()
}
film.onplay=()=>{output.pause();preview.pause()}
output.onplay=()=>{film.pause();preview.pause()}
preview.onplay=()=>{film.pause();output.pause()}
function shotAction(shot,playing){
 const label=playing?'Pause shot':'Play shot'
 shot.button.textContent=label
 shot.button.setAttribute('aria-label',label+' '+shot.number)
}
function finishShot(text){
 shotAction(activeShot,false)
 activeShot=null
 announce(playbackStatus,text)
}
async function playShot(shot){
 if(activeShot===shot){
  finishShot('Shot '+shot.number+' paused.')
  preview.pause()
  return
 }
 if(activeShot)shotAction(activeShot,false)
 activeShot=shot
 shotAction(shot,true)
 shot.notice.hidden=true
 if(preview.parentElement!==shot.card)shot.notice.before(preview)
 if(!preview.hasAttribute('src'))preview.src=base()+'/film.mp4'
 else if(preview.error)preview.load()
 try{
  preview.currentTime=shot.begin
  await preview.play()
  if(activeShot===shot)announce(playbackStatus,'Playing shot '+shot.number+'.')
 }catch{
  if(activeShot===shot)shotError()
 }
}
function shotError(){
 const notice=activeShot.notice
 const text='Could not play shot '+activeShot.number+'. Try again or use the original clip player.'
 notice.hidden=false
 notice.textContent=text
 finishShot(text)
}
preview.onerror=()=>{if(activeShot)shotError()}
preview.onpause=()=>{
 if(!activeShot||!preview.paused)return
 if(preview.error)shotError()
 else finishShot('Shot '+activeShot.number+(preview.ended?' finished.':' paused.'))
}
preview.ontimeupdate=()=>{
 if(activeShot&&preview.currentTime>=activeShot.end){
  finishShot('Shot '+activeShot.number+' finished.')
  preview.pause()
 }
}
function showEvents(events){
 for(const e of events){
  const card=fragment('#shot')
  card.querySelector('h3').textContent='Shot '+(e.index+1)+' · '+e.begin.toFixed(2)+' to '+e.end.toFixed(2)+' seconds'
  const shot={card,button:card.querySelector('.seek'),notice:card.querySelector('.shot-error'),number:e.index+1,begin:e.begin,end:e.end}
  shotAction(shot,false)
  card.querySelector('.add').setAttribute('aria-label','Add another action to shot '+(e.index+1))
  shot.button.onclick=()=>playShot(shot)
  const label={PROPOSE:'Suggested line. Check the action before mixing.',QUIET:'The agent chose silence.',HOLD:'Needs review. No line selected.'}
  const reason={
   verified_fact:'Check the object and the direction it moves.',
   not_confirmed:'The second view could not verify the draft.',
   agent_choice:'The agent did not find a clear enough action.',
   trajectory_uncertain:'The views did not establish the movement clearly enough to describe it.',
   speech_only:'The only reported action was speaking.',
   unverified_work:'The views did not confirm how the object was used.',
   observed_contact:'Check which person holds the item at the end.',
   observed_work:'Check the tool, what it acts on and the direction of the movement.',
   observed_participants:'Check who started the action and who still holds the object.',
   observed_posture:'Check when the new posture becomes visible.',
   observed_lift:'Check that the object rises before the holder extends it.',
   missing_observer:'There was no usable second view of this object.',
   unconfirmed_release:'Check whether the first person let go.',
   repeated_transfer:'Check whether the same exchange is shown twice.',
   no_movement:'The reviewers could not confirm a new action.',
   verified_possession:'Both views show who holds the item. Check how it got there.',
   verified_reach:'Check who reaches for the item and what stays in the other person’s hands.',
   unconfirmed_subject:'The views did not agree on who or what was in the shot.',
   different_state:'The views disagree on whether the item changed hands.',
   unsupported_line:'The object description needs a second look.',
   different_implement:'Check which object was used and which was held.',
   single_view:'Only one model could read the shot. Please check the film.',
   camera_only:'Only a camera movement was reported.',
   cosmetic_revision:'The second view repeated an unverified claim.',
   different_object:'The offered object differs from what is received in the next shot.',
   transfer_unconfirmed:'The models disagree on what changed hands.',
   posture_unconfirmed:'Check whether the person completed the movement.',
   incidental_motion:'A small movement during dialogue was left quiet.',
   opening_posture:'The opening frame already shows the pose.',
   unconfirmed_prop:'The object being held may have changed. Verify its identity.',
   posture_only:'The body movement was kept without an uncertain second action.',
   review_unavailable:'The visual reviewer was unavailable.'
  }[e.reason]||''
  const action=card.querySelector('.action')
  action.textContent=label[e.decision]+' '+reason
  if(e.steps?.length){
   const details=document.createElement('details')
   const summary=document.createElement('summary')
   summary.textContent='How the agent checked shot '+(e.index+1)
   const tools=document.createElement('ol')
   for(const step of e.steps){
    const item=document.createElement('li')
    item.textContent=step.replaceAll('_',' ')
    tools.append(item)
   }
   details.append(summary,tools)
   action.after(details)
  }
  if(e.lead){
   card.querySelector('.action').textContent+=' Review the approach and handoff separately.'
   insert(card,e.lead,false,true)
  }
  insert(card,e)
  card.querySelector('.add').onclick=()=>insert(card,e,true)
  $('#events').append(card)
 }
 loaded=true
}
function showMix(mix){
 const result=$('#result')
 result.hidden=false
 const skipped=mix.skipped.map(s=>(s.index+1)+(s.phase==='lead'?' (approach)':''))
 $('#summary').textContent=mix.mode+' · '+mix.voice+' · '+mix.count+(mix.count===1?' line':' lines')+' · '+(mix.extra/24).toFixed(2)+' seconds added.'+
  (skipped.length?' No safe space in shot'+(skipped.length===1?' ':'s ')+skipped.join(', ')+'.':'')
 const restoreFocus=!mix.key&&result.contains(document.activeElement)
 $('.downloads').hidden=!mix.key
 const url=mix.key?base()+'/'+mix.key:null
 setMixSource(url&&url+'.mp4')
 if(!mix.key){
  for(const link of document.querySelectorAll('[data-type]'))link.removeAttribute('href')
  if(restoreFocus)$('#mix-title').focus()
  return
 }
 for(const link of document.querySelectorAll('[data-type]')){
  link.href=url+'.'+link.dataset.type
  link.download='Unspoiled-'+mix.mode+'.'+link.dataset.type
 }
}
function showReceipt(receipt){
 // Only an authenticated owner can retrieve the archive. The server
 // provides numeric identifiers, never the origin or full URL.
 const {run,artifact}=receipt||{}
 const valid=[run,artifact].every(value=>Number.isSafeInteger(value)&&value>0)
 const url=valid?'https://github.com/ChukwuebukaHenrey/unspoiled-gpu/actions/runs/'+run+'/artifacts/'+artifact:null
 const link=$('#receipt-link')
 if(link.getAttribute('href')===url)return
 receiptForm.reset()
 receiptMessage.textContent=''
 receiptForm.hidden=!valid
 if(valid)link.href=url
 else link.removeAttribute('href')
}
archive.onchange=()=>{receiptMessage.textContent=''}
receiptForm.onsubmit=async e=>{
 e.preventDefault()
 const button=receiptForm.querySelector('button'),file=archive.files[0],current=id
 if(!current||blocked(button)||receiptForm.hidden)return
 if(!file?.size||file.size>4500000||!(/\.zip$/i.test(file.name))){
  announce(receiptMessage,'Choose the original nonempty result ZIP up to 4.5 MB.')
  archive.focus()
  return
 }
 if(!await uploadEnabled){announce(receiptMessage,disabledMessage);return}
 if(!confirmUpload('the result ZIP, which may include private descriptions'))return
 // A pending progress request may still have the previous stage. Avoid
 // replacing a new review with that older result after this upload.
 clearTimeout(timer)
 pollRevision++
 setBlocked(button,true)
 archive.disabled=true
 announce(receiptMessage,'Checking the result ZIP…')
 try{
  await json(base()+'/result',{method:'POST',redirect:'error',headers:{'Content-Type':'application/zip','X-Unspoiled-Upload':'allow'},body:file},true)
  if(current!==id)return
  announce(receiptMessage,'Result received. Checking progress…')
  await poll()
 }catch(e){
  if(current!==id)return
  announce(receiptMessage,e.message)
  timer=setTimeout(poll,2400)
 }finally{setBlocked(button,false);archive.disabled=false}
}
async function poll(){
 const current=id,revision=++pollRevision
 clearTimeout(timer)
 setBlocked(retry,true)
 try{
  const state=await json(base())
  if(current!==id||pollRevision!==revision)return
  const focused=document.activeElement
  const retryFocused=focused===retry,receiptFocused=receiptForm.contains(focused)
  retry.hidden=true
  setBlocked(retry,false)
  setOriginalSource(base()+'/film.mp4')
  $('#project').hidden=false
  const {stage,current:i,total:n,error,traces}=state
  $('#sample-note').hidden=state.sample!==true
  const example=state.sample===true&&exampleButtons.find(button=>button.dataset.example===state.example)
  announce($('#clip-title'),example?.textContent||'Original clip')
  for(const credit of document.querySelectorAll('[data-credit]'))credit.hidden=!!example&&credit.dataset.credit!==state.example
  remoteNote.hidden=state.sample===true||state.compute!=='kaggle'
  showReceipt(stage==='gpu_result'&&!remoteNote.hidden?state.receipt:null)
  if(remoteNote.hidden)$('#erase').removeAttribute('aria-describedby')
  else $('#erase').setAttribute('aria-describedby','remote-note')
  const delivery=state.sample===true?'':state.traceDelivery==='incomplete'?'Some traces may be missing from Sentry.':
   state.traceDelivery==='local'?'Local timing only. These traces stay in this workspace.':''
  $('#trace-delivery').hidden=!delivery
  $('#trace-delivery').textContent=delivery
  $('#traces').textContent=(traces||[]).join(' · ')
  const mixing=rendering
  rendering=stage==='render'
  const empty=stage==='ready'&&!state.output&&!state.events?.some(e=>e.line||e.lead?.line)
  const progress={scan:'Looking for movement…',observe:'Inspecting shot '+(i+1)+' of '+n+'…',
   gpu_prepare:'Preparing the clip for Kaggle…',
   gpu_queue:'Requesting a private Kaggle GPU job…',
   gpu_collect:'Waiting for Kaggle to finish. This can take several minutes.',
   gpu_result:'Kaggle finished. Import the private result to continue.',
   gpu_verify:'Checking the clip and GPU results before review…',
   track:'Tracking objects, view '+(i+1)+' of '+n+'…',resolve:'Checking who holds each item, view '+(i+1)+' of '+n+'…',
   direct:'Choosing tools for shot '+(i+1)+' of '+n+'…',
   ready:empty?'The agent suggested no lines. Play a shot to add your own description or leave it quiet.':'Review the suggestions before mixing.',
   check:'Checking draft against film, shot '+(i+1)+' of '+n+'…',render:'Measuring speech and mixing descriptions…',failed:error}[stage]||'Checking progress…'
  if(rendering&&loaded)announce(message,progress)
  else announce(status,progress)
  update()
  if(stage==='ready'){
   const firstReview=!loaded
   if(firstReview)showEvents(state.events)
   review.hidden=false
   if(state.output)showMix(state.output)
   const resultMessage=error||(state.output?.key?'Mix complete. Results follow.':state.output?'No lines fit. Try a shorter line or Extended mode.':'')
   if(mixing||!state.output?.key)announce(message,resultMessage)
   if(firstReview&&(focused===status||retryFocused||receiptFocused))$('#review-title').focus()
   else if(mixing&&(focused===make||retryFocused||focused===message)){
    if(state.output?.key&&!error)$('#mix-title').focus()
    else if(resultMessage)message.focus()
   }else if(retryFocused)status.focus()
   return
  }
  if(retryFocused)(rendering&&loaded?message:status).focus()
  if(receiptFocused&&receiptForm.hidden)status.focus()
  if(stage==='failed'){
   output.pause()
   preview.pause()
   review.hidden=$('#result').hidden=true
   if(review.contains(focused)||$('#result').contains(focused))status.focus()
   return
  }
  timer=setTimeout(poll,2400)
 }catch(e){
  if(current!==id||pollRevision!==revision)return
  if(e.status===404)return unavailable()
  const notice=loaded?message:status
  announce(notice,'Could not check progress. Check again without reloading to keep your edits.')
  if(notice.nextElementSibling!==retry)notice.after(retry)
  retry.hidden=false
  setBlocked(retry,false)
 }
}
retry.onclick=()=>{if(!blocked(retry))poll()}
function unavailable(){
 clearTimeout(timer)
 id=null
 history.replaceState(null,'','/story')
 activeShot=null
 setOriginalSource(null)
 setMixSource(null)
 preview.pause()
 preview.removeAttribute('src')
 preview.load()
 preview.remove()
 rendering=loaded=false
 $('#events').replaceChildren()
 for(const link of document.querySelectorAll('[data-type]'))link.removeAttribute('href')
 $('#traces').textContent=message.textContent=$('#summary').textContent=playbackStatus.textContent=''
 $('#project').hidden=review.hidden=$('#result').hidden=retry.hidden=true
 showReceipt(null)
 form.hidden=false
 samples.hidden=exampleButtons.every(button=>button.hidden)
 busy(false)
 status.after(retry)
 announce(status,'This clip is no longer available. Choose another MP4 to start again.')
 status.focus()
}
function open(job,initiated=false){
 id=job
 const focused=document.activeElement
 const opening=initiated&&(focused===document.body||form.contains(focused)||samples.contains(focused))
 form.hidden=samples.hidden=true
 announce(status,'Checking progress…')
 if(opening)status.focus()
 poll()
}
const protectedName=$('#protected'),reveal=$('#reveal')
protectedName.oninput=reveal.oninput=()=>protectedName.setCustomValidity('')
protectedName.oninvalid=reveal.oninvalid=()=>{form.querySelector('details').open=true}
form.onsubmit=async e=>{
 e.preventDefault()
 if(id||blocked(uploadButton))return
 const policy={name:protectedName.value.trim(),reveal:reveal.valueAsNumber}
 if(!policy.name&&Number.isFinite(policy.reveal)){
  form.querySelector('details').open=true
  protectedName.setCustomValidity('Enter the name to protect or clear the first safe time.')
  protectedName.reportValidity()
  return
 }
 const file=fileInput.files[0]
 if(!file?.size||file.size>40*1024*1024||!(/\.mp4$/i.test(file.name)||file.type==='video/mp4')){
  announce(status,'Choose a nonempty MP4 up to 40 MiB with audio.')
  fileInput.focus()
  return
 }
 if(!await uploadEnabled){announce(status,disabledMessage);return}
 const useGpu=!compute.hidden&&!gpu.disabled&&gpu.checked
 const remote=useGpu?' (a processed copy, sound and protected name will also go to GitHub and Kaggle and can remain there)':''
 if(!confirmUpload('the entire clip with audio and any protected name for review until you delete it'+remote))return
 const headers={'X-Unspoiled-Upload':'allow','Content-Type':'video/mp4','X-Policy':encodeURIComponent(JSON.stringify(policy))}
 if(useGpu)headers['X-Compute']='kaggle'
 busy(true)
 announce(status,'Checking clip and dialogue…')
 try{
  const data=await json('/stories',{method:'POST',redirect:'error',headers,body:file})
  history.replaceState(null,'','#'+data.id)
  open(data.id,true)
 }catch(e){
  const notice=e.status&&e.status<500?' Select Kaggle again to retry with a GPU.':
   ' A Kaggle job may already be running. Check Kaggle before trying again.'
  announce(status,e.message+(useGpu?notice:''))
  busy(false)
 }
}
review.onsubmit=async e=>{
 e.preventDefault()
 if(rendering)return
 // An unfinished, unchecked draft must not block approved lines.
 const rows=checked()
 if(!rows.length||rows.length>24){
  announce(message,'Check between 1 and 24 lines.')
  return
 }
 for(const row of rows){
  const line=row.querySelector('.line'),time=row.querySelector('.seen')
  const text=line.value.trim()
  if(!/[\p{L}\p{N}]/u.test(text)||!/[.!?]$/.test(text)){
   cueError(row,'.line','Write a description ending in a period, question mark or exclamation mark.')
   return
  }
  if(!time.validity.valid){
   cueError(row,'.seen','Enter a first visible time from '+time.min+' to '+time.max+' seconds, using up to three decimal places.')
   return
  }
 }
 rendering=true
 update()
 announce(message,'Mixing checked lines…')
 try{
  const body=JSON.stringify({rows:entries(rows),mode:$('#mode').value,voice:$('#voice').value})
  await json(base()+'/render',{method:'POST',headers:{'Content-Type':'application/json'},body})
  poll()
 }catch(e){
  if(e.status===404)return unavailable()
  rendering=false
  update()
  announce(message,e.message)
 }
}
$('#erase').onclick=async()=>{
 const warning=remoteNote.hidden?'':' This will not cancel a submitted Kaggle job or remove copies from GitHub or Kaggle.'
 if(!confirm('Delete this clip, its descriptions and all mixes from the workspace?'+warning))return
 try{
  await json(base(),{method:'DELETE'})
  clearTimeout(timer)
  id=null
  history.replaceState(null,'','/story')
  location.reload()
 }catch(e){
  if(e.status===404)return unavailable()
  announce(status,'Could not delete this clip. Try again.')
 }
}
const projectInLink=()=>/^#[a-f0-9]{32}$/.test(location.hash)?location.hash.slice(1):null
if(projectInLink())open(projectInLink())
// Following another private link in the same tab changes only the fragment.
// Start with a fresh form instead of leaving the previous clip on screen.
window.addEventListener('hashchange',()=>{if(projectInLink()!==(id||null))location.reload()})
