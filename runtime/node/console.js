const { sys, blood } = internal
const process = require('process')

class Console {
  constructor(out, err) {
    if (out && out.stdout) {
      err = out.stderr
      out = out.stdout
    }
    const to = { out: () => out || process.stdout, err: () => err || out || process.stderr }
    let indent = ''
    const counts = new Map()
    const times = new Map()
    const text = args => {
      if (args.length === 1 && typeof args[0] === 'string') return args[0]
      if (args.every((a, i) => typeof a === 'string' && (i || !a.includes('%')))) return args.join(' ')
      return require('util').formatWithOptions({ colors: !!to.out().isTTY }, ...args)
    }
    const print = (where, args) => {
      let line = text(args)
      if (indent) line = indent + line.replace(/\n/g, '\n' + indent)
      to[where]().write(line + '\n')
    }
    const log = (...args) => print('out', args)
    const error = (...args) => print('err', args)
    const spent = label => {
      const ms = blood.now() - times.get(label)
      return label + ': ' + (ms >= 1000 ? (ms / 1000).toFixed(3) + 's' : ms.toFixed(3) + 'ms')
    }
    Object.assign(this, {
      log, info: log, debug: log, error, warn: error,
      dir: (value, options) => print('out', [require('util').inspect(value, { customInspect: false, ...options })]),
      dirxml: log,
      trace(...args) {
        const err = { name: 'Trace', message: text(args) }
        error('Trace' + (args.length ? ': ' + err.message : '') + '\n' + new Error().stack.split('\n').slice(2).join('\n'))
      },
      assert(ok, ...args) { if (!ok) error(...(args.length && typeof args[0] === 'string' ? ['Assertion failed: ' + args[0], ...args.slice(1)] : ['Assertion failed', ...args])) },
      group(...args) {
        if (args.length) log(...args)
        indent += '  '
      },
      groupEnd() { indent = indent.slice(2) },
      count(label = 'default') {
        counts.set(label, (counts.get(label) || 0) + 1)
        log(label + ': ' + counts.get(label))
      },
      countReset(label = 'default') { counts.delete(label) },
      time(label = 'default') { times.set(label, blood.now()) },
      timeEnd(label = 'default') {
        if (times.has(label)) log(spent(label))
        times.delete(label)
      },
      timeLog(label = 'default', ...args) { if (times.has(label)) log(spent(label), ...args) },
      table(rows) {
        if (rows === null || typeof rows !== 'object') return log(rows)
        const lines = Object.entries(rows)
        const simple = lines.some(([, row]) => row === null || typeof row !== 'object')
        const names = [...new Set(lines.flatMap(([, row]) => (row && typeof row === 'object' ? Object.keys(row) : [])))]
        const { inspect } = require('util')
        const head = ['(index)', ...names, ...(simple ? ['Values'] : [])]
        const body = lines.map(([key, row]) => [key, ...names.map(n => (row && typeof row === 'object' && n in row ? inspect(row[n]) : '')), ...(simple ? [row === null || typeof row !== 'object' ? inspect(row) : ''] : [])])
        const width = head.map((h, i) => Math.max(h.length, ...body.map(r => r[i].length)))
        const line = (cells, l, m, r) => l + cells.join(m) + r
        const fill = row => line(row.map((c, i) => ' ' + c.padEnd(width[i]) + ' '), '│', '│', '│')
        const rule = (l, m, r) => line(width.map(w => '─'.repeat(w + 2)), l, m, r)
        log([rule('┌', '┬', '┐'), fill(head), rule('├', '┼', '┤'), ...body.map(fill), rule('└', '┴', '┘')].join('\n'))
      },
      clear() { if (to.out().isTTY) to.out().write('\x1b[1;1H\x1b[0J') },
    })
    this.groupCollapsed = this.group
  }
}
const console = new Console()
console.Console = Console
module.exports = console
