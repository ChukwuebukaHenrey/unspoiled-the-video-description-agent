// Original titles and open captions for the walkthrough. No imitation app UI.
// All application panels are real viewport captures from capture.cjs.
const {createCanvas,loadImage,GlobalFonts}=require('@napi-rs/canvas')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const {strict:assert}=require('node:assert')
const work='.local/walkthrough',art=work+'/art',evidence=__dirname+'/../evidence'
fs.mkdirSync(art,{recursive:true})
for(const w of [480,730]){
 const file=work+'/dm-'+w+'.woff2'
 if(!fs.existsSync(file))execFileSync(process.env.FONT_PYTHON||'python3',['-m','fontTools.varLib.instancer','public/home/dm-sans.woff2','wght='+w,'-o',file])
 assert(GlobalFonts.registerFromPath(file,'DM'+w))
}
const ink='#19191b',white='#f8f8f5',lime='#d4e700',orange='#ff5c00',sky='#7acaff',lavender='#ccb8eb'
const black='#101622',muted='#c0bfbe'
function page(name,width=1920,height=1080){
 const c=createCanvas(width,height),g=c.getContext('2d')
 g.imageSmoothingQuality='high'
 const file=path.resolve(art,name+'.png')
 const box=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)}
 const put=(s,x,y,n,color=white,bold=false,align='left',tracking=0)=>{
  g.font=n+'px "DM'+(bold?730:480)+'"'
  g.letterSpacing=tracking+'px'
  g.textAlign=align
  g.fillStyle=color
  const size=g.measureText(s).width
  assert(size<=(align==='center'?2*Math.min(x,width-x):width-x)+1,'Overflow in '+name+' ('+size+' px), '+s)
  g.fillText(s,x,y)
  return size
 }
 const para=(s,x,y,n,w,h,color=white,bold=false,tracking=0)=>{
  const lines=[]
  for(const par of s.split('\n')){
   let line=''
   g.font=n+'px "DM'+(bold?730:480)+'"'
   g.letterSpacing=tracking+'px'
   for(const word of par.split(' ')){
    const candidate=line+' '+word
    if(!line||g.measureText(candidate).width<=w)line=line?candidate:word
    else{lines.push(line);line=word}
   }
   lines.push(line)
  }
  for(const line of lines){
   assert(put(line,x,y,n,color,bold,'left',tracking)<=w+3,'Overflow, '+line)
   y+=h
  }
  return y
 }
 const finish=()=>{fs.writeFileSync(file,c.toBuffer('image/png'));return file}
 return {g,put,para,box,finish}
}
async function studio(){
 const logo=await loadImage(Buffer.from(fs.readFileSync('public/skydive.svg','utf8').replace('<svg ','<svg width="720" height="720" ')))
 const evidenceImages=Object.fromEntries(await Promise.all(['before','diagnostic','after','fields'].map(async name=>[name,await loadImage(evidence+'/'+name+'.png')])))
 const terms=JSON.parse(fs.readFileSync(__dirname+'/../../movement/writer-checks.json')).telephone.rejected
 const label=({g,put},x=58,y=54,size=54)=>{
  g.drawImage(logo,x,y,size,size)
  put('Unspoiled',x+size+10,y+size*.8,size*.8,white,true,'left',-1.8)
 }
 function intro(text){
  const p=page('start'),{g,put,box,finish}=p
  box(0,0,1920,1080,ink)
  label(p,92,76,73)
  put('AUDIO DESCRIPTION',97,321,31,lime,true,'left',3)
  put('Listen first.',86,560,215,white,true,'left',-10)
  put(text,100,748,52,white,false,'left',-1)
  g.drawImage(logo,1344,228,407,407)
  box(100,934,1720,2,'#515154')
  put('ELEPHANTS DREAM',100,1004,29,muted,true,'left',2)
  put('SENTRY AGENT TRACING CHALLENGE',1137,1004,29,muted,true,'left',2)
  return finish()
 }
 function editorial(name,{kicker,title,text,note,theme='app'}){
  const p=page(name,690),{box,put,para,finish}=p
  const accent=theme==='trace'?lavender:theme==='mix'?sky:lime
  box(0,0,690,1080,ink)
  label(p)
  put(kicker.toUpperCase(),62,258,27,accent,true,'left',1.8)
  const bottom=para(title,58,382,79,584,85,white,true,-3.6)
  assert(bottom<=565,'Title too long, '+title)
  box(62,550,75,7,accent)
  const end=para(text,61,638,38,565,49,white,false,-.5)
  assert(end<=966,'Caption too long, '+text)
  put(note,62,1012,25,accent,true)
  return finish()
 }
 function evidencePanel(name){
  const p=page('evidence-'+name,1230),{g,box,put,para,finish}=p
  const diag=name==='diagnostic',after=name==='after'
  box(0,0,1230,1080,black)
  const terminal=evidenceImages[name]
  // Preserve terminal pixels, with the rightmost span IDs cropped per row.
  // Keep the ID-free field rows from jq on a clearly separate lower panel.
  const rows=diag?[1304,1264,901,1074]:after?[1115,1086,854,854,1148,972,1133]:[1144,1111,1144,953,1148,981,1133]
  const start=diag?674:1114,x=diag?40:90,k=diag?.87:1.03
  put('SENTRY CLI',58,98,31,lavender,true,'left',2)
  put(diag?'Writer diagnostic':after?'Revised action review':'Original action review',58,172,49,white,true,'left',-1)
  for(let i=0;i<rows.length;i++){
   const w=rows[i]-x
   g.drawImage(terminal,x,start+40*i,w,40,58,227+40*i*k,w*k,40*k)
  }
  if(diag){
   box(58,431,1105,2,'#464b59')
   put('LOCAL DIAGNOSTIC',58,505,29,sky,true,'left',2)
   put('Two rejected sentences',58,566,43,white,true,'left',-.6)
   for(const [i,r] of terms.entries()){
    put(i===0?'9B':'4B',60,675+i*184,44,i===0?lavender:lime,true)
    para('“'+r.text+'”',171,675+i*184,43,930,57,white,false,-.6)
   }
  }else{
   box(58,563,1105,2,'#464b59')
   put('JQ SUMMARY OF SENTRY CLI OUTPUT',58,638,29,sky,true,'left',1.8)
   g.drawImage(evidenceImages.fields,70,after?872:112,605,280,56,688,701.8,324.8)
   box(36,920,5,92,after?lime:lavender)
  }
  return finish()
 }
 function cinema(name,heading,caption,detail,accent=lime){
  const p=page(name),{box,put,finish}=p
  box(0,0,1920,1080,'#100f10')
  label(p,62,16,52)
  put(heading,960,57,32,accent,true,'center',1)
  put(detail,1512,57,29,muted,true)
  put(caption,960,1022,44,white,true,'center',-.5)
  return finish()
 }
 function credits(text){
  const p=page('credits'),{box,put,para,finish}=p
  box(0,0,1920,1080,ink)
  label(p,92,78,70)
  put('EDITOR REVIEW',100,301,32,lime,true,'left',2)
  para(text,95,419,70,1690,85,white,true,-2.4)
  box(99,628,1716,2,'#565655')
  put('Elephants Dream',100,725,48,white,true,'left',-1)
  put('© copyright 2006, Blender Foundation / Netherlands Media Art Institute / www.elephantsdream.org',100,795,33,white)
  put('CC BY 2.5   •   https://creativecommons.org/licenses/by/2.5/',100,854,32,sky)
  put('Unspoiled trimmed and resized the clip and added pauses and synthetic narration.',100,914,33,white)
  put('Kokoro voices   /   Michael guides the demo. Heart describes the film.',100,995,30,muted)
  return finish()
 }
 function comparison(text,recheckSeconds){
  const p=page(recheckSeconds?'recheck':'comparison'),{box,put,para,finish}=p
  box(0,0,1920,1080,ink)
  label(p,92,76,73)
  put(recheckSeconds?'SECOND RETRY   /   ELEPHANTS DREAM':'SAVED TEST   /   ELEPHANTS DREAM',97,316,31,sky,true,'left',2)
  put(recheckSeconds?'The same five seconds.':'The longer scene.',86,514,recheckSeconds?138:150,white,true,'left',-7)
  para(text,98,658,56,1640,72,white,false,-1)
  box(100,887,1720,2,'#515154')
  put(recheckSeconds?'5.29 s of film':'15.00 s of film',98,978,43,sky,true,'left',-1)
  put((recheckSeconds||21.708).toFixed(2)+' s with description',728,978,43,sky,true,'left',-1)
  put('Kokoro Heart',1518,978,43,sky,true,'left',-1)
  return finish()
 }
 return {intro,editorial,evidencePanel,cinema,credits,comparison}
}
module.exports={studio}
if(require.main===module)studio().then(s=>{
 s.intro('Without looking, what does the man do while he speaks?')
 s.editorial('trial',{kicker:'01   /   Upload',title:'Follow the\naction.',text:'Unspoiled drafts audio descriptions for editors working with blind and low-vision audiences.',note:'LOCAL RUN   /   5.29 SECONDS'})
 for(const name of ['before','diagnostic','after'])s.evidencePanel(name)
 s.cinema('movie','ORIGINAL SOUND','Emo, look. I mean, listen.','ELEPHANTS DREAM')
 s.credits('An offer is visible. Whether anyone takes the receiver is still uncertain.')
})
