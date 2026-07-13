import http from "node:http";

const PORT = Number(process.argv[2] || 7777);

const server = http.createServer((req, res) => {
  // Echo the request headers this server actually received into the page body.
  const body = JSON.stringify(req.headers, null, 0);
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><pre id="h">${body}</pre>`);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`echo listening on http://127.0.0.1:${PORT}`);
});
