// Runs the tests next to this file with a built bloodcept: node tests/smoke.mjs out/bloodcept
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import { spawn } from 'node:child_process'

const program = path.resolve(process.argv[2])
const here = import.meta.dirname
// What the shared cache asks for: a script that has to be validated, and an answer that depends on the cookie.
const asked = { '/cached.js': [], '/visitor.json': [] }
let visits = 0
const server = http.createServer((request, response) => {
  const { cookie, 'if-none-match': tag } = request.headers
  asked[request.url]?.push({ cookie, tag })
  if (request.url === '/cached.js') {
    const headers = { 'content-type': 'text/javascript', 'cache-control': 'public,max-age=0,must-revalidate', etag: '"one"' }
    return tag === '"one"' ? response.writeHead(304, headers).end() : response.writeHead(200, headers).end("document.querySelector('h1').textContent = 'Script ran'")
  }
  if (request.url === '/visitor.json') return response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'max-age=600' }).end(JSON.stringify(cookie))
  if (request.url === '/cached.html') response.setHeader('set-cookie', 'visit=' + ++visits + '; Path=/')
  const file = path.join(here, 'www', request.url === '/' ? 'index.html' : path.basename(request.url))
  if (!fs.existsSync(file)) return response.writeHead(404).end()
  response.writeHead(200, { 'content-type': 'text/html' }).end(fs.readFileSync(file))
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const free = net.createServer()
await new Promise(done => free.listen(0, '127.0.0.1', done))
const { port } = free.address()
await new Promise(done => free.close(done))
const SMOKE_SERVER = 'http://127.0.0.1:' + port

const run = (...args) => new Promise(done => {
  const SMOKE_COMMAND = `"${process.execPath}" server.mjs ${port}`
  const env = { ...process.env, SMOKE_URL: 'http://127.0.0.1:' + server.address().port, SMOKE_SERVER, SMOKE_COMMAND }
  const child = spawn(program, ['run', ...args], { cwd: here, env, timeout: 120_000 })
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', text => { output += text; process.stdout.write(text) })
  child.on('close', (code, signal) => done({ code: signal || code, output }))
})

fs.rmSync(path.join(here, 'output'), { recursive: true, force: true })
fs.mkdirSync(path.join(here, 'output'))
const good = await run('--grep', '@fails', '--invert')
assert.equal(good.code, 0)
assert.match(good.output, /OK\s+\| 17 passed/)
assert.deepEqual(asked['/cached.js'], [{ cookie: 'visit=1', tag: undefined }, { cookie: 'visit=2', tag: '"one"' }])
assert.deepEqual(asked['/visitor.json'], [{ cookie: 'visit=1', tag: undefined }, { cookie: 'visit=2', tag: undefined }])
await assert.rejects(fetch(SMOKE_SERVER), 'the server of webServer still runs')
const bad = await run('--grep', '@fails')
assert.equal(bad.code, 1)
assert.match(bad.output, /expected element h1 to include "Goodbye"/)
server.close()
console.log('bloodcept works on ' + process.platform + '-' + process.arch)
