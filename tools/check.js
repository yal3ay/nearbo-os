// 检查 apps/ 里的应用：node tools/check.js [应用编号]。会运行应用的代码，不信任的别在自己电脑上跑
"use strict";
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const { make, PERMS } = require("../sdk/nb.js").NbMock, root = path.resolve(__dirname, "../apps");
const BAN = ["window", "document", "fetch", "localStorage", "XMLHttpRequest", "WebSocket", "eval", "Function", "require", "import", "process", "globalThis", "setInterval"];

function still(dir, id) {
  const bad = [], need = (y, s) => { if (!y) bad.push(s); };
  let app = {};
  try { app = JSON.parse(fs.readFileSync(path.join(dir, "app.json"), "utf8")); } catch (e) { return [["app.json 读不了：" + e.message], app]; }
  need(/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/.test(id), "应用编号要像 com.名字.应用，只用小写字母和数字");
  need(app.id === id, "app.json 的 id 要和文件夹名字一样");
  need(typeof app.name === "string" && app.name.length >= 1 && [...app.name].length <= 12, "name 要有，最多 12 个字");
  need(/^\d+\.\d+\.\d+$/.test(app.version), "version 要像 1.0.0");
  need(app.api === "0.3", "api 现在要写 0.3");
  need(typeof app.author === "string" && app.author, "要写 author");
  need(Array.isArray(app.say) && app.say.length <= 8 && app.say.every(x => typeof x === "string"), "say 要是一组句子，最多 8 句");
  need(Array.isArray(app.permissions) && app.permissions.every(p => PERMS.includes(p)), "permissions 只能选：" + PERMS.join("、"));
  const net = (app.permissions || []).includes("net");
  need(net === (Array.isArray(app.hosts) && app.hosts.length > 0), "用 net 就要写 hosts，不用就都不写");
  need((app.hosts || []).every(h => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h)), "hosts 只写网站名字，不要 https:// 和 *");
  for (const k of Object.keys(app)) need(["id", "name", "version", "api", "author", "say", "permissions", "hosts"].includes(k), "app.json 里不认得：" + k);
  let img = 0;
  const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name), r = path.relative(dir, p);
    if (f.name === ".DS_Store") continue;
    if (f.isSymbolicLink()) { bad.push("不能有链接：" + r); continue; }
    if (f.isDirectory()) { if (r === "img") walk(p); else bad.push("多了文件夹：" + r); continue; }
    if (r.startsWith("img")) { img += fs.statSync(p).size; need(/\.(png|jpg|webp)$/.test(r), "图片只能是 png、jpg、webp：" + r); }
    else need(["app.json", "main.js", "icon.png"].includes(r), "多了文件：" + r);
  } };
  walk(dir);
  need(img <= 1 << 20, "图片合计不能超过 1 MB");
  const ic = path.join(dir, "icon.png");
  if (!fs.existsSync(ic)) bad.push("缺 icon.png");
  else { const b = fs.readFileSync(ic); need(b.length > 24 && b.toString("latin1", 1, 4) === "PNG" && b.readUInt32BE(16) === 512 && b.readUInt32BE(20) === 512, "icon.png 要是 512×512 的 PNG"); need(b.length <= 300 * 1024, "icon.png 不能超过 300 KB"); }
  const js = path.join(dir, "main.js");
  if (!fs.existsSync(js)) { bad.push("缺 main.js"); return [bad, app]; }
  const src = fs.readFileSync(js, "utf8");
  need(Buffer.byteLength(src) <= 300 * 1024, "main.js 不能超过 300 KB");
  // 去掉注释和文字再找，免得误报
  const code = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""').replace(/(^|[^:])\/\/.*$/gm, "$1");
  for (const w of BAN) need(!new RegExp("(^|[^.\\w$])" + w + "\\b(?!\\s*:)").test(code), "手机上没有 " + w);
  need(!/(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN)/.test(src), "代码里好像有密钥");
  for (const p of app.permissions || []) need(new RegExp("\\bnb\\s*\\.\\s*" + p + "\\b").test(code), "写了权限却没用到：" + p);
  need(!src.split("\n").some(l => l.length > 1000), "有一行超过 1000 个字，像是压缩过的，要交人能看懂的代码");
  need(!/[A-Za-z0-9+/=]{400,}|(\\x[0-9a-fA-F]{2}){40,}|(\\u[0-9a-fA-F]{4}){40,}/.test(src), "有一大段编码过的文字，看不出是什么");
  return [bad, app];
}

// 在另一个进程里真的跑一遍：打开、点每个按钮、拒绝权限、关掉再开
async function live(id, deny) {
  const vm = require("vm"), dir = path.join(root, id), app = JSON.parse(fs.readFileSync(path.join(dir, "app.json"), "utf8"));
  let saved = "", errs = [], left = false;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  process.on("unhandledRejection", e => errs.push(e)); process.on("uncaughtException", e => errs.push(e));
  const boot = async () => {
    let run, tape = { path: "", playing: false, at: 0, seconds: 0 };
    const tell = w => setTimeout(async () => { try { await run.inside.sound(w); } catch (e) { errs.push(e); } }, 1);
    const host = { draw() {}, close() { left = true; }, say() {}, log() {}, fail: e => errs.push(e), load: () => saved, save: s => { saved = s; }, net: async () => { throw new Error("没有网络"); }, ask: async () => !deny, photo: async () => null, island() {},
      files: async () => [{ path: "选的/一.mp3", name: "一.mp3", size: 1000 }, { path: "选的/二.mp3", name: "二.mp3", size: 1000 }],
      audio: { info: async p => ({ title: p, artist: "", album: "", seconds: 100, cover: "" }), async play(p, at) { tape = { path: p, playing: true, at, seconds: 100 }; tell("play"); }, pause() { tape.playing = false; tell("pause"); }, resume() { tape.playing = !!tape.path; tell("play"); }, stop() { tape = { path: "", playing: false, at: 0, seconds: 0 }; }, seek(s) { tape.at = s; }, state: () => ({ ...tape }) } };
    run = make(app, host);
    vm.runInNewContext(fs.readFileSync(path.join(dir, "main.js"), "utf8"), { nb: run.nb, URL, console: { log() {} } }, { filename: "main.js", timeout: 2000 });
    await wait(60);
    return run;
  };
  const act = (v, out = []) => { for (const n of v) {
    if (n.onTap) out.push(() => n.onTap()); if (n.is === "switch" && n.onChange) out.push(() => n.onChange(!n.on));
    if (n.is === "slider" && n.onChange) out.push(() => n.onChange(n.max)); if (n.is === "choose" && n.onChange) out.push(() => n.onChange(0)); if (n.onDone) out.push(() => n.onDone("试一下"));
    if (n.rows) n.rows.slice(0, 3).forEach(r => r.onTap && out.push(() => r.onTap())); if (n.body) act(n.body, out);
  } return out; };
  const run = await boot();
  const first = run.inside.view(); if (!first) throw new Error("打开后没有调用 nb.start");
  const kinds = b => b.forEach(n => { if (!n || !n.is) throw new Error("页面里有不认得的零件"); if (n.body) kinds(n.body); });
  let i = 0, did = 0;
  for (; i < 60; i++) {
    const v = run.inside.view(); kinds(v.body); const t0 = process.hrtime.bigint(); run.inside.view(); const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    if (ms > 50) throw new Error(`${v.title} 这一页画得太慢（${ms.toFixed(0)} 毫秒）`);
    const a = act(v.body); if (!a.length) { if (run.inside.depth() > 1) { run.nb.back(); continue; } break; }
    await a[i % a.length](); did++; await wait(5);
  }
  for (const s of app.say) { run.inside.hear(s); await wait(5); }
  for (const w of ["end", "call", "error"]) { await run.inside.sound(w); await wait(5); }
  for (const k of ["next", "prev"]) { await run.inside.key(k); await wait(5); }
  await run.inside.close();
  const again = await boot(); if (!again.inside.view()) throw new Error("关掉再打开就没有页面了"); again.inside.stop();
  if (errs.length) throw errs[0];
  process.stdout.write(`点了 ${did} 下`);
}

if (process.argv[2] === "--live") {
  live(process.argv[3], process.argv[4] === "deny").then(() => process.exit(0), e => { console.error(e && e.message || String(e)); process.exit(1); });
} else {
  const want = process.argv[2], ids = want ? [want] : fs.readdirSync(root).filter(x => !x.startsWith("."));
  let no = 0;
  for (const id of ids) {
    if (!/^[a-z0-9.]+$/.test(id) || !fs.existsSync(path.join(root, id))) { console.log("✗ 没有这个应用，或编号不对：" + id); no++; continue; }
    const [bad, app] = still(path.join(root, id), id);
    if (!bad.length) for (const m of ["allow", "deny"]) {
      try { console.log(`  ${m === "deny" ? "拒绝权限、" : ""}运行：` + execFileSync(process.execPath, ["--max-old-space-size=128", __filename, "--live", id, m], { timeout: 20000, env: {}, stdio: ["ignore", "pipe", "pipe"] })); }
      catch (e) { bad.push((m === "deny" ? "拒绝权限时出错：" : "运行出错：") + ((e.stderr || "").toString().trim().split("\n").slice(-1)[0] || e.message)); }
    }
    console.log(`${bad.length ? "✗" : "✓"} ${app.name || ""} ${id}`); bad.forEach(b => console.log("    " + b)); no += bad.length ? 1 : 0;
  }
  process.exit(no ? 1 : 0);
}
