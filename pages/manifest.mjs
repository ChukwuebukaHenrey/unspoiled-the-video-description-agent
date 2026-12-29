// Cloudflare Pages uses the first 16 BLAKE3 bytes of base64 + extension.
import {readFileSync,readdirSync,statSync} from 'node:fs'
import {join,extname} from 'node:path'
import {blake3} from '@noble/hashes/blake3.js'
import {verify} from './build.mjs'
const dir='.local/pages-out'
verify(dir)
/** @type {Record<string,string>} */
const manifest={}
for(const path of readdirSync(dir,{recursive:true,encoding:'utf8'})){
  const file=join(dir,path)
  if(path==='_headers'||path==='_redirects'||!statSync(file).isFile())continue
  const payload=readFileSync(file).toString('base64')+extname(file).slice(1)
  manifest['/'+path.replaceAll('\\','/')]=Buffer.from(blake3(new TextEncoder().encode(payload))).toString('hex').slice(0,32)
}
console.log(JSON.stringify({manifest,headers:readFileSync(dir+'/_headers','utf8'),redirects:readFileSync(dir+'/_redirects','utf8')}))
