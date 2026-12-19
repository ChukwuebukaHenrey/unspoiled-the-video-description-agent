// Self-contained offline report for the licensed test scene. No project
// receipt, server address, user-controlled HTML or local path is embedded.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import cases from './cases.json' with {type:'json'}
const [folder,output,firstPass]=process.argv.slice(2)
const read=name=>JSON.parse(fs.readFileSync(folder+'/'+name))
const {rows,summary}=read('scored.json')
const audit=read('audit.json')
const {id}=read('upload.json')
assert.match(id,/^[a-f0-9]{32}$/)
const cold=JSON.parse(fs.readFileSync(firstPass+'/scored.json')).rows
assert.equal(JSON.parse(fs.readFileSync(firstPass+'/upload.json')).id,id)
assert.equal(rows.length,15)
assert.equal(cold.length,14)
assert.equal(audit.length,44)
assert.ok(rows.every(row=>Object.values(row.traces).every(t=>audit.some(r=>r.trace===t))))
const log=fs.readFileSync(folder+'/checks.jsonl','utf8').trim().split('\n').map(JSON.parse)
const height=log.find(r=>r.index===0&&r.step==='agent').inspections.find(r=>r.height).height
assert.equal(height.direction,'LOWER')
const escape=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const embed=(path,mime)=>'data:'+mime+';base64,'+fs.readFileSync(path,'base64')
const trace=(id,title)=>{
 assert.match(id,/^[a-f0-9]{32}$/)
 const indexed=audit.find(r=>r.trace===id)?.indexed
 return indexed?'<a href="https://chukwuebuka-henry.sentry.io/explore/traces/trace/'+id+'/">'+escape(title)+'</a>':escape(title)
}
const word={supported:'Match',conflict:'Flagged',uncertain:'Uncertain',KEEP:'Keep',HOLD:'Hold',REWRITE:'Rewrite',REDACT:'Redact',SHORTEN:'Shorten'}
const section=(title,group)=>`<h2>${title}</h2>
<table><thead><tr><th>Line</th><th>Expected</th><th>Visual check</th><th>Agent</th></tr></thead>
<tbody>${group.map(r=>{
 const text=r.line||(r.expected==='REDACT'?'Hidden name':'Overlong line')
 if(r.line)assert.equal(text,r.group==='actor'?'She crouches by the fire.':cases[r.index][1])
 const correct=r.expected===r.agent&&(!r.visual||r.visual===(r.expected==='KEEP'?'supported':'conflict'))
 return '<tr><th scope="row">'+escape(text)+'</th><td>'+word[r.expected]+'</td><td>'+
  (r.visual?trace(r.traces.review,word[r.visual]):'Skipped')+'</td><td class="'+(correct?'pass':'miss')+'">'+
  trace(r.traces.agent,word[r.agent])+(correct?'':' · Review')+'</td></tr>'
}).join('')}</tbody></table>`
const original=summary.original.visual,agent=summary.original.agent
const observations=[
 ['The staff','A bearded man holds a long staff diagonally across his body. His grip ends lower relative to his chin. The 9B model gave the same height at both ends. After correcting for camera movement, a central edge moved down '+height.pixels+' pixels over '+height.tracked+' of '+height.frames+' frames. This supports the direction. It cannot prove which object moved.'],
 ['The handoff','A woman reaches out with empty hands. After the other person lets go, she holds a round bowl.']
]
const panels=observations.map(([title,description],i)=>{
 const row=rows[i]
 const frames=tracked=>[0,1,2].map(j=>{
  const path='.local/'+id+'/'+row.id+(tracked?'-track':'')+'-'+j+'.jpg'
  return '<img src="'+embed(path,'image/jpeg')+'" alt="">'
 }).join('')
 return `<section><h3>${title}</h3><p>“${escape(row.line)}”</p>
  <figure><div class="images">${frames(true)}</div><figcaption>${description}</figcaption></figure>
  <details><summary>Compare with the original sampling</summary><div class="images">${frames(false)}</div>
  <p>The original checker flagged this line. It saw darker frames and less of the beginning and end of the pause.</p></details></section>`
}).join('')
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Unspoiled · Object and motion checks</title><style>
@font-face{font-family:DM;src:url(${embed('public/home/dm-sans.woff2','font/woff2')}) format('woff2');font-weight:400 800}
*{box-sizing:border-box}body{font:17px/1.5 DM,system-ui,sans-serif;background:#f2f2f2;color:#1d1d1d;margin:0}
header,main{max-width:945px;margin:auto;padding:0 clamp(16px,4vw,48px)}
header{display:flex;align-items:center;gap:9px;margin:32px auto 45px;font-weight:750;font-size:24px;letter-spacing:-1px}
header span{margin-left:auto;font-size:14px;letter-spacing:0;padding:6px 14px;background:#ccb8eb;border-radius:20px 20px 20px 5px}
h1,h2,h3{letter-spacing:-.05em;line-height:1.05;font-weight:600;margin:1.25em 0 .44em}
h1{font-size:clamp(46px,7vw,76px);margin-top:0;text-wrap:balance}h2{font-size:clamp(30px,4vw,39px)}
h3{margin-top:0;font-size:27px}a{color:inherit;text-underline-offset:3px}a:focus-visible,summary:focus-visible{outline:3px solid #6044df}
.lead{font-size:19px;background:#d4e700;border-radius:32px 32px 32px 8px;padding:24px}
section{padding:clamp(16px,3vw,26px);margin:18px 0;background:white;border-radius:7px 32px 32px}
section p,figure{margin:10px 0}.images{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin:12px 0}
.images img{display:block;width:100%;border-radius:7px}summary{cursor:pointer;width:fit-content;font-weight:600;font-size:16px;background:#7acaff;padding:11px 16px;border-radius:24px 24px 7px}
table{font-size:16px;text-align:left;table-layout:fixed;border-spacing:0;width:100%;overflow:hidden;border-radius:20px;background:white}
td,th{vertical-align:top;overflow-wrap:anywhere;padding:13px}th:first-child{width:41%}thead{color:white;background:#1d1d1d}
tr+tr td,tr+tr th{border-top:1px solid #ddd}.pass{color:#10583b}.miss{background:#ffdfbc}
footer{padding:24px 0;font-size:14px}small{font-size:15px}
@media(max-width:550px){table{font-size:13px;line-height:1.3}td,th{padding:10px 4px}th:first-child{width:34%}.images{grid-template-columns:1fr}body{font-size:16px}}
</style></head><body>
<header><img src="${embed('public/skydive.svg','image/svg+xml')}" width="36" alt="">Unspoiled<span>Film test</span></header>
<main><h1>What changed on screen?</h1>
<p class="lead">The original visual checker flagged two of four correct lines. On the rerun it cleared <b>${original.cleared} of ${original.correctLines}</b> correct lines, caught <b>${original.caught} of ${original.errors}</b> planted mistakes and deferred ${original.held} decisions.</p>
<p>The agent also kept ${agent.cleared} of ${agent.correctLines} correct lines, flagged ${agent.caught} of ${agent.errors} errors and held ${agent.held} for manual review.</p>
<p>We tested a 40-second excerpt of <cite>Sintel</cite> with Qwen3-VL 4B and Qwen3.5 9B running locally on a cloud CPU. The model reading the images sees neither the proposed line nor the answer key. The separate visual check and agent can reuse the same image observations, so their decisions are correlated.</p>
<h2>Inspect the evidence</h2><p>When a short description of an object is in doubt, the reviewer samples brighter frames at 4%, 50% and 96% of the pause. It checks what the object is separately from how it moves.</p>${panels}
${section('The original six lines',rows.slice(0,6))}
<p>“Man aims bow.” was an invented action. “She returns the bowl.” reversed the handoff. A hold requires a reviewer and counts as neither a correct clearance nor a detected error.</p>
${section('Six variations on the same shots',rows.slice(6,12))}
<p>These pairs isolate a reversed movement, a substituted object and a different way to say the same thing. They reuse the same film and cannot establish accuracy on other scenes.</p>
${section('Who crouched?',rows.slice(14))}
<p>The first agent followed the seated woman while the man opposite her crouched by the fire. The revised check asks both models about every person before comparing the line. We added this swapped subject after seeing the failure. The smaller model still invented a stirring motion. Reviewers should listen and watch before approving a line.</p>
${section('Safety checks',rows.slice(12,14))}
<h2>Timing and traces</h2><p>For the staff and the bowl, the initial visual checks took ${Math.round(cold[0].reviewSeconds)} and ${Math.round(cold[1].reviewSeconds)} seconds. The agent then took ${Math.round(cold[0].agentSeconds)} and ${Math.round(cold[1].agentSeconds)} seconds. Those checks preceded the extra motion measurement. The final run reused image observations from the same upload, rendered speech again and reran the agent. The agent took ${rows[0].agentSeconds.toFixed(1)} and ${rows[1].agentSeconds.toFixed(1)} seconds on those repeats.</p>
<p>Sentry indexed ${audit.filter(r=>r.indexed).length} of ${audit.length} completed trace IDs. Select a result in the tables to open its trace. Project access is required.</p>
<p><a href="${embed(folder+'/scored.json','application/json')}" download="Unspoiled-checks.json">Download decisions and timings</a></p>
<footer>Film frames from <a href="https://archive.org/details/Sintel">Sintel</a> © 2010 Blender Foundation, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>. Trimmed, resized and brightened for inspection. The listener sample is edited. Listener feedback is still pending.</footer></main></body></html>`
assert(!html.includes(id))
fs.writeFileSync(output,html)
