// @ts-check
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { isIPv4 } from 'node:net'

/** Only an explicitly selected LAN address or loopback. No directory mapping,
 * no request logging, no uploads. Plain HTTP, for trusted local Wi-Fi only.
 * @param {string} host @param {Buffer} bytes */
export function listenerServer(host,bytes) {
  if (!isIPv4(host) || !/^(?:127\.0\.0\.1$|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/u.test(host)) {
    throw Error('Choose a private IPv4 address such as 192.168.1.20 on your trusted local network.')
  }
  const path = '/' + randomBytes(18).toString('hex')
  const server = createServer((req,res) => {
    const allowed = req.method === 'GET' && req.url === path &&
      req.headers.host === host + ':' + req.socket.localPort
    res.writeHead(allowed ? 200 : 404, {
      'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store',
      'X-Frame-Options':'DENY', 'X-Content-Type-Options':'nosniff',
      'Permissions-Policy':'microphone=(), camera=(), geolocation=()', 'Referrer-Policy':'no-referrer'
    })
    res.end(allowed ? bytes : '')
  })
  return {server,path}
}

if (import.meta.main) {
  const host = process.argv[2]
  const html = readFileSync(new URL('../.local/pilot/listener.html',import.meta.url))
  const {server,path} = listenerServer(host,html)
  server.listen(0,host,() => {
    const address = server.address()
    if (address && typeof address === 'object') {
      console.log('Private listener page http://' + host + ':' + address.port + path + '\nPress Ctrl+C once loaded.')
    }
  })
}
