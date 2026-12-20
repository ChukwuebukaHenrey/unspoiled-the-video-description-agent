// Capture the Span Tree portion of actual Sentry CLI output for the article.
// Do not reconstruct, reword or manually transcribe rows. Reject stale output.
const {readFileSync}=require('node:fs')
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const proof=read('evaluation/next/structured.json').clips.telephone.traces.review
const hosted=read('.local/gpu-structured/0/hosted-review.json')
const cli=readFileSync('.local/gpu-tests/screens/structured.txt','utf8')
const start=cli.indexOf('Trace — '+proof.trace+'\n')
assert(start>=0&&proof.remoteMatched)
const part=cli.slice(start).split('\n\n')[0]
const [, ...lines]=part.split('\n')
assert.equal(lines.length,proof.spans)
assert.equal(hosted.traceId,proof.trace)
assert.equal(hosted.spans.length,lines.length)
for(const span of hosted.spans){
 const row=lines.filter(line=>line.endsWith('  '+span.span_id))
 assert.equal(row.length,1)
 assert(row[0].includes(span.op+' — '+span.description+'  ('))
 assert(/^[ │├└─]+gen_ai\.[a-z_]+ — [a-zA-Z0-9_ .-]+  \([0-9.]+m?s\)  [a-f0-9]{16}$/.test(row[0]))
}
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1300,height:900},deviceScaleFactor:1.5,offline:true})
  await page.setContent('<style>body{margin:0}pre{box-sizing:border-box;display:inline-block;padding:32px;background:#161820;color:#f3f4f6;font:18px/1.5 "DejaVu Sans Mono",monospace;margin:0}</style><pre></pre>')
  const pre=page.locator('pre')
  await pre.evaluate((el,text)=>{el.textContent=text},part)
  assert.equal(await pre.innerText(),part)
  await pre.screenshot({path:'evaluation/delivery/evidence/gpu-review.png'})
  console.log('Captured the complete CLI span tree with',lines.length,'verified rows')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
