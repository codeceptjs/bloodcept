// Runs the tests next to this file with a built bloodcept: node tests/bloodcept/smoke.mjs out/bloodcept
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { spawn } from 'node:child_process'

const program = path.resolve(process.argv[2])
const here = import.meta.dirname
const server = http.createServer((request, response) => {
  const file = path.join(here, 'www', request.url === '/' ? 'index.html' : path.basename(request.url))
  if (!fs.existsSync(file)) return response.writeHead(404).end()
  response.writeHead(200, { 'content-type': 'text/html' }).end(fs.readFileSync(file))
})
await new Promise(done => server.listen(0, '127.0.0.1', done))

const run = (...args) => new Promise(done => {
  const env = { ...process.env, SMOKE_URL: 'http://127.0.0.1:' + server.address().port }
  const child = spawn(program, ['run', ...args], { cwd: here, env, timeout: 120_000 })
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', text => { output += text; process.stdout.write(text) })
  child.on('close', (code, signal) => done({ code: signal || code, output }))
})

fs.rmSync(path.join(here, 'output'), { recursive: true, force: true })
fs.mkdirSync(path.join(here, 'output'))
const good = await run('--grep', '@fails', '--invert')
assert.equal(good.code, 0)
assert.match(good.output, /OK\s+\| 11 passed/)
const bad = await run('--grep', '@fails')
assert.equal(bad.code, 1)
assert.match(bad.output, /expected element h1 to include "Goodbye"/)
server.close()
console.log('bloodcept works on ' + process.platform + '-' + process.arch)
