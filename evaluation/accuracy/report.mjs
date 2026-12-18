import {fresh} from './fresh.mjs'
import {stress} from './stress.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {pairs} from './film.mjs'
import {cases} from '../cases.mjs'
import {holdout} from '../holdout.mjs'
const load=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8').trim().split('\n').map(JSON.parse)
const old=[...load('../replay.jsonl'),...load('../replay-additional.jsonl')]
const report=[]
for(const [film,labels] of [['charade',[...cases,...holdout]],['stress',stress],['fresh',fresh],['train',pairs.flatMap((set,i)=>set.flatMap(pair=>pair.map((line,k)=>['T'+i,line,k===0])))]]){
 const rows=load(film+'.jsonl')
 assert.deepEqual(rows.map(r=>[r.id,r.line,r.accurate]),labels)
 if(film==='charade')assert.deepEqual(rows.map(r=>r.baseline),old.map(r=>r.status))
 for(const method of ['baseline','trial','candidate']){
  const good=rows.filter(r=>r.accurate),bad=rows.filter(r=>!r.accurate)
  const fp=good.filter(r=>r[method]!=='supported').length
  const fn=bad.filter(r=>r[method]==='supported').length
  report.push({film,method,accurate:good.length,faulty:bad.length,falseAlarms:fp,misses:fn,detected:bad.length-fn,correctDecisions:rows.length-fp-fn,total:rows.length})
 }
 for(const r of rows.filter(r=>r.baseline!==r.candidate))console.log(film,r.id,r.accurate?'recovered':r.candidate==='supported'?'NEW MISS':'caught',r.line)
 for(const r of rows.filter(r=>!r.accurate&&r.baseline==='supported'))console.log('Baseline miss',film,r.id,r.line)
}
console.table(report)
fs.writeFileSync(new URL('summary.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
