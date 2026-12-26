// Requires the authenticated Sentry CLI. Fetch only trace identifiers and counts.
import {readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const dir='.local/sentry-voice/'+process.argv[2]
const rows=readFileSync(dir+'/raw.jsonl','utf8').trim().split('\n').map(JSON.parse).filter(x=>x.id!=='warmup')
const spans={}
const statsPeriod=process.argv[3]||'24h'
for(let n=0;n<rows.length;n+=15){
 const ids=rows.slice(n,n+15).map(x=>x.trace)
 const result=JSON.parse(execFileSync('sentry',['api','organizations/chukwuebuka-henry/events/','-f','dataset=spans',
  '-f','field=trace','-f','field=count()','-f','query=project:unspoiled trace:['+ids.join(',')+']','-f','statsPeriod='+statsPeriod,'--json'],{encoding:'utf8'}))
 if(result.status!==200)throw Error('Sentry API failure')
 for(const row of result.body.data)if(ids.includes(row.trace))spans[row.trace]=row['count()']
}
writeFileSync(dir+'/hosted.json',JSON.stringify(spans,null,2))
console.log('Retrieved',Object.keys(spans).length,'of',rows.length,'traces')
