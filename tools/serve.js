// 电脑上的预览：只在本机能打开。node tools/serve.js [端口]
const http = require("http"), fs = require("fs"), path = require("path");
const root = path.resolve(__dirname, ".."), port = +process.argv[2] || 8055;
const kind = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp" };
http.createServer((q, r) => {
  let f; try { f = path.join(root, decodeURIComponent(q.url.split("?")[0])); } catch { f = root; }
  const ok = ["sdk", "apps"].some(d => f.startsWith(path.join(root, d) + path.sep)) && kind[path.extname(f)];
  if (!ok || !fs.existsSync(f)) { r.writeHead(404); return r.end("没有这个文件"); }
  r.writeHead(200, { "Content-Type": kind[path.extname(f)] + "; charset=utf-8", "Cache-Control": "no-store" }); fs.createReadStream(f).pipe(r);
}).listen(port, "127.0.0.1", () => {
  for (const a of fs.readdirSync(path.join(root, "apps"))) if (!a.startsWith(".")) console.log(`http://127.0.0.1:${port}/sdk/preview.html?app=${a}`);
});
