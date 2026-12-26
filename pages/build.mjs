// Run after bash pages/media.sh. Only explicitly selected assets enter the
// static website. No project directory, server configuration or draft copying.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname} from 'node:path'
import {out} from './assets.mjs'
import {library} from '../public/voice-library.js'
const src=path=>readFileSync(path,'utf8')
const save=(path,body)=>{mkdirSync(dirname(out+'/'+path),{recursive:true});writeFileSync(out+'/'+path,body)}
const repo='https://github.com/ChukwuebukaHenrey/unspoiled-the-video-description-agent'
const tour=repo+'/blob/main/docs/TOUR.md'
const movie='https://www.youtube.com/watch?v=ClQjvFVfVdg'
const base=new URL(process.env.PUBLIC_ORIGIN||'https://unspoiled-1sg.pages.dev').origin
if(!base.startsWith('https://'))throw Error('Use the public HTTPS origin')
const description='Hear the action between lines of dialogue. Ask what you missed and get answers about the movie so far, without spoilers.'
const alt='Unspoiled. Movie audio description without spoilers. A smiling blue speech bubble wears purple headphones.'
const image=base+'/unspoiled-share.jpg'
function page(name,title,content){
 const path=name==='index'?'/':'/'+name
 const meta=[
 ['description',description],['theme-color','#1d1d1d'],
 ['og:type','website'],['og:site_name','Unspoiled'],['og:url',base+path],['og:title',title],['og:description',description],
 ['og:image',image],['og:image:secure_url',image],['og:image:type','image/jpeg'],['og:image:width','1200'],['og:image:height','629'],['og:image:alt',alt],
 ['twitter:card','summary_large_image'],['twitter:title',title],['twitter:description',description],['twitter:image',image],['twitter:image:alt',alt]
 ].map(([key,val])=>'<meta '+(key.startsWith('og:')?'property':'name')+'="'+key+'" content="'+val+'">').join('\n')
 const head='<title>'+title+'</title>\n<link rel="canonical" href="'+base+path+'">\n'+meta
 const html=content.replace(/<meta name="description".*?>/,'').replace(/<title>.*?<\/title>/,head)
 if(!html.includes('og:image')||/href="\/(studio|story|comparison|hybrid|visual-review)/.test(html))throw Error('Check '+name+' routes')
 save(name+'.html',html)
}
const home=src('public/home.html')
 .replace('<script src="/legacy.js"></script>','')
 .replace('href="/studio">Skip to the studio','href="#examples">Skip to examples')
 .replaceAll('href="/story">Describe a clip','href="'+movie+'">Watch demo')
 .replace('href="/studio">Open studio','href="'+repo+'">View source')
 .replace('Audio description studio</p>','Movie audio description</p>')
 .replace('The agent follows the action and fits spoken descriptions around dialogue.','Hear the action between lines of dialogue. Ask what you missed without spoiling the story.')
 .replace('class="clip-link" href="/listen">Listen to a described scene','class="clip-link" href="'+movie+'">Watch the 3-minute demo')
 .replace('class="action" href="/agent-listen"','class="action" href="/watch"')
 .replace('>Hear unedited scene clips</span>','>Try the voice player</span>')
 .replace('<b>Upload</b><b>Short clip</b>','<b>Choose</b><b>A scene</b>')
 .replace('<b>Export</b><b>Save VTT</b>','<b>Replay</b><b>Rewind</b>')
 .replace('Inside the studio','Inside the full app')
 .replace('How it works</p>','How the full app works</p>')
 .replace('Upload an MP4 with sound, up to a minute long.','In the local studio, open an MP4 with sound, up to a minute long.')
 .replace('href="/studio#telephone"','href="/watch?scene=telephone"')
 .replace('Is she picking up the phone or putting it down?','What happens when the phone rings in Elephants Dream?')
 .replace('href="/comparison"','href="'+repo+'/tree/main/evaluation/agent"')
 .replace('href="/hybrid"','href="'+repo+'/tree/main/evaluation/next"')
 .replace('href="/studio" aria-label="Open the Charade scenes in the studio"','href="'+tour+'#review-a-line" aria-label="See the Charade editor walkthrough"')
 .replace(/<section class="numbers pad"[\s\S]*?<section class="questions pad"/,
 '<section class="numbers pad" id="limits" data-nav="light"><div class="heading"><p class="kicker">In the browser demo</p><h2>Listen your way.</h2></div><div class="stats">'+
 '<div><strong>3</strong><p>Scenes to ask about</p></div><div><strong>2</strong><p>Voices for By the fire</p></div><div><strong>3</strong><p>Description modes</p></div></div></section>'+
 '<section class="options pad" id="start" data-nav="light"><div class="heading"><h2>Hear the difference.</h2></div><div class="choices">'+
 '<article><h3>By the fire</h3><p>Listen to a scene from Sintel. Switch the description on or off, change the voice or give the action more time.</p><a class="action" href="/listen"><span>Compare audio</span></a></article>'+
 '<article><h3>Before the edit</h3><p>Hear the agent’s original descriptions, including the details it missed. Compare the voice alone with the soundtrack.</p><a class="action" href="/agent-listen"><span>Hear unedited clips</span></a></article></div></section>'+
 '<section class="questions pad"')
 .replace('How does name protection work?','Can I ask about the ending?')
 .replace(/Enter one protected name.*?<\/p>/,'The voice player only uses dialogue and descriptions that have already finished. Rewind and it forgets the later events. It declines questions about what comes next.</p>')
 .replace('Where does my clip go?','Where do my questions go?')
 .replace(/The app processes your video.*?<\/p>/,'On this site, typed questions, video files and subtitle lookups stay in your browser. When you use the microphone, your browser may send audio to its speech provider. Use the text field if you prefer.</p>')
 .replace('What can I export?','Can I describe my own movie?')
 .replace(/Choose Describe a clip to download.*?<\/p>/,'The demo plays local files and can answer questions about your subtitles. New video analysis needs the <a href="'+repo+'#try-it-locally">full app</a> with the vision and audio models installed. The library uses prepared narration.</p>')
 .replace('class="action big" href="/studio"','class="action big" href="/watch"')
 .replace(/<div><span>Studio<\/span>[\s\S]*?<\/nav>/,
 '<div><span>Listen</span><a href="/watch">Voice player</a><a href="/listen">Edited scene</a><a href="/agent-listen">Unedited clips</a></div>'+
 '<div><span>Explore</span><a href="'+movie+'">Watch the demo</a><a href="#steps">How it works</a><a href="#questions">Questions</a></div>'+
 '<div><span>Project</span><a href="'+repo+'">GitHub</a><a href="'+tour+'">App tour</a><a href="'+repo+'#the-missing-minute">Sentry traces</a></div></nav>')
page('index','Unspoiled — Movie audio description without spoilers',home)
page('listen','By the fire · Compare audio descriptions · Unspoiled',src('public/listen.html').replace('src="/listen.js"','src="/listen-pages.js"')
 .replace('<video id="film"', '<video id="film" poster="/adaptive-heart.jpg"')
 .replace('/studio">Open studio','/watch">Voice player')
 .replace('/visual-review">Review the scene checks','/watch?at=22">Ask about the scene at 0:22')
 .replace('/story">Describe your own clip',movie+'">Watch the demo')
 .replace('/sample/narrated.m4a','/sample/modes/adaptive-heart.m4a')
 .replace('/sample/described.mp4','/sample/modes/adaptive-heart.mp4')
 .replace('/sample/descriptions.vtt','/sample/modes/adaptive-heart.vtt'))
page('agent-listen','Unedited audio descriptions · Unspoiled',src('data/sample/agent/listen.html')
 .replace('src="/agent-listen.js"','type="module" src="/agent-pages.js"')
 .replaceAll('src="/sample/agent/','data-track="/sample/agent/')
 .replace('/story">Describe your own clip','/watch">Try the voice player'))
page('watch','Voice player · Unspoiled',src('public/watch.html')
 .replace('/story">Describe a clip',movie+'">Watch demo')
 .replace('<script type="module" src="/watch.js">','<link rel="stylesheet" href="/demo.css"><script type="module" src="/player.js">')
 .replace(/<section class="description-tools"[\s\S]*?<div class="subtitle-tools">/,
 '<p>On this device only. Add subtitles for dialogue questions. Generating new descriptions needs the full app.</p><div class="subtitle-tools">')
 .replace('Share recent subtitles for questions','Use recent subtitles for questions')
 .replace('For dialogue questions, send up to six completed lines from the last minute to this workspace.','Up to six completed lines from the last minute are used in this tab.')
 .replace('Tap and speak, or press Alt + M. Short voice clips go to this workspace for transcription.','Tap and speak, or type below. Your browser may send audio to its speech provider.')
 .replace('Try “Play the telephone” or ask “What just happened?”','Play the scene or jump to 0:22. Then ask “What just happened?”')
 .replace('<label class="option">','<div id="suggestions" aria-label="Try a question" role="group"><button type="button" id="jump">Go to 0:22</button><button type="button" data-query>What just happened?</button><button type="button" data-query>What happens next?</button></div><label class="option">')
  .replace('<video id="film"', '<video id="film" poster="/adaptive-heart.jpg"')
 .replace('placeholder="Or type a command…"','placeholder="Ask about this scene…"')
 .replace(/Choose a video, then press Start descriptions.*?<\/p>/,'Choose a movie to play it on your device. Add an SRT or VTT file and enable recent subtitles for dialogue questions. This demo uses prepared narration and in-browser lookups. <a href="'+repo+'">The full app</a> can analyze new videos.</p>')
 .replace('preload="auto"','preload="metadata"').replace(' src="/sample/modes/adaptive-heart.mp4"',''))
save('demo.css',src('pages/demo.css'))
save('player.js',src('pages/player.js'))
save('media.js',src('pages/media.js'))
save('listen-pages.js',"import {movie} from './media.js'\n"+src('public/listen.js')
 .replace('function switchTrack(initial=false){','async function switchTrack(initial=false){')
 .replace(' player.onloadedmetadata=()=>{', " const source=described?track('mp4'):file('original.mp4')\n const request=sourceChange\n player.onloadedmetadata=null\n player.pause()\n let url\n try{url=await movie(source)}catch{url=source}\n if(request!==sourceChange)return\n player.dataset.track=source\n player.onloadedmetadata=()=>{")
 .replace("player.src=described?track('mp4'):file('original.mp4')","player.src=url"))
save('agent-pages.js',"import {movie} from './media.js'\n"+src('public/agent-listen.js')
 .replace(' const listen=async(player,at,play=true)=>{', ` let request=0
 const listen=async(player,at,play=true)=>{
  const seq=++request
  if(!player.src){
   const source=player.dataset.track
   let url
   try{url=await movie(source)}catch{url=source}
   if(seq!==request||player!==active())return
   player.src=url
  }`)
 .replace("const active=()=>streams.find(a=>!a.hidden)", `const active=()=>streams.find(a=>!a.hidden)
 for(const a of streams)movie(a.dataset.track).then(url=>{if(!a.src)a.src=url}).catch(()=>{if(!a.src)a.src=a.dataset.track})`))

for(const name of ['voice-library','voice-intent','voice-captions'])
 save('public/'+name+'.js',src('public/'+name+'.js'))
for(const name of ['companion','scope','app','choice','history','memory','scene','dialogue']){
 const adapted=src('voice-'+name+'.mjs')
   .replace("import {randomUUID} from 'node:crypto'",'const randomUUID=()=>crypto.randomUUID()')
   .replace("import tracks from './data/sample/dialogue/lines.json' with {type:'json'}",'const tracks='+src('data/sample/dialogue/lines.json'))
 save('voice-'+name+'.mjs',adapted)
}
const seconds=s=>s.split(':').reduce((sum,n)=>sum*60+Number(n),0)
const cues=Object.fromEntries(library.map(({id,track})=>[id,src('data'+track).trim().replace(/\r/g,'').split(/\n\n+/).slice(1).map(group=>{
 const [line,...text]=group.split('\n'),[start,end]=line.split(' --> ').map(seconds)
 if(!Number.isFinite(start+end)||end<=start)throw Error('Invalid cue')
 return {start,end,text:text.join(' ')}
})]))
save('cues.js','export const tracks='+JSON.stringify(cues))
save('404.html','<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found · Unspoiled</title><link rel="stylesheet" href="/watch.css"><main><h1>Page not found.</h1><p><a href="/">Return to Unspoiled</a></p><a href="/watch">Open voice player</a></main></html>')
save('_headers',"/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), geolocation=(), microphone=(self)\n  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'\n/unspoiled-share.jpg\n  Cache-Control: public, max-age=86400\n")
console.log('Built public demo at '+out)
