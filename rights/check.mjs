// @ts-check
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync, lstatSync, readdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {validateRecords, validateDependencies} from './records.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
/** @param {Uint8Array} bytes */
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
/** @param {string} path */
function read(path) {
  const target = join(root, path)
  if (!lstatSync(target).isFile()) throw Error('Not an ordinary file ' + path)
  return readFileSync(target)
}

// Detect unreviewed changes to exact terms, asset-to-layer assignments and
// dependency trees. No build step writes these digests or the manifest.
const reviews = {
  'rights/files.json':'12c3e00dad35096d55c3a10322833f7f49e08833dc43d4ddcef4a38ab2ed9d93',
  'rights/sources.json':'ae9bc2c2dd2dca25bbe84fc4a99929a48bfde67343ae0f64a756d568d6058d13',
  'rights/excluded.json':'8cc1c877b7652a380f50d054eab1fa61d7b352b1185bbdc42145c536b22a4b20',
  'LICENSE':'aacb4e14898d27695a872da8c105f26d1681218ee86064ed16d1e995d8fa9e3e',
  'package-lock.json':'e1a7bead902ea12ddf791c14c7fefac663cabbae104941a1ce54f8e578bc759f',
  'evaluation/accessibility/package-lock.json':'017368634d6527d8e5083011ec00d6417d143c582d7934cbd942cc23c8eeca87',
  'evaluation/voice/asr-requirements.txt':'3a83306b946f09c9a5ab2d07c20a321af1a99017fa53bad12bfc39281eb38814'
}
const media = /\.(?:3gp|aac|ac3|aiff?|apng|ass|avi|avif|bin|bmp|caf|ckpt|flac|flv|gguf|gif|heic|heif|ico|jpe?g|jxl|m[34][auv]|m3u8|mkv|mov|mp[234]|mpe?g|oga|ogg|ogv|onnx|opus|otf|pdf|png|pt|safetensors|smi|srt|ssa|sub|svgz?|tiff?|tsvtt|ttf|ttml|vtt|wav|web[mp]|wm[av]|woff2?|xml|zip)$/i
const inline = /data:(?:image|video|audio|font)\/[^,\s]+,[^\s"')]{12}|^WEBVTT\b/i

function auditRepository() {
  /** @type {import('./records.mjs').Inventory} */
  const files = JSON.parse(read('rights/files.json').toString())
  validateRecords(files, JSON.parse(read('rights/sources.json').toString()))
  for (const [path, sha] of Object.entries(reviews)) {
    const bytes = read(path)
    if (path.endsWith('package-lock.json')) validateDependencies(JSON.parse(bytes.toString()).packages)
    if (digest(bytes) !== sha) throw Error('Rights review required for changes to ' + path)
  }
  /** @type {Record<string,string>} */
  const excluded = JSON.parse(read('rights/excluded.json').toString())
  const blocked = new Set(Object.values(excluded))
  const paths = new Set(execFileSync('git',['ls-files','-co','--exclude-standard','-z'], {cwd:root,encoding:"utf8",stdio:["ignore","pipe","inherit"]}).split('\0').filter(Boolean))
  for (const [path, entry] of Object.entries(files)) {
    if (!paths.has(path) || !existsSync(join(root,path)) || digest(read(path)) !== entry.sha256 || blocked.has(entry.sha256)) {
      throw Error('Missing, changed or excluded asset ' + path)
    }
  }
  for (const path of paths) {
    if (!existsSync(join(root,path)) || Object.hasOwn(files,path)) continue
    const bytes = read(path)
    if (Object.hasOwn(excluded,path) || media.test(path) || bytes.includes(0) || inline.test(bytes.toString())) {
      throw Error('No rights record for ' + path)
    }
  }
  return files
}

const release = new Map([
  ['sample/original.mp4','pages/original.mp4'],
  ['dialogue.json','pages/dialogue.json'],
  ['skydive.svg','public/skydive.svg'],
  ['home/dm-sans.woff2','public/home/dm-sans.woff2'],
  ['home/OFL.txt','public/home/OFL.txt'],
  ['home/marks.svg','public/home/marks.svg'],
  ['unspoiled-share.jpg','pages/unspoiled-share.jpg']
])

function credits() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Film and software credits · Unspoiled</title><link rel="icon" href="/skydive.svg">
<link rel="stylesheet" href="/watch.css"><link rel="stylesheet" href="/demo.css">
</head><body class="credits">
<main><a href="/">Back to Unspoiled</a>
<h1>Film and software credits</h1>
<h2>By the fire</h2>
<p>Excerpt from <cite>Sintel</cite> (2010). © copyright Blender Foundation | <a href="https://durian.blender.org/">durian.blender.org</a>.</p>
<p>The film, its original soundtrack and dialogue are used under
<a href="https://creativecommons.org/licenses/by/3.0/">Creative Commons Attribution 3.0</a>.
<a href="https://durian.blender.org/sharing/">Read the film’s sharing terms</a>.</p>
<p>We trimmed and resized the excerpt, encoded it for the web and timed the dialogue for questions.
The public clip keeps the film audio. Our separate review versions add narration and change the timing or music volume.
The filmmakers have not endorsed Unspoiled.</p>
<h2>Design and code</h2>
<p>DM Sans © 2014 The DM Sans Project Authors, <a href="/home/OFL.txt">SIL Open Font License 1.1</a>.</p>
<p>Selected icons © 2023 Phosphor Icons, MIT licence. The original notice travels with the SVG sprite when used.</p>
<pre>${read('LICENSE').toString()}</pre>
</main></body></html>\n`
}

/**
 * Call as the last step of a fresh Pages build. Any other payload, including
 * review mixes with a valid repository record, must stay out of the release.
 * @param {string} outputDir
 */
export function validateRights(outputDir) {
  const files = auditRepository()
  const dir = resolve(outputDir)
  if (!lstatSync(dir).isDirectory()) throw Error('Invalid Pages staging directory')
  const remaining = new Set(release.keys())
  const notice = credits()
  for (const path of readdirSync(dir,{recursive:true,encoding:'utf8'})) {
    const target = join(dir,path)
    const stat = lstatSync(target)
    if (stat.isDirectory()) continue
    if (!stat.isFile()) throw Error('Invalid release entry ' + path)
    const name = path.replaceAll('\\','/')
    const source = release.get(name)
    const bytes = readFileSync(target)
    if (source) {
      if (digest(bytes) !== files[source]?.sha256) throw Error('Unreviewed media change ' + name)
      remaining.delete(name)
    } else if (name === 'credits.html') {
      if (bytes.toString() !== notice) throw Error('Unexpected credits document')
    } else if (!/^(?:_headers|_redirects|[\w./-]+\.(?:html|css|m?js))$/.test(name)
        || !bytes.length || bytes.includes(0) || !Buffer.from(bytes.toString()).equals(bytes)
        || inline.test(bytes.toString()) || /(?:data:[^,\s]*,|[A-Za-z0-9+/]{256})/i.test(bytes.toString())) {
      throw Error('Unregistered release payload ' + name)
    }
  }
  if (remaining.size) throw Error('Missing release assets ' + [...remaining].join(', '))
  if (!existsSync(join(dir,'credits.html'))) writeFileSync(join(dir,'credits.html'),notice,{flag:'wx'})
}

if (import.meta.main) {
  if (process.argv[2]) validateRights(process.argv[2])
  else console.log(Object.keys(auditRepository()).length + ' repository assets checked.')
}
