// What webServer in codecept.conf.ts starts: node server.mjs PORT
import http from 'node:http'

http.createServer((request, response) => response.end('started by webServer')).listen(+process.argv[2], '127.0.0.1')
