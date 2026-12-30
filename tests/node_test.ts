import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import { exec } from 'node:child_process'
import { promisify } from 'node:util'
import { visits } from './pages/shared.js'
import { greeting } from '@words/greeting'
import { Box, Shape, Shapes, Size } from '@words/shapes'

type Person = { name: string; age?: number }
enum Mode {
  Fast = 'fast',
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
  assert.deepEqual(lines, ['48'])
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
