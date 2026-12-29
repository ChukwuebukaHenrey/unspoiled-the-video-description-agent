// @ts-check
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { buildDrafts } from './review.mjs'
import { reviewPage } from './review-ui.mjs'
import { listenerPage, orders } from './listener-ui.mjs'
import { scenes } from './scenes.mjs'

const out = new URL('../.local/pilot/', import.meta.url)
mkdirSync(out,{ recursive:true, mode:0o700 })

/** @param {string} path */
const read = path => readFileSync(new URL(path,import.meta.url),'utf8')
/** @param {string} id @param {string} title @param {unknown} data @param {string} script */
function save(id,title,data,script) {
  const body = read(id + '.html')
  const media = id === 'listener' ? 'data:' : "'self' file:"
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src ${media}; form-action 'none'">
<link rel="icon" href="data:,">
<title>${title} · Unspoiled</title>
<style>
* { box-sizing:border-box; overflow-wrap:anywhere } [hidden] { display:none }
body { margin:1.2rem auto; padding:0 1rem; max-width:42rem; font:1.15rem/1.55 system-ui,sans-serif; color:#171128; background:#f8f7fd }
h1,h2,h3,legend { line-height:1.2; font-weight:700 }
label, output, select, video { display:block; margin:1rem 0 }
button, select { background:#352372; color:white; padding:.75rem; margin:.35rem .25rem .35rem 0; font:inherit; border:2px solid; border-radius:.4rem; max-width:100% }
select { color:#171128; background:white }
button:hover { background:#15113b }
input { width:1.5rem; height:1.5rem }
fieldset { background:white; min-width:0; margin:1.5rem 0; padding:.75rem; border:1px solid #69578c }
video { width:100%; max-height:36vh; position:sticky; top:0; z-index:1; background:black }
:focus-visible { outline:4px solid #a32700; outline-offset:2px }
html { scroll-padding-top:${id==='review' ? '40vh' : '1rem'} }
#stop { color:#352372; background:white }
</style></head>
<body><main>${body}</main>
<script type="application/json" id="data">${JSON.stringify(data).replaceAll('<','\\u003c')}</script>
<script type="module">${script}</script></body></html>`
  writeFileSync(new URL(id+'.html',out),html,{mode:0o600})
  console.log('Ready at .local/pilot/' + id + '.html')
}

/** @param {Buffer} bytes */
function wav(bytes) {
  const audio = execFileSync('ffmpeg',['-v','error','-f','s16le','-ar','16000','-ac','1','-i','pipe:0','-f','wav','pipe:1'],{input:bytes,maxBuffer:3000000})
  // FFmpeg cannot finalize length fields on a pipe. Set both for seeking.
  audio.writeUInt32LE(audio.length-8,4)
  audio.writeUInt32LE(bytes.length,audio.length-bytes.length-4)
  return 'data:audio/wav;base64,' + audio.toString('base64')
}

/** @param {import('./scenes.mjs').Scene} scene
 * @returns {import('./listener-ui.mjs').Story} */
function render({id,task,turns}) {
  const gap = Buffer.alloc(9600)
  /** @type {Buffer[]} */
  const chunks = []
  /** @type {import('./listener-ui.mjs').Turn[]} */
  const dialogue = []
  let offset = 0, coda = ''
  for (const [index,[speaker,text]] of turns.entries()) {
    if (!/^[a-zA-Z .,?]+$/u.test(text)) throw Error('Use simple dialogue punctuation')
    const voice = speaker === 'she' ? 'slt' : 'rms'
    const audio = execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',
      'flite=text=' + text.replaceAll(',', '\\,') + ':voice=' + voice,'-ar','16000','-ac','1','-f','s16le','pipe:1'])
    if (audio.length < 10000) throw Error('Missing dialogue')
    if (index === turns.length-1) coda = wav(audio)
    else {
      const start = offset/32000
      offset += audio.length
      dialogue.push({ speaker, text, start, end:offset/32000 })
      chunks.push(audio,gap)
      offset += gap.length
    }
  }
  const lead = dialogue[3].start - Math.max(0,offset/32000-10)
  if (lead < 1 || lead > 4) throw Error('Check timing. One rewind must start 1 to 4 seconds before the clue.')
  console.log('Scene %s pause at %s seconds. Rewind lead %s s.',id,(offset/32000).toFixed(2),lead.toFixed(2))
  return { id, task, body:wav(Buffer.concat(chunks)), coda, dialogue }
}

if (process.argv[2] !== 'listener') {
  save('review','Private review',buildDrafts(),'(' + reviewPage.toString() + ')()')
}
if (process.argv[2] !== 'review') {
  // Bundle the same lookup the player uses, without any of the film tracks.
  const lookup = read('../voice-dialogue.mjs').replace(
    "import tracks from './data/sample/dialogue/lines.json' with {type:'json'}",'const tracks = {}')
  if (/\bimport\b/u.test(lookup) || !lookup.includes('const tracks = {}')) throw Error('Unexpected lookup source')
  save('listener','Listener test',{ stories:scenes.map(render), orders:orders() },
    lookup + '\n;(' + listenerPage.toString() + ')(answerDialogue)')
}
