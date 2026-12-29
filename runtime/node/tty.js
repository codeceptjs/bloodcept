const { info } = internal
module.exports = { isatty: fd => !!info.tty[fd], WriteStream: process.stdout.constructor, ReadStream: process.stdin.constructor }
