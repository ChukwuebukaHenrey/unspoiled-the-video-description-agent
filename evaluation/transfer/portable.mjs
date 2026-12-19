// Create an offline-only listening test that can be shared without any
// dependency on an editor, an account, private project keys or tracking.
import fs from 'node:fs'
const read=path=>fs.readFileSync(path,'utf8')
const encode=(path,type)=>'data:'+type+';base64,'+fs.readFileSync(path,'base64')
const mark=encode('public/skydive.svg','image/svg+xml')
const media=Object.fromEntries(['described.mp4','original.mp4','descriptions.vtt','narrated.m4a'].map(name=>[
 '/sample/'+name,encode('data/sample/'+name,name.endsWith('mp4')?'video/mp4':name.endsWith('vtt')?'text/vtt':'audio/mp4')
]))
const styles=(read('public/style.css')+read('public/listen.css')).replace('/home/dm-sans.woff2',encode('public/home/dm-sans.woff2','font/woff2'))
const js=read('public/listen.js').replace("player.src=described?'/sample/described.mp4':'/sample/original.mp4'","player.src=media[described?'/sample/described.mp4':'/sample/original.mp4']")
const html=read('public/listen.html')
 .replace(/<a id="case-study"[^>]*>[^<]+<\/a>/,'')
 .replace(/<link rel="stylesheet".+/,()=>'<style>'+styles+'</style>')
 .replace(/<header>[\s\S]*?<\/header>/,'<header><span class="brand"><img src="/skydive.svg" alt="" width="40" height="40">Unspoiled</span></header>')
 .replaceAll('/skydive.svg',mark)
 .replace('src="/sample/described.mp4"','')
 .replaceAll('href="/sample/','data-download="/sample/')
 .replace('<script type="module" src="/listen.js"></script>',()=>'<script>\nconst media='+JSON.stringify(media)+';\n'+js+
  "\nplayer.src=media['/sample/described.mp4'];\nfor(const link of document.querySelectorAll('[data-download]'))link.href=media[link.dataset.download];\n</script>")
fs.writeFileSync(process.argv[2],html)
