// Offline audit. Run without arguments for a synthetic two-hour memory test.
// Pass .local/progressive-gpu/full/unspoiled-results.json for the GPU audit.
// This module neither submits inference jobs nor sends telemetry.
import assert from 'node:assert/strict'
import {isDeepStrictEqual} from 'node:util'
import {readFileSync} from 'node:fs'
import {createProgressiveAgent} from '../../progressive-agent.mjs'
import {sampleDigest,sintel} from './continuity-labels.mjs'

const keys=(value,expected)=>value&&Object.keys(value).sort().join(' ')===expected
const generic=/^(?:(?:An? \w+ moves)|Two people move|An object .+)\.$/
const subjects={person:'A person',woman:'A woman',man:'A man',child:'A child',people:'Two people',
  animal:'An animal',rabbit:'A rabbit',dog:'A dog',cat:'A cat',bird:'A bird',butterfly:'A butterfly',
  car:'A car',object:'An object'}
const irregular={approaches:'moves closer',leaves:'moves away',rises:'stands up',enters:'comes into view',
  exits:'leaves the frame',puts_down:'sets down',offers:'holds out',brings_to_mouth:'raises',
  turns:'turns around',sits:'sits down',bends:'bends down',reaches:'reaches out',pours:'pours from'}
const plain=/^(?:walks|runs|looks_up|looks_down|crouches|kneels|falls|jumps|flies|nods|waves|moves|stops|smiles|opens_eyes|closes_eyes)$/
const contact=/^(?:lifts|lowers|picks_up|puts_down|offers|takes|touches|drops|reaches_for|opens|closes|carries|pushes|pulls|pours|brings_to_mouth)$/
const objects=/^(?:object|bowl|cup|ladle|spoon|phone|receiver|staff|stick|book|bag|bottle|box|letter|door|window|hand|glass|key|flower|plate|ball|arm|sword|hat|knife|gun|wheel|chair)$/

// A separate sanity check for text vs memory. Matching the snapshot is not
// visual evidence. The independent reference below is the only semantic judge.
function consistent(text,event){
  if(!event||!keys(event,'action actor at object')||!Object.hasOwn(subjects,event.actor))return false
  if(typeof text!=='string'||!/^[A-Z][a-z]*(?: [a-z]+){1,7}\.$/.test(text))return false
  const {actor,action,object}=event
  if(typeof action!=='string'||typeof object!=='string'||typeof actor!=='string')return false
  if(!Object.hasOwn(irregular,action)&&!plain.test(action)&&!contact.test(action))return false
  if(contact.test(action)?!objects.test(object):object!=='none')return false
  const possessive=/^(?:person|woman|man|people|child)$/.test(actor)?'their':'its'
  let verb=irregular[action]??action.replaceAll('_',' ')
  if(actor==='people')verb=verb.replace(/^(\w+?)(?:ches|s)\b/,v=>v.slice(0,v.endsWith('ches')?-2:-1))
  if(action.endsWith('_eyes'))verb=verb.replace(' eyes',' '+possessive+' eyes')
  if(object!=='none'){
    const prefix=object==='receiver'&&action!=='brings_to_mouth'?' a telephone ':/^[ao]/.test(object)?' an ':' a '
    verb+=prefix+object
    if(action==='brings_to_mouth')verb+=' to '+possessive+' mouth'
  }
  return text===subjects[actor]+' '+verb+'.'
}

function grade(label,text){
  if(!label)return 'ungraded'
  if(!text)return label.kind==='action'?'missed':'abstained'
  if(label.match?.test(text))return 'supported'
  if(generic.test(text))return 'vague'
  return 'unverified'
}

export function auditWindows(windows,labels=sintel,duration=Infinity){
  const errors=[],details=[]
  const byTime=new Map(labels.map(label=>[label.start,label]))
  let remembered=[],maxRemembered=0,maxStateBytes=0
  for(const [i,w] of windows.entries()){
    const start=i*8,end=Math.min(start+8,duration),label=byTime.get(start)
    const at=[start+4,start+2,start].find(t=>t<end)
    const check=(ok,message)=>{if(!ok)errors.push({start,message})}
    check(w.index===i&&w.start===start&&w.end===end,'window order or source time')
    const speak=w.action==='narrate'
    check((speak||w.action==='noop')&&Array.isArray(w.events)&&w.events.length===Number(speak),'event count')
    check((w.reason==='observed')===speak,'action and reason disagree')
    const event=w.events?.[0],state=w.snapshot
    check(keys(state,'lastAt recent')&&state?.lastAt===at,'incorrect snapshot time or fields')
    const recent=Array.isArray(state?.recent)?state.recent:[]
    check(Array.isArray(state?.recent)&&recent.length<=2,'unbounded or missing memory')
    maxRemembered=Math.max(maxRemembered,recent.length)
    maxStateBytes=Math.max(maxStateBytes,Buffer.byteLength(JSON.stringify(state??null)))
    for(const r of recent){
      check(keys(r,'action actor at object')&&r.at<=at&&at-r.at<=16,'non-causal or stale memory')
    }
    remembered=remembered.filter(r=>at-r.at<=16)
    if(w.reason==='cut'||w.reason==='unavailable')remembered=[]
    if(speak){
      const record=recent.at(-1)
      check(event?.at===at&&record?.at===at,'event precedes evidence or is outside the window')
      check(consistent(event?.text,record),'spoken action disagrees with categorical memory')
      if(record){
        check(!remembered.some(r=>r.actor===record.actor&&r.action===record.action&&r.object===record.object),
          'repeated line still in context')
        remembered=[...remembered,{...record}].slice(-2)
      }
    }
    check(isDeepStrictEqual(remembered,recent),'snapshot differs from emitted history')
    const text=event?.text??''
    details.push({start,at,kind:label?.kind,reason:w.reason,reviewed:w.reviewed,text,
      verdict:grade(label,text),evidence:label?.evidence,subshot:label?.kind==='cut'&&!!label.match,
      priorAcrossCut:label?.kind==='cut'&&recent.some(r=>r?.at<at)})
  }
  const count=fn=>details.filter(fn).length
  const specific=count(d=>d.kind==='action'&&d.verdict==='supported')
  const opportunities=count(d=>d.kind==='action')
  return {windows:windows.length,errors,maxRemembered,maxStateBytes,
    emitted:count(d=>d.text),supported:count(d=>d.verdict==='supported'),
    vague:count(d=>d.verdict==='vague'),unverified:count(d=>d.verdict==='unverified'),
    ungraded:count(d=>d.verdict==='ungraded'),reviewed:count(d=>d.reviewed),
    opportunities,specific,missed:opportunities-specific,
    cuts:count(d=>d.kind==='cut'),identifiedCuts:count(d=>d.kind==='cut'&&d.reason==='cut'),
    falseCuts:count(d=>d.kind==='action'&&d.reason==='cut'),
    priorAcrossCuts:count(d=>d.priorAcrossCut),spokenOverCuts:count(d=>d.kind==='cut'&&d.text),
    subshotOpportunities:count(d=>d.subshot),subshotSupported:count(d=>d.subshot&&d.verdict==='supported'),
    quiet:count(d=>d.kind==='quiet'),spokenOverQuiet:count(d=>d.kind==='quiet'&&d.text),
    reasons:Object.fromEntries([...new Set(details.map(d=>d.reason))].map(r=>[r,count(d=>d.reason===r)])),
    details}
}

export function auditReport(report){
  const job=report?.jobs?.[0]
  if(job?.digest!==sampleDigest||report.jobs.length!==1||job?.windows?.length!==sintel.length)
    throw Error('Expected the complete pinned 333-frame Sintel benchmark')
  return auditWindows(job.windows)
}

export async function simulate(){
  const windows=900
  const choices=[['woman','walks'],['man','jumps'],['person','runs']]
  let maxRemembered=0,maxRememberedAge=0,maxStateBytes=0,inspections=0,cuts=0
  let memory=[],state
  for(let i=0;i<windows;i++){
    const requests=[],start=i*8,at=start+4
    const frames=[0,2,4].map(dt=>({at:start+dt,image:'sample-'+(start+dt)}))
    const [actor,action]=choices[i%choices.length]
    const cut=i%19===18,quiet=i%11===10,review=i%7===6
    const infer=async req=>{
      requests.push(req)
      if(cut||quiet)return {decision:cut?'cut':'quiet'}
      return {decision:review&&req.model==='4B'?'check':'say',actor,action,object:'none'}
    }
    const agent=createProgressiveAgent({infer,review:infer,state})
    const result=await agent.processChunk({frames})
    const inspect=review&&!cut&&!quiet
    assert.equal(requests.length,inspect?2:1)
    assert.equal(result.reason,cut?'cut':quiet?'quiet':'observed')
    memory=memory.filter(m=>at-m.at<=16)
    for(const r of requests){
      assert.deepEqual(r.images,frames.map(f=>f.image))
      const previous=r.prompt.match(/A (?:person|man|woman) (?:walks|jumps|runs)\./g)??[]
      assert.deepEqual(previous,r.model==='9B'?[]:memory.map(m=>m.text))
    }
    if(cut){memory=[];cuts++}
    if(inspect)inspections++
    if(!cut&&!quiet){
      const text='A '+actor+' '+action+'.'
      assert.deepEqual(result.events,[{at,text}])
      memory=[...memory,{at,text,actor,action,object:'none'}].slice(-2)
    }
    const raw=JSON.stringify(agent.snapshot())
    state=JSON.parse(raw)
    assert.deepEqual(state,{lastAt:at,recent:memory.map(({text,...rest})=>rest)})
    maxStateBytes=Math.max(maxStateBytes,Buffer.byteLength(raw))
    maxRemembered=Math.max(maxRemembered,memory.length)
    maxRememberedAge=Math.max(maxRememberedAge,...memory.map(m=>at-m.at))
    if(i%101===100){
      const rewind=await agent.processChunk({frames:[{at:0,image:'before'},{at:2,image:'after'}]})
      assert.equal(rewind.reason,'stale')
      assert.deepEqual(agent.snapshot(),state)
    }
  }
  return {windows,seconds:windows*8,maxStateBytes,maxRemembered,maxRememberedAge,inspections,cuts}
}

if(import.meta.main){
  const report=process.argv[2]?auditReport(JSON.parse(readFileSync(process.argv[2],'utf8'))):null
  console.log(JSON.stringify({simulation:await simulate(),report},null,2))
  if(report?.errors.length)process.exitCode=1
}
