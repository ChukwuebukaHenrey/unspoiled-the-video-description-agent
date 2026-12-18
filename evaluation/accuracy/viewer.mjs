import fs from 'node:fs'
import {frames} from '../../visual.mjs'
const load=file=>fs.readFileSync(new URL(file,import.meta.url),'utf8').trim().split('\n').map(JSON.parse)
const summary=JSON.parse(fs.readFileSync(new URL('summary.json',import.meta.url)))
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const films={charade:'Charade (1963)',train:'The Great Train Robbery (1903)',fresh:'The Great Train Robbery · unseen scenes'}
const status=v=>v==='supported'?'Pass':'Flag'
let html=`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Unspoiled · Visual review benchmark</title>
<style>
body{background:#101316;color:#eeeae3;margin:4vw auto;max-width:1040px;padding:20px;font:16px/1.55 system-ui}
h1,h2{font:normal clamp(30px,5vw,54px) Georgia;margin:.4em 0}
h2{font-size:32px}header,summary,a{color:#eac182}header{letter-spacing:.12em;font-weight:700;font-size:13px}
p{max-width:770px}nav{position:sticky;top:0;background:#101316;padding:10px 0;border-block:1px solid #434547}
select{font:inherit;background:#20262c;color:inherit;padding:6px;border-radius:5px}article{margin:32px 0}img{width:33%}
table{width:100%;text-align:left;border-collapse:collapse}td,th{padding:10px 4px;border-bottom:1px solid #383e46}
.match{color:#99dec4}.error{color:#ffaf91}details{padding:10px 0;white-space:pre-line;color:#d4dbe0}summary{cursor:pointer}
@media(max-width:620px){table{font-size:13px}td,th{padding:8px 2px}body{padding:10px}}
</style>
<header>UNSPOILED &nbsp; / &nbsp; LOCAL EVALUATION</header><h1>Which lines need review?</h1>
<p>Each line is compared against the same three frames in both checks. A pass still needs editor approval. A flag means the editor must explicitly confirm or revise the line. The first two sets informed the changes. The last two scenes were run after freezing the rules. Orange marks a model decision that differs from the manual label. This report contains film spoilers.</p>
<table><tr><th>Film</th><th>Check</th><th>False flags</th><th>Missed errors</th></tr>`
for(const r of summary.filter(r=>r.film!=='stress'&&r.method!=='trial'))html+='<tr><td>'+films[r.film]+'</td><td>'+(r.method==='candidate'?'Revised':'Original')+'</td><td>'+r.falseAlarms+'/'+r.accurate+'</td><td>'+r.misses+'/'+r.faulty+'</td></tr>'
html+=`</table><nav><label>View <select><option value="all">All lines</option><option value="changed">Changed decisions</option><option value="error">Remaining errors</option><option value="faulty">Faulty descriptions</option></select></label></nav>`
for(const [film,title] of Object.entries(films)){
 const rows=load(film+'.jsonl')
 html+='<h2>'+title+'</h2>'
 for(const [id,group] of Map.groupBy(rows,r=>r.id)){
  const images=film==='charade'?frames({id}).map(x=>x.image_url.url):[0,1,2].map(i=>'data:image/jpeg;base64,'+fs.readFileSync(new URL('frames/'+id.slice(1)+'-'+i+'.jpg',import.meta.url),'base64'))
  html+='<article><header>'+id+'</header>'+images.map((url,i)=>'<img alt="Film frame '+(i+1)+'" src="'+url+'">').join(' ')
  html+='<table><tr><th>Audio description</th><th>Label</th><th>Original</th><th>Revised</th></tr>'
  for(const r of group){
   const correct=m=>(r[m]==='supported')===r.accurate
   const tags=['all',r.baseline!==r.candidate?'changed':'',!correct('candidate')?'error':'',!r.accurate?'faulty':''].join(' ')
   html+='<tr data-view="'+tags+'"><td>'+esc(r.line)+'</td><td>'+(r.accurate?'Accurate':'Faulty')+'</td>'
   for(const m of ['baseline','candidate'])html+='<td class="'+(correct(m)?'match':'error')+'">'+status(r[m])+'</td>'
   html+='</tr>'
  }
  const wide=group.find(r=>r.broad)?.broad
  html+='</table><details><summary>Model observations · may contain errors</summary>'+esc(group[0].notes.text)+(wide?'<p>'+esc(wide.text)+'</p>':'')+'</details></article>'
 }
}
html+=`<p>Sources include the original Charade trial and <a href="https://archive.org/details/TheGreatTrainRobbery_555">The Great Train Robbery</a>. Descriptions and labels were chosen manually. This small sample is for development.</p>
<script>document.querySelector('select').onchange=e=>{for(const row of document.querySelectorAll('[data-view]'))row.hidden=!row.dataset.view.split(' ').includes(e.target.value);for(const a of document.querySelectorAll('article'))a.hidden=!a.querySelector('[data-view]:not([hidden])')}</script></html>`
fs.writeFileSync(process.argv[2]||'.local/comparison.html',html)
