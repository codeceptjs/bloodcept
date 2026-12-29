const Stream = require('bloodcept:stream')
const web = require('stream/web')
Stream.setDefaultHighWaterMark = () => {}
Stream.getDefaultHighWaterMark = objects => (objects ? 16 : 65536)
if (!Stream.Readable.toWeb) Stream.Readable.toWeb = from => new web.ReadableStream({
  start(controller) {
    from.on('data', chunk => controller.enqueue(chunk))
    from.on('end', () => controller.close())
    from.on('error', err => controller.error(err))
  },
  cancel() { from.destroy() },
})
Stream.Readable.fromWeb = stream => Stream.Readable.from((async function* () {
  const reader = stream.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    yield Buffer.from(value)
  }
})())
module.exports = Stream
