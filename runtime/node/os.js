const { info } = internal
const machine = require('bloodcept:machine')
const names = { linux: 'Linux', darwin: 'Darwin', win32: 'Windows_NT' }
const cpus = Array.from({ length: 4 }, () => ({ model: 'cpu', speed: 0, times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 } }))
module.exports = {
  EOL: '\n',
  devNull: '/dev/null',
  constants: machine.os,
  arch: () => machine.arch,
  machine: () => (machine.arch === 'x64' ? 'x86_64' : info.platform === 'linux' ? 'aarch64' : 'arm64'),
  platform: () => info.platform,
  type: () => names[info.platform] || info.platform,
  release: () => { try { return require('fs').readFileSync('/proc/sys/kernel/osrelease', 'utf8').trim() } catch { return '' } },
  version: () => '',
  hostname: () => info.host,
  homedir: () => info.env.HOME || '/',
  tmpdir: () => (info.env.TMPDIR || info.env.TMP || info.env.TEMP || '/tmp').replace(/(.)\/$/, '$1'),
  endianness: () => 'LE',
  cpus: () => cpus,
  availableParallelism: () => cpus.length,
  totalmem: () => 8589934592,
  freemem: () => 4294967296,
  loadavg: () => [0, 0, 0],
  uptime: () => require('process').uptime(),
  networkInterfaces: () => ({ lo: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' }] }),
  userInfo: () => ({ username: info.env.USER || info.env.LOGNAME || 'user', uid: 1000, gid: 1000, shell: info.env.SHELL || null, homedir: info.env.HOME || '/' }),
  getPriority: () => 0,
  setPriority() {},
}
