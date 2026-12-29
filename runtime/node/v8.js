const { blood } = internal
module.exports = {
  ...require('bloodcept:unenv_v8'),
  getHeapStatistics: () => ({ total_heap_size: blood.memory(), used_heap_size: blood.memory(), heap_size_limit: 2147483648, total_available_size: 2147483648 - blood.memory() }),
  serialize: value => Buffer.from(JSON.stringify(value)), deserialize: bytes => JSON.parse(bytes.toString()),
}
