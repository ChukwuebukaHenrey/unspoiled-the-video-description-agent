// @ts-check
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {mkdirSync,copyFileSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync,unlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {validateRecords,validateDependencies} from './rights/records.mjs'
import {validateRights} from './rights/check.mjs'

test('every term and independently licensed layer must be present',()=>{
  /** @type {import('./rights/records.mjs').Inventory} */
  const files = JSON.parse(readFileSync('rights/files.json','utf8'))
  const sources = JSON.parse(readFileSync('rights/sources.json','utf8'))
  const audio = sources['sintel.soundtrack']
  validateRecords(files,sources)
  for(const field of ['owner','sourceUrl','licence','allowedUses','credit','changes']){
    const altered = {...sources,'sintel.soundtrack':{...audio,[field]:' '}}
    assert.throws(()=>validateRecords(files,altered),new RegExp('soundtrack.'+field))
  }
  assert.throws(()=>validateRecords(files,{...sources,'sintel.soundtrack':{...audio,sourceUrl:'mailto:owner'}}),/source link/)
  const incomplete = {...sources}
  delete incomplete.am_michael
  assert.throws(()=>validateRecords(files,incomplete),/Incomplete/)
  for(const [name,layers] of [
    ['pages/original.mp4',['sintel.picture','elephants.soundtrack']],
    ['michael.m4a',['sintel.soundtrack','script','af_heart']],
    ['narrated.m4a',['script','af_heart']],
    ['words.vtt',['sintel.soundtrack']],
    ['speech-voice.m4a',['af_heart']],
    ['pages/dialogue.json',['script']],
    ['data/sample/dialogue/lines.json',['sintel.subtitle']],
    ['pilot/scenes.mjs',['pilot','flite.rms']],
    ['pilot/scenes.mjs',['pilot','flite.slt']],
    ['dialogue.json',[]]
  ]){
    assert.ok(typeof name==='string' && Array.isArray(layers))
    assert.throws(()=>validateRecords({[name]:{sha256:'a'.repeat(64),layers}},sources))
  }
})

test('unlicensed dependency and unreviewed use of the Sentry CLI licence fail',()=>{
  validateDependencies({'node_modules/sentry':{license:'FSL-1.1-Apache-2.0'},sdk:{license:'MIT'}})
  for(const entry of [{},{license:'UNKNOWN'},{license:'FSL-1.1-Apache-2.0'}]){
    assert.throws(()=>validateDependencies({replacement:entry}),/Review package/)
  }
})

test('static release accepts only the exact source edition, notices and dialogue',t=>{
  const output=mkdtempSync(join(tmpdir(),'unspoiled-rights-'))
  t.after(()=>rmSync(output,{recursive:true,force:true}))
  mkdirSync(join(output,'sample'))
  mkdirSync(join(output,'home'))
  const movie=join(output,'sample/original.mp4')
  const dialogue=join(output,'dialogue.json')
  copyFileSync('pages/original.mp4',movie)
  copyFileSync('pages/dialogue.json',dialogue)
  copyFileSync('pages/unspoiled-share.jpg',join(output,'unspoiled-share.jpg'))
  for(const file of ['skydive.svg','home/dm-sans.woff2','home/OFL.txt']){
    copyFileSync('public/'+file,join(output,file))
  }
  assert.throws(()=>validateRights(output),/marks.svg/)
  copyFileSync('public/home/marks.svg',join(output,'home/marks.svg'))
  validateRights(output)
  validateRights(output)
  const notice=readFileSync(join(output,'credits.html'),'utf8')
  for(const line of ['Blender Foundation','https://durian.blender.org/sharing/','https://creativecommons.org/licenses/by/3.0/','trimmed','narration','/home/OFL.txt','MIT License','href="/skydive.svg"']){
    assert.ok(notice.includes(line),line)
  }
  assert.doesNotMatch(notice,/<(?:style|script)\b/)
  for(const [name,value] of [
    ['old.vtt','old captions'],['review.mp4','review'],['x.m4a','draft'],
    ['subtitle.json','{}'],['stale.html','data:video/mp4;base64,'+'a'.repeat(30)],
    ['asset.js','\0\0ftypisom'],['unnamed','unknown media']
  ]){
    assert.ok(name && value)
    const target=join(output,name)
    writeFileSync(target,value)
    assert.throws(()=>validateRights(output),/Unregistered/)
    unlinkSync(target)
  }
  const alias=join(output,'alias.js')
  symlinkSync(movie,alias)
  assert.throws(()=>validateRights(output),/Invalid release entry/)
  unlinkSync(alias)
  writeFileSync(movie,'wrong cut')
  assert.throws(()=>validateRights(output),/media change/)
  copyFileSync('pages/original.mp4',movie)
  writeFileSync(dialogue,'{"bowl":[]}')
  assert.throws(()=>validateRights(output),/media change/)
  unlinkSync(dialogue)
  assert.throws(()=>validateRights(output),/Missing release assets/)
  copyFileSync('pages/dialogue.json',dialogue)
  writeFileSync(join(output,'credits.html'),'missing credits')
  assert.throws(()=>validateRights(output),/Unexpected credits/)
})
