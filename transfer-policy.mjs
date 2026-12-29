// @ts-check
// The header only signals a UI decision. It is not authentication. Never
// enable uploads on a publicly accessible instance.
const paths = new Set(['/upload','/stories','/progressive/start','/progressive/data'])

/**
 * @param {Pick<import('node:http').IncomingMessage, 'url'|'method'|'headers'>} request
 * @param {boolean} enabled
 */
export function denyMovieTransfer({url='',method,headers},enabled) {
 if (method !== 'POST' || !(paths.has(url) || /^\/stories\/[a-f0-9]{32}\/result$/.test(url))) return false
 const site = headers['sec-fetch-site']
 return !enabled || headers['x-unspoiled-upload'] !== 'allow' ||
   (site !== undefined && site !== 'same-origin')
}
