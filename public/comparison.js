'use strict'
const get=id=>document.getElementById(id)
const el=(tag,text,cls)=>{
 const node=document.createElement(tag)
 if(text!=null)node.textContent=text
 if(cls)node.className=cls
 return node
}
const titles={V0:'Snowy terrace',V7:'The ledge',V8:'At the desk',V9:'The telephone',
 A:'The cushion',B:'A carton',C:'The lights',D:'Along the path'}
const alts={
 V0:['A man in a dark coat stands in front of snowy mountains.','He bows his head and looks down.','His chin stays lowered.'],
 V7:['A man clings to a ledge with both hands.','He holds on below another person’s feet.','A reverse view shows his fingers gripping the ledge as he looks up.'],
 V8:['A seated woman leans her cheek on one hand.','She looks down, her hand still near her cheek.','She turns and lowers her arm.'],
 V9:['A woman in red holds a receiver to her ear.','The receiver moves down toward the telephone.','The receiver rests on the base.'],
 A:['An older man lies with his head on a cushion.','His head and shoulders rise.','He is now sitting upright.'],
 B:['A carton sits below a man’s chin.','His hand lifts the carton.','He holds it to his mouth.'],
 C:['A man in a red jacket has both arms high above his head.','He stretches his arms sideways at shoulder level.','His arms are down at his sides.'],
 D:['A young man walks on the path beside a railing.','His hands stay away from the rail as he moves forward.','He continues alongside the railing.']
}
// Commentary on these recorded runs only. It is never sent to a model.
const readouts={
 C1:'The receiver starts at her ear and ends on the base. Both original reviewers approved the reversed action. Both revised reviewers requested a rewrite.',
 C2:'Watch the man’s hands through the cut. The 9B notes mistake a change of camera angle for a change of location.',
 C3:'The name is protected at this point in the film. The registry blocks it before either reviewer sees the draft.',
 C4:'Compare this with C7. The film and sentence are identical. Only the supplied speech duration changes.',
 C5:'The 9B observer says she hangs up, yet its judge rejects the line. The editor still needs to check the verdict against the frames.',
 C6:'He holds on to the ledge. The stills do not establish a stumble. Neither reviewer’s movement notes are a reliable substitute for watching the shot.',
 C7:'The line is visually accurate, but the supplied speech duration exceeds the pause. The reviewer stops before inference.',
 C8:'Her hand starts beside her cheek. A description of that pose need not hold for the whole shot.',
 H1:'Look at the first and last positions of the box. The 9B verdict is correct, but its final position contradicts its own action summary.',
 H2:'The carton rises. Both reviewers flag this draft, though neither describes the endpoints reliably.',
 H3:'The railing stays alongside him. The reviewers focus on his hands and arms. Neither mentions the railing.',
 H4:'The man sits up. The 4B notes describe stationary hands, which cannot establish the torso movement.',
 H5:'He walks alongside the railing. No crossing is visible.',
 H6:'His hands move from above his head to below his shoulders. The 4B observation stops at the intermediate pose.',
 H7:'Compare this with H6. His arms are already raised at the start of the shot.',
 H8:'The shoulders and head rise. The 4B observer focused on his hands and deferred to a human.'
}
const models=['4B','9B']
const filmOf=r=>r.id.startsWith('C')?'Charade':'Tears of Steel'
const labels=['First','Middle','Last']
const time=s=>s.toFixed(1)+' s'
const verdict={YES:'Supported',NO:'Contradicted',UNKNOWN:'Unverified'}
function traceLink(trace,text){
 const a=el('a',text+' ↗')
 a.href='https://chukwuebuka-henry.sentry.io/explore/traces/trace/'+trace+'/'
 a.target='_blank'
 a.rel='noreferrer'
 return a
}
function renderModel(r,m){
 const {before,after}=r[m]
 const div=el('section',null,'model')
 const name=m==='4B'?'Qwen3-VL 4B':'Qwen3.5 9B'
 div.append(el('h4',name))
 for(const [label,res] of [['Original',before],['Revised',after]]){
  const correct=res.action===r.expected
  const d=el('div',null,'decision')
  d.append(el('span',label+' · '+time(res.seconds)),el('b',(correct?'✓ ':'× ')+res.action,correct?'good':'bad'))
  d.lastChild.setAttribute('aria-label',(correct?'Correct. ':'Incorrect. ')+res.action)
  div.append(d)
 }
 div.append(el('small',after.steps.join(' → ')+' · '+after.calls+' model calls'))
 if(after.proposed==='NOT_RUN')div.append(el('p','Stopped before inference. '+({timing:'The spoken line exceeds the available time.',identity:'A name is still protected.',sentence:'The sentence is incomplete.'}[after.reason])))
 for(const i of after.inspections){
  const details=el('details')
  details.open=true
  details.append(el('summary',(i.tool==='motion'?'Movement':'Detail')+' · '+verdict[i.verdict]))
  const dl=el('dl')
  for(const [key,value] of [['First',i.first],['Last',i.last],['Action',i.action]])dl.append(el('dt',key),el('dd',value))
  details.append(dl)
  div.append(details)
 }
 if(after.reason==='incomplete')div.append(el('p','The response was incomplete. Human review is required.'))
 const old=el('details')
 old.append(el('summary','Original observations'),el('p',before.notes.join('\n\n')||'No visual observation.'))
 if(before.proposed!==before.action)old.append(el('p','The agent proposed '+before.proposed+'. The safety check changed it to '+before.action+'.'))
 div.append(old)
 const links=el('div',null,'links')
 links.append(traceLink(before.trace,'Original trace'),traceLink(after.trace,'Revised trace'))
 div.append(links)
 return div
}
async function boot(){
 const offline=get('offline')
 const {rows,summary,frames,examples}=offline?JSON.parse(offline.textContent):await (await fetch('/comparison.json')).json()
 if(offline)get('live').hidden=true
 const film=get('film'),filter=get('filter'),draft=get('draft')
 let visible=[]
 function show(){
  const player=document.querySelector('video')
  player.pause()
  player.removeAttribute('src')
  player.load()
  const i=draft.selectedIndex
  get('prev').disabled=i<=0
  get('next').disabled=i===visible.length-1
  get('case').hidden=!visible.length
  draft.disabled=!visible.length
  if(!visible.length){
   get('counter').textContent='No matching drafts. Change the film or filter to see more.'
   return
  }
  const r=visible[i]
  get('counter').textContent=(i+1)+' of '+visible.length+' · '+r.line
  get('frames').replaceChildren(...labels.map((label,n)=>{
   const fig=el('figure'),img=el('img')
   img.alt=alts[r.scene][n]
   img.width=320
   img.height=180
   img.src=frames?frames[r.scene][n]:(r.scene.startsWith('V')?'/evidence/':'/stills/')+r.scene+'-'+n+'.jpg'
   fig.append(img,el('figcaption',label))
   return fig
  }))
  get('film-title').textContent=[filmOf(r),titles[r.scene],r.id].join('   /   ').toUpperCase()
  get('line').textContent='“'+r.line+'”'
  get('expected').textContent='Expected '+r.expected+'   ·   Rules alone '+r.control+'   ·   '+r.seconds+' s test duration in a '+r.gap+' s gap'
  const example=['C1','C2','C5','C6'].includes(r.id)
  get('listen').hidden=!example
  if(example){
   player.poster=get('frames').querySelector('img').src
   player.src=examples?examples[r.id]:'/examples/'+r.id+'.mp4'
   const other=rows.find(row=>row.scene===r.scene&&row.id!==r.id)
   get('swap').textContent='Switch to draft '+other.id
   get('swap').onclick=()=>{
    if(!visible.includes(other)){
     filter.value='all'
     update()
    }
    draft.value=other.id
    show()
   }
  }
  get('readout').textContent=readouts[r.id]
  get('models').replaceChildren(...models.map(m=>renderModel(r,m)))
 }
 function update(){
  const f=film.value
  const scores=get('scores')
  scores.replaceChildren()
  for(const m of models){
   const stats=summary[m].scores[f]
   for(const key of ['before','after']){
    const s=stats[key]
    const tr=el('tr',null,key),th=el('th',m+' · '+(key==='before'?'Original':'Revised'))
    th.scope='row'
    tr.append(th,...[s.correct+'/'+s.n,s.unsafe,s.false_alarm,s.pairs+'/'+s.pair_n,time(s.median_seconds)].map(v=>el('td',v)))
    scores.append(tr)
   }
  }
  const a=summary['4B'].scores[f].after,b=summary['9B'].scores[f].after
  get('finding').textContent='Of the '+a.visual_n+' visual judgments, the revised 4B reviewer got '+a.visual_correct+' right and the revised 9B reviewer got '+b.visual_correct+' right. Always check the clip before approving.'
  const c=summary['4B'].scores[f].control
  get('scope').textContent='Checking names and timing alone gets '+c.correct+'/'+c.n+' right and keeps '+c.unsafe+' faulty lines. The table always includes every draft in the selected film group.'
  visible=rows.filter(r=>{
   if(f!=='Combined'&&filmOf(r)!==f)return false
   const runs=models.map(m=>r[m])
   switch(filter.value){
    case 'fixed':return runs.some(p=>p.before.action!==r.expected&&p.after.action===r.expected)
    case 'miss':return runs.some(p=>p.after.action!==r.expected)
    case 'unsafe':return r.expected!=='KEEP'&&runs.some(p=>p.after.action==='KEEP')
    case 'disagree':return runs[0].after.action!==runs[1].after.action
    default:return true
   }
  })
  draft.replaceChildren(...visible.map(r=>new Option(r.id+' · '+r.line,r.id)))
  show()
 }
 get('prev').onclick=()=>{draft.selectedIndex--;show()}
 get('next').onclick=()=>{draft.selectedIndex++;show()}
 film.onchange=filter.onchange=update
 draft.onchange=show
 update()
 get('results').hidden=false
 get('status').hidden=true
}
boot().catch(()=>{get('status').textContent='The results could not be opened. Check the comparison data and reload.'})
