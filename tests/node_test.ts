import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import { exec, spawn } from 'node:child_process'
import { once } from 'node:events'
import { promisify } from 'node:util'
import { visits } from './pages/shared.js'
import { greeting } from '@words/greeting'
import { Box, Shape, Shapes, Size } from '@words/shapes'

type Person = { name: string; age?: number }
enum Mode {
  Fast = 'fast',
}

const until = async (done: () => boolean) => {
  for (const end = Date.now() + 5000; !done(); await new Promise(next => setTimeout(next, 10))) assert.ok(Date.now() < end, 'it took too long')
}
const isRunning = (pid: number) => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

Feature('Node and TypeScript')

Scenario('types, files, commands and requests', async () => {
  const person: Person = { name: 'Zoe' }
  assert.equal(person.name + Mode.Fast, 'Zoefast')
  await fs.writeFile('output/some.txt', 'some text')
  assert.equal(await fs.readFile('output/some.txt', 'utf8'), 'some text')
  const { stdout } = await promisify(exec)('echo $((40 + 2)) && uname -s')
  assert.equal(stdout, '42\n' + os.type() + '\n')
  const page = await fetch(process.env.SMOKE_URL + '/')
  assert.equal(page.status, 200)
  assert.match(await page.text(), /<h1>Hello<\/h1>/)
  assert.equal((await fetch(process.env.SMOKE_URL + '/nothing')).status, 404)
})

Scenario('a server that webServer has started', async () => {
  assert.equal(await (await fetch(process.env.SMOKE_SERVER + '/')).text(), 'started by webServer')
})

Scenario('a process beside the test', async () => {
  const child = spawn('sh', ['-c', 'echo ready; read line; echo "got $line"; exec sleep 60'])
  let said = ''
  child.stdout.on('data', data => (said += data))
  await until(() => said === 'ready\n')
  child.stdin.write('words\n')
  await until(() => said === 'ready\ngot words\n')
  assert.equal(child.exitCode, null)
  child.kill()
  assert.deepEqual(await once(child, 'close'), [null, 'SIGTERM'])
  assert.equal(child.kill(), false)
})

Scenario('processes that end, fail and are stopped as a group', async () => {
  const [silent, missing, group] = [spawn('exit 3', { shell: true, stdio: 'ignore' }), spawn('no-such-program'), spawn('sleep 60 & echo $!; wait', { shell: true, detached: true })]
  const [closed, error, [pid]] = await Promise.all([once(silent, 'close'), once(missing, 'error'), once(group.stdout, 'data')])
  assert.deepEqual(closed, [3, null])
  assert.equal(error[0].code, 'ENOENT')
  assert.ok(isRunning(+pid))
  process.kill(-group.pid!, 'SIGKILL')
  await until(() => !isRunning(+pid))
  const { stdout } = await promisify(exec)('head -c 3000000 /dev/zero | tr "\\0" x')
  assert.equal(stdout.length, 3000000)
  await assert.rejects(promisify(exec)('echo no >&2; exit 4'), { code: 4, stderr: 'no\n' })
  await assert.rejects(promisify(exec)('sleep 60', { timeout: 50 }), { killed: true, signal: 'SIGTERM' })
})

Scenario('requests with the http module', async () => {
  const get = (url: string) => new Promise<string>((done, fail) => {
    http.get(url, response => {
      let body = String(response.statusCode)
      response.on('data', chunk => (body += chunk))
      response.on('end', () => done(body))
    }).on('error', fail)
  })
  assert.match(await get(process.env.SMOKE_URL + '/'), /^200[^]*<h1>Hello<\/h1>/)
  await assert.rejects(get('http://127.0.0.1:65533/'), { code: 'ECONNREFUSED' })
})

Scenario('TypeScript that has to be rewritten, aliases and lines', () => {
  const size: Size = 2
  const shape: Shape = Shapes.square
  assert.equal(greeting, 'Hello')
  assert.deepEqual([new Box(size).size, shape.name], [2, 'square'])
  const lines = [new Error('here')].map((error: Error) => error.stack!.match(/node_test\.ts:(\d+)/)![1])
  assert.deepEqual(lines, ['91'])
})

Scenario('page objects share what they import', async ({ first, second }) => {
  first.visit()
  second.visit()
  assert.deepEqual(visits, ['first', 'second'])
})

Scenario('page objects that need CodeceptJS to be loaded', async ({ placed, aliased }) => {
  assert.equal(placed.place, process.cwd() + '/pages')
  assert.equal(aliased.greeting, 'Hello')
})
