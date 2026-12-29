const posix = require('bloodcept:path')
if (!posix.toNamespacedPath) posix.toNamespacedPath = path => path
if (!posix.matchesGlob) posix.matchesGlob = (path, pattern) => require('bloodcept:minimatch').minimatch(path, pattern)
const { resolve } = posix
posix.resolve = (...parts) => resolve(require('process').cwd(), ...parts)
posix.posix = posix
posix.win32 = { ...posix, sep: '\\', delimiter: ';' }
posix.win32.win32 = posix.win32
module.exports = posix
