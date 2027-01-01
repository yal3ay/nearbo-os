// 打开电脑上的模拟手机，只有这台电脑自己连得上。node tools/serve.js [端口]
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), { net, faults } = require("../sdk/system.js").NbSystem;
const root = path.resolve(__dirname, ".."), apps = path.join(root, "apps"), port = +process.argv[2] || 8055, MOST = 4 << 20;
const kind = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg" };
const read = id => { try { return JSON.parse(fs.readFileSync(path.join(apps, id, "app.json"), "utf8")); } catch { return null; } };
const stamp = d => { let s = ""; for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) s += stamp(p); else if (f.isFile()) { const t = fs.statSync(p); s += `${f.name}:${t.mtimeMs}:${t.size};`; } } return s; };
function list() {
  return fs.readdirSync(apps, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith(".")).map(d => { const m = path.join(apps, d.name, "main.js"); return { id: d.name, app: read(d.name), stamp: stamp(path.join(apps, d.name)), size: fs.existsSync(m) ? fs.statSync(m).size : 0 }; });
}
// 替应用上网：浏览器不让直接连别的网站，手机上没有这个限制。只连 app.json 写明的，转去别处的不跟
async function out(q) {
  const app = read(String(q.id)); if (!/^[a-z0-9.]+$/.test(q.id) || !app || faults(app, q.id).length || !app.permissions.includes("net")) throw new Error("没有写要用这个");
  let r = net(app, q); const stop = AbortSignal.timeout(10000);
  for (let i = 0; i < 6; i++) {
    const a = await fetch(r.url, { method: r.way, headers: r.headers, body: r.way === "POST" ? r.body : undefined, redirect: "manual", signal: stop }), to = a.headers.get("location");
    if ([301, 302, 303, 307, 308].includes(a.status) && to) {
      const url = new URL(to, r.url).href, way = a.status === 307 || a.status === 308 ? r.way : "GET"; let next;
      try { next = net(app, { way, url, headers: r.headers, body: way === "POST" ? r.body : "" }); } catch { throw new Error("对方要转去没有写明的网站"); }
      r = next; continue;
    }
    const v = []; let n = 0; if (a.body) for await (const b of a.body) { n += b.length; if (n > MOST) throw new Error("回来的东西太大"); v.push(b); }
    return { status: a.status, text: Buffer.concat(v).toString("utf8") };
  }
  throw new Error("连不上");
}
const mine = h => [`127.0.0.1:${port}`, `localhost:${port}`].includes(h);
http.createServer(async (q, r) => {
  const say = (code, v) => { r.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); r.end(JSON.stringify(v)); };
  // 别的网页借浏览器来敲门的，一律不理
  if (!mine(q.headers.host) || (q.headers.origin && !mine(q.headers.origin.replace(/^http:\/\//, "")))) return say(403, { err: "不是模拟手机自己" });
  const url = q.url.split("?")[0];
  if (url === "/") { r.writeHead(302, { Location: "/sdk/phone.html" }); return r.end(); }
  if (url === "/apps.json") try { return say(200, list()); } catch (e) { return say(500, { err: e.message }); }
  if (url === "/net") {
    if (q.method !== "POST" || q.headers["x-nb"] !== "1") return say(403, { err: "不对" });
    try { const v = []; let n = 0; for await (const b of q) { n += b.length; if (n > MOST) throw new Error("要发的太大"); v.push(b); } return say(200, await out(JSON.parse(Buffer.concat(v)))); }
    catch (e) { return say(200, { err: e.name === "TimeoutError" ? "等太久了" : e.message === "fetch failed" ? "连不上" : e.message }); }
  }
  let f; try { f = path.join(root, decodeURIComponent(url)); } catch { f = root; }
  const ok = ["sdk", "apps", "icons"].some(d => f.startsWith(path.join(root, d) + path.sep)) && kind[path.extname(f)];
  if (!ok || !fs.existsSync(f) || !fs.realpathSync(f).startsWith(fs.realpathSync(root) + path.sep)) return say(404, { err: "没有这个文件" });
  r.writeHead(200, { "Content-Type": kind[path.extname(f)] + "; charset=utf-8", "Cache-Control": "no-store" }); fs.createReadStream(f).pipe(r);
}).listen(port, "127.0.0.1", () => console.log(`模拟手机开好了，用浏览器打开：\nhttp://127.0.0.1:${port}/\n改了 apps/ 里的文件会自动重开。关掉按 Ctrl+C`)).on("error", e => { console.error(e.code === "EADDRINUSE" ? `端口 ${port} 有人在用，换一个：node tools/serve.js ${port + 1}` : e.message); process.exit(1); });
