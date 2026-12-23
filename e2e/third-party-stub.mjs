// Stands in for every server that is not this site while the browser tests run, so no test waits on the internet.
// playwright.config.ts starts it and points Chromium's resolver at it (--host-resolver-rules): every host but
// localhost reaches this port. It answers each request with an empty 200, so the analytics script (gc.zgo.at)
// loads at once, defines nothing, and logs no console error; a test that needs it to do something routes it itself
// (analytics.spec.ts). A resolver rule rather than page.route because routing turns the browser's HTTP cache off,
// and some tests depend on the cache (a cached second visit), and because it also covers browser.newContext().
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 4399);
createServer((request, response) => {
  const type = /\.css(\?|$)/.test(request.url ?? '') ? 'text/css' : /\.js(\?|$)/.test(request.url ?? '') ? 'text/javascript' : 'text/html';
  response.writeHead(200, { 'content-type': type, 'content-length': 0 });
  response.end();
}).listen(port, '127.0.0.1');
