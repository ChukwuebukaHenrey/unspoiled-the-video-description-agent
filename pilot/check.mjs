// @ts-check
import { readFileSync } from 'node:fs'
import { buildDrafts, validateReceipt } from './review.mjs'

const id = process.argv[2]
const path = process.argv[3]
const mix = buildDrafts().find(edition => edition.id === id)
if (!mix || !path) throw Error('Use node pilot/check.mjs MIX-ID PATH-TO-PRIVATE-RECEIPT.json')
validateReceipt(mix, JSON.parse(readFileSync(path,'utf8')))
console.log('Line checks passed for ' + mix.id + '. Publication remains disabled pending rights and release review.')
