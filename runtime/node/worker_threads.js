const none = name => class { constructor() { throw new Error('worker_threads.' + name + ' is not supported by bloodcept: tests already run in one fast process') } }
module.exports = {
  isMainThread: true, parentPort: null, workerData: null, threadId: 0, resourceLimits: {}, SHARE_ENV: Symbol('SHARE_ENV'),
  Worker: none('Worker'), MessageChannel: globalThis.MessageChannel, MessagePort: globalThis.MessagePort, BroadcastChannel: globalThis.BroadcastChannel,
  markAsUntransferable() {}, moveMessagePortToContext() {}, receiveMessageOnPort() {}, getEnvironmentData() {}, setEnvironmentData() {},
}
