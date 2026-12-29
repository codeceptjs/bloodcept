const EventEmitter = require('events')
class Interface extends EventEmitter {
  constructor(options) {
    super()
    this.input = options && options.input
    this.output = options && options.output
    this.closed = false
    this.line = ''
    const input = this.input
    if (input === process.stdin) {
      // As in Node when nothing is connected to its input.
      process.stderr.write('bloodcept cannot read from the terminal and goes on without an answer\n')
      setImmediate(() => this.close())
    } else if (input && input.on) {
      let rest = ''
      input.on('data', chunk => {
        const lines = (rest + chunk).split(/\r?\n/)
        rest = lines.pop()
        for (const line of lines) this.emit('line', line)
      })
      input.on('end', () => {
        if (rest) this.emit('line', rest)
        this.close()
      })
    }
  }
  setPrompt(text) { this.text = text }
  getPrompt() { return this.text }
  prompt() { if (this.output && this.text) this.output.write(this.text) }
  question(text, options, done) { throw new Error('bloodcept cannot read answers from the terminal') }
  write() {}
  pause() { return this }
  resume() { return this }
  close() {
    if (this.closed) return
    this.closed = true
    this.emit('close')
  }
  async *[Symbol.asyncIterator]() {
    const queue = []
    let wake = () => {}
    this.on('line', line => { queue.push(line); wake() })
    this.on('close', () => wake())
    for (;;) {
      while (queue.length) yield queue.shift()
      if (this.closed) return
      await new Promise(resolve => (wake = resolve))
    }
  }
}
module.exports = {
  Interface, createInterface: (input, output) => new Interface(input && input.input ? input : { input, output }), emitKeypressEvents() {},
  clearLine: (out, dir, done) => out.clearLine(dir, done), cursorTo: (out, x, y, done) => out.cursorTo(x, y, done), moveCursor: (out, dx, dy, done) => out.moveCursor(dx, dy, done), clearScreenDown: (out, done) => out.clearScreenDown(done),
  get promises() { return require('readline/promises') },
}
