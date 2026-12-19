// Create an offline-only listening test that can be shared without any
// dependency on an editor, an account, private project keys or tracking.
import fs from 'node:fs'
const read=path=>fs.readFileSync(path,'utf8')
const encode=(path,type)=>'data:'+type+';base64,'+fs.readFileSync(path,'base64')
const mark=encode('public/skydive.svg','image/svg+xml')
const plan=JSON.parse(read('data/sample/modes/index.json'))
const tracks=Object.keys(plan).flatMap(key=>['mp4','m4a','vtt'].map(ext=>'modes/'+key+'.'+ext))
const media=Object.fromEntries(['original.mp4',...tracks].map(name=>[
 name,encode('data/sample/'+name,name.endsWith('mp4')?'video/mp4':name.endsWith('vtt')?'text/vtt':'audio/mp4')
]))
media.plan=plan
const styles=(read('public/style.css')+read('public/listen.css')).replace('/home/dm-sans.woff2',encode('public/home/dm-sans.woff2','font/woff2'))
const js=read('public/listen.js')
const html=read('public/listen.html')
 .replace(/<a id="(?:case-study|try-story|agent-listen)"[^>]*>[^<]+<\/a>/g,'')
 .replace(/<link rel="stylesheet".+/,()=>'<style>'+styles+'</style>')
 .replace(/<header>[\s\S]*?<\/header>/,'<header><span class="brand"><img src="/skydive.svg" alt="" width="40" height="40">Unspoiled</span></header>')
 .replaceAll('/skydive.svg',mark)
 .replace(/href="\/sample\/[^"]+"/g,'')
 .replace('<script type="module" src="/listen.js"></script>',()=>'<script>\nconst embedded='+JSON.stringify(media)+';\n'+js+'\n</script>')
fs.writeFileSync(process.argv[2],html)
