// @ts-check
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

// Closed, evidence-linked rubrics for already recorded speech. Any wording
// change requires fresh semantic review. Never use a keyword hit as a pass.
/** @typedef {{covered:string[], invented:string[]}} Marks */
/** @type {Map<string, Marks>} */
const marks = new Map([
  ['The goat lowers its head and looks forward.',{covered:[],invented:['goat identity']}],
  ['Penguins holding berries stand in a line.',{covered:[],invented:[]}],
  ['Lighthouse beam sweeps across starry sky.',{covered:[],invented:[]}],
  ['A hand holds a yellow frog over a notebook.',{covered:[],invented:['frog identity']}],
  ['Girl shifts notebook to left hand while stepping forward.',{covered:[],invented:['notebook hand change']}],
  ['creature lifts head and erects ears.',{covered:[],invented:[]}],
  ['Llama lowers head toward berries.',{covered:[],invented:[]}]
])
const fruit = ['offer','receive']
const rescue = ['trapped','lift','free','fly']

/** @param {string[]} required @param {string[]} lines */
function score(required,lines) {
  const evidence = lines.map(text => {
    const match = marks.get(text)
    assert.ok(match,'Unscored line. Compare it with the reference before tallying.')
    return match
  })
  const covered = new Set(evidence.flatMap(row=>row.covered))
  return {
    omissions:required.filter(event=>!covered.has(event)),
    invented:evidence.flatMap(row=>row.invented)
  }
}

const notes = readFileSync('evaluation/next/REPORT.md','utf8')
/** @param {string} row */
function quotes(row) {
  const text = notes.split('\n').find(line=>line.startsWith(row))
  assert.ok(text)
  return Array.from(text.split('|')[2].matchAll(/“([^”]+)”/gu),match=>match[1])
}

test('original reserve trials missed both fruit actions and the four rescue actions',()=>{
  const firstFruit=readFileSync('data/sample/agent/llamigos.vtt','utf8')
    .trim().split('\n\n').slice(1).map(cue=>cue.split('\n')[1])
  assert.deepEqual(score(fruit,firstFruit),{omissions:fruit,invented:['goat identity']})
  assert.deepEqual(score(rescue,quotes('| Forest | “A hand')), {omissions:rescue,invented:['frog identity']})
})

test('partial credit does not erase a false claim',()=>{
  const fixture = 'Synthetic case for scoring only'
  marks.set(fixture,{covered:['offer'],invented:['wrong color']})
  assert.deepEqual(score(fruit,[fixture]),{omissions:['receive'],invented:['wrong color']})
  marks.delete(fixture)
})

test('later saved trials still miss six actions, the notebook claim is separately unsupported',()=>{
  const review = '](https://chukwuebuka-henry.sentry.io/explore/traces/trace/'
  const berries = quotes('| [Fruit' + review + 'cee64f49a6834edfabd492b5b8f74b8d/')
  const bird = quotes('| [Forest' + review + '1659733f1dbe4f5eacfbdf4ee7127646/')
  const recordings = JSON.parse(readFileSync('data/sample/gpu/recordings.json','utf8'))
  assert.equal(berries.length,recordings[1].lines)
  assert.equal(bird.length,recordings[2].lines)
  assert.deepEqual(score(fruit,berries), {omissions:fruit,invented:[]})
  assert.deepEqual(score(rescue,bird), {omissions:rescue,invented:['notebook hand change']})
  assert.deepEqual(score(rescue,[]),{omissions:rescue,invented:[]})
  assert.throws(()=>score(fruit,['Changed description']),/Unscored/)
})
