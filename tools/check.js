// 检查 apps/ 里的应用：node tools/check.js [应用编号]。会运行应用的代码，不信任的别在自己电脑上跑
"use strict";
const fs = require("fs"), path = require("path"), zlib = require("zlib"), { execFileSync } = require("child_process");
const S = require("../sdk/system.js").NbSystem, { NbBoot } = require("../sdk/boot.js"), root = path.resolve(__dirname, "../apps");
const BAN = ["window", "document", "fetch", "localStorage", "XMLHttpRequest", "WebSocket", "eval", "Function", "require", "import", "process", "globalThis", "setInterval", "setTimeout", "Intl"];

// 拟物图标像不像自带的：背景透明、大小一样、摆正。像不像真东西，机器看不出来，由审核的人看
function drawn(b) {
  const no = s => ["拟物图标：" + s]; if (b.length < 33 || b.toString("latin1", 1, 4) !== "PNG") return [];
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20); if (w !== 512 || h !== 512) return [];
  if (b[24] !== 8 || b[25] !== 6 || b[28] !== 0) return no("icon.png 要存成背景透明的普通 PNG（RGBA，每色 8 位，不隔行），用 sdk/icon.html 存就是");
  const bits = []; for (let i = 8; i + 12 <= b.length;) { const n = b.readUInt32BE(i); if (b.toString("latin1", i + 4, i + 8) === "IDAT") bits.push(b.subarray(i + 8, i + 8 + n)); i += 12 + n; }
  const row = w * 4; let d; try { d = zlib.inflateSync(Buffer.concat(bits), { maxOutputLength: (row + 1) * h }); } catch (e) { return no("icon.png 坏了"); } if (d.length !== (row + 1) * h) return no("icon.png 坏了");
  const o = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) { const t = d[y * (row + 1)], r = y * row; if (t > 4) return no("icon.png 坏了");
    for (let x = 0; x < row; x++) { const l = x > 3 ? o[r + x - 4] : 0, u = y ? o[r + x - row] : 0, c = y && x > 3 ? o[r + x - row - 4] : 0, p = l + u - c, pa = Math.abs(p - l), pb = Math.abs(p - u), pc = Math.abs(p - c);
      o[r + x] = d[y * (row + 1) + 1 + x] + [0, l, u, (l + u) >> 1, pa <= pb && pa <= pc ? l : pb <= pc ? u : c][t]; } }
  return S.realFaults(o, w, h);
}

function still(dir, id) {
  let app = {};
  try { app = JSON.parse(fs.readFileSync(path.join(dir, "app.json"), "utf8")); } catch (e) { return [["app.json 读不了：" + e.message], app]; }
  const bad = S.faults(app, id), need = (y, s) => { if (!y) bad.push(s); };
  let img = 0;
  const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name), r = path.relative(dir, p).split(path.sep).join("/");
    if (f.name === ".DS_Store") continue;
    if (f.isSymbolicLink()) { bad.push("不能有链接：" + r); continue; }
    if (f.isDirectory()) { if (r === "img" || r.startsWith("img/")) walk(p); else bad.push("多了文件夹：" + r); continue; }
    if (r.startsWith("img/")) { const b = fs.readFileSync(p); img += b.length; need(S.ownImage(r), "图片只能是 png、jpg，名字只用英文、数字、- 和 _：" + r); need(r.endsWith(".png") ? b.toString("latin1", 1, 4) === "PNG" : b[0] === 0xff && b[1] === 0xd8, "不是真的 png 或 jpg：" + r); }
    else need(["app.json", "main.js", "icon.png"].includes(r), "多了文件：" + r);
  } };
  walk(dir);
  need(img <= 1 << 20, "图片合计不能超过 1 MB");
  const ic = path.join(dir, "icon.png");
  if (!fs.existsSync(ic)) bad.push("缺 icon.png");
  else { const b = fs.readFileSync(ic); need(b.length > 24 && b.toString("latin1", 1, 4) === "PNG" && b.readUInt32BE(16) === 512 && b.readUInt32BE(20) === 512, "icon.png 要是 512×512 的 PNG"); need(b.length <= 300 * 1024, "icon.png 不能超过 300 KB"); }
  bad.push(...S.lineFaults(app && app.line)); if (fs.existsSync(ic)) bad.push(...drawn(fs.readFileSync(ic)));
  const js = path.join(dir, "main.js");
  if (!fs.existsSync(js)) { bad.push("缺 main.js"); return [bad, app]; }
  const src = fs.readFileSync(js, "utf8");
  need(Buffer.byteLength(src) <= 300 * 1024, "main.js 不能超过 300 KB");
  // 去掉注释和文字再找，免得误报
  const code = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""').replace(/(^|[^:])\/\/.*$/gm, "$1");
  for (const w of BAN) need(!new RegExp("(^|[^.\\w$])" + w + "\\b(?!\\s*:)").test(code), "手机上没有 " + w);
  need(!/(sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN)/.test(src), "代码里好像有密钥");
  for (const p of app.permissions || []) need(new RegExp("\\bnb\\s*\\.\\s*" + p + "\\b").test(code), "写了权限却没用到：" + p);
  // 看不见的字、会把前后倒过来的字：能让人看到的和真正运行的不一样
  need(!/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\u{e0000}-\u{e007f}]/u.test(src + JSON.stringify(app)), "有看不见的字，或者会改变文字方向的字");
  need(!src.split("\n").some(l => l.length > 1000), "有一行超过 1000 个字，像是压缩过的，要交人能看懂的代码");
  need(!/[A-Za-z0-9+/=]{400,}|(\\x[0-9a-fA-F]{2}){40,}|(\\u[0-9a-fA-F]{4}){40,}/.test(src), "有一大段编码过的文字，看不出是什么");
  return [bad, app];
}

// 在另一个进程里真的跑一遍：用手机上那份接口程序，打开、点每个按钮、拒绝权限、关掉再开
async function live(id, deny) {
  const vm = require("vm"), dir = path.join(root, id), app = JSON.parse(fs.readFileSync(path.join(dir, "app.json"), "utf8")), src = fs.readFileSync(path.join(dir, "main.js"), "utf8");
  const data = { store: {}, grants: {}, files: [], reminds: [] }, errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
  process.on("unhandledRejection", e => errs.push(e)); process.on("uncaughtException", e => errs.push(e));
  const boot = async () => {
    let timer, over = false, tape = null, busy = 0; const x = { bye: false };
    const mono = () => Math.trunc(performance.now());
    const G = vm.createContext({}, { codeGeneration: { strings: true, wasm: false } });
    // 一行一行传文字，里外不共用东西
    G.__send = line => { setImmediate(() => { try { x.talk.hear(line); } catch (e) { errs.push(e); } }); }; G.__mono = mono;
    vm.runInContext(`(${S.strip})(globalThis)`, G);
    vm.runInContext(`(${NbBoot})(globalThis)`, G, { filename: "boot.js" });
    const settle = () => setImmediate(() => { if (over) return; G.__flush(); clearTimeout(timer); const n = G.__tick(mono()); if (n >= 0) timer = setTimeout(() => { G.__tick(mono()); settle(); }, n); });
    const recv = line => { if (over) return; const t = performance.now(); G.__recv(line); busy = Math.max(busy, performance.now() - t); settle(); };
    const tell = (w, on) => setTimeout(() => x.talk.sound(w, on, tape ? tape.at : 0, 100), 1);
    let first = [];
    x.talk = S.talk(app, data, {
      send: l => first ? first.push(l) : setImmediate(recv, l), save: async () => {}, show: v => { for (const p of v.parts) for (const q of [p, ...(p.cells || [])]) if (/^(img\/|icon\.png)/.test(q.image || "") && !(S.ownImage(q.image) && fs.existsSync(path.join(dir, q.image)))) errs.push(new Error("没有这张图：" + q.image)); },
      toast() {}, buzz() {}, island() {}, ask: () => setImmediate(() => x.talk.answer(!deny)), net: async () => { throw new Error("连不上"); }, city: async () => ({ name: "北京", lat: 39.9, lon: 116.4 }), camera: async () => null, unphoto: async () => null,
      pick: async () => [{ name: "一.mp3", size: 1000 }, { name: "二.mp3", size: 1000 }], info: async () => ({ title: "歌", artist: "", seconds: 100, cover: "" }), play: async (p, at) => { tape = { at }; tell("play", true); return { at, seconds: 100 }; },
      sound(w, s) { if (w === "seek") tape = { at: s }; else if (w !== "stop") tell(w === "pause" ? "pause" : "play", w !== "pause"); }, reminds() {}, exit() {}, bye() { x.bye = true; },
      dead: w => errs.push(new Error(w === "flood" ? "三秒里叫了系统 900 次以上，手机会把它关掉" : "停了")), log: (s, bad) => { if (bad) errs.push(new Error(s.replace(/\n[^]*/, m => (/main\.js:\d+/.exec(m) || [""])[0].replace(/^/, "  ")))); }
    });
    x.talk.init(); G.__recv(first[0]); first = null;
    vm.runInContext(src, G, { filename: "main.js", timeout: 2000 }); settle(); await wait(60);
    x.stop = () => { over = true; clearTimeout(timer); }; x.busy = () => busy;
    return x;
  };
  const act = (v, out = []) => { for (const n of v.parts) {
    const hit = (p, x) => p.h && out.push(() => r.talk.tap(r.talk.view().turn, p.h, x));
    if (n.kind === "button" || n.kind === "item") hit(n); if (n.kind === "switch") hit(n, !n.on); if (n.kind === "slider") hit(n, n.max); if (n.kind === "choose") hit(n, 0); if (n.kind === "input") hit(n, "试一下");
    for (const c of n.cells || []) hit(c);
  } return out; };
  const r = await boot(); if (errs.length) throw errs[0];
  if (!r.talk.view()) throw new Error("打开后没有调用 nb.start");
  let did = 0;
  for (let i = 0; i < 60; i++) {
    const v = r.talk.view(), a = act(v);
    if (!a.length) { if (v.depth > 1) { r.talk.back(); await wait(8); continue; } break; }
    a[i % a.length](); did++; await wait(8);
  }
  for (const s of app.say) { r.talk.say(s); await wait(8); }
  if (app.permissions.includes("audio")) { for (const w of ["end", "call", "error"]) { r.talk.sound(w, false, 0, 100); await wait(8); } for (const k of ["next", "prev"]) { r.talk.key(k); await wait(8); } }
  r.talk.close(); for (let i = 0; i < 50 && !r.bye; i++) await wait(10);
  if (!r.bye) errs.push(new Error("关掉时半秒里没收好尾")); r.stop();
  const again = await boot(); if (!again.talk.view()) throw new Error("关掉再打开就没有页面了"); again.stop();
  if (errs.length) throw errs[0];
  process.stdout.write(`点了 ${did} 下，最久的一下 ${Math.max(r.busy(), again.busy()).toFixed(1)} 毫秒`);
}

if (process.argv[2] === "--still") {
  // 只看不跑，给上架工具和审核页用：node tools/check.js --still 应用目录
  const dir = path.resolve(process.argv[3]), [bad, app] = still(dir, path.basename(dir));
  console.log(`${bad.length ? "✗" : "✓"} ${S.plain(app && app.name || "", 12)} ${path.basename(dir)}`); bad.forEach(b => console.log("    " + b)); process.exit(bad.length ? 1 : 0);
} else if (process.argv[2] === "--live") {
  live(process.argv[3], process.argv[4] === "deny").then(() => process.exit(0), e => { console.error(e && e.message || String(e)); process.exit(1); });
} else {
  const want = process.argv[2], ids = want ? [want] : fs.readdirSync(root).filter(x => !x.startsWith("."));
  let no = 0;
  for (const id of ids) {
    if (!/^[a-z0-9.]+$/.test(id) || !fs.existsSync(path.join(root, id))) { console.log("✗ 没有这个应用，或编号不对：" + id); no++; continue; }
    const [bad, app] = still(path.join(root, id), id);
    if (!bad.length) for (const m of ["allow", "deny"]) {
      try { console.log(`  ${m === "deny" ? "拒绝权限、" : ""}运行：` + execFileSync(process.execPath, ["--max-old-space-size=128", __filename, "--live", id, m], { timeout: 15000, env: {}, stdio: ["ignore", "pipe", "pipe"] })); }
      catch (e) { bad.push((m === "deny" ? "拒绝权限时出错：" : "运行出错：") + (e.code === "ETIMEDOUT" ? "有一下算得停不下来，手机 2 秒就会把它关掉" : (e.stderr || "").toString().trim().split("\n").slice(-1)[0] || e.message)); }
    }
    console.log(`${bad.length ? "✗" : "✓"} ${app.name || ""} ${id}`); bad.forEach(b => console.log("    " + b)); no += bad.length ? 1 : 0;
  }
  process.exit(no ? 1 : 0);
}
