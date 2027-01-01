// 电脑上的模拟手机。应用跑在单独的 Worker 里，用的是手机上那份接口程序（boot.js）；系统的规矩在 system.js。
"use strict";
const S = self.NbSystem, $ = i => document.getElementById(i), phone = $("phone");
const el = (c, s) => { const e = document.createElement("div"); if (c) e.className = c; if (s !== undefined) e.textContent = s; return e; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (s, bad) => { const d = el(bad ? "bad" : "", new Date().toTimeString().slice(0, 8) + "  " + s); $("log").prepend(d); while ($("log").childNodes.length > 300) $("log").lastChild.remove(); };
addEventListener("error", e => log("模拟手机自己出错：" + e.message, true)); addEventListener("unhandledrejection", e => log("模拟手机自己出错：" + (e.reason && e.reason.message || e.reason), true));
// 应用和人说的话都放在文字里，不当网页；按钮只从这里做
const SERVED = location.protocol.startsWith("http");

// ───── 存东西 ─────
const disk = (() => {
  const db = new Promise((y, n) => { const r = indexedDB.open("nb-phone", 1); r.onupgradeneeded = () => r.result.createObjectStore("v"); r.onsuccess = () => y(r.result); r.onerror = () => n(r.error); });
  const go = async (way, f) => { const t = (await db).transaction("v", way), r = f(t.objectStore("v")); return new Promise((y, n) => { t.oncomplete = () => y(r.result); t.onerror = t.onabort = () => n(t.error || new Error("没存成")); }); };
  return { get: k => go("readonly", s => s.get(k)), put: (k, v) => go("readwrite", s => s.put(v, k)), drop: k => go("readwrite", s => s.delete(k)), keys: p => go("readonly", s => s.getAllKeys(IDBKeyRange.bound(p, p + "\uffff"))) };
})();
const KINDS = { store: {}, grants: {}, files: [], reminds: [] }, datas = {};
async function dataOf(id) {
  if (!datas[id]) { const d = {}; for (const k in KINDS) d[k] = await disk.get(`${id}/${k}`) || structuredClone(KINDS[k]); datas[id] = datas[id] || d; }
  return datas[id];
}

// ───── 有哪些应用 ─────
let apps = [];
const appOf = id => apps.find(a => a.id === id);
function setApp(x) {
  const was = appOf(x.id); if (was && was.stamp === x.stamp) return;
  apps = apps.filter(a => a.id !== x.id).concat(x).sort((a, b) => a.id < b.id ? -1 : 1);
  x.bad = S.faults(x.app, x.id); if (!x.bad.length && x.size > 300 * 1024) x.bad.push("main.js 不能超过 300 KB");
  x.bad.forEach(b => log(`${x.id}：${b}`, true)); S.lineFaults(x.app && x.app.line).forEach(b => log(`${x.id}：${b}（手机上能用，但是审核过不了）`, true));
  drawDesk();
  if (was) { log(`${x.app && x.app.name || x.id} 的文件变了，重新打开`); if (runs.has(x.id) || cur === x.id) reopen(x.id); }
}
// 从 tools/serve.js 拿
async function fromServer() {
  const r = await fetch("/apps.json"); if (!r.ok) throw new Error();
  for (const a of await r.json()) { if (appOf(a.id) && appOf(a.id).stamp === a.stamp) continue;
    setApp({ ...a, code: async () => (await fetch(`/apps/${a.id}/main.js`)).text(), pic: async p => { const r = await fetch(`/apps/${a.id}/${p}`); return r.ok ? r.blob() : null; } }); }
}
// 从人选的文件夹拿：get(路径) → File 或 null
async function fromFolder(get) {
  const f = await get("app.json"), m = await get("main.js"); if (!f || !m) throw new Error("这个文件夹里没有 app.json 和 main.js，要选“应用编号”那一层");
  let app = null; try { app = JSON.parse(await f.text()); } catch (e) { log("app.json 读不了：" + e.message, true); }
  const id = app && typeof app.id === "string" ? app.id : "没有编号";
  setApp({ id, app, stamp: [f, m].map(x => x.lastModified + ":" + x.size).join(), size: m.size, code: async () => (await get("main.js")).text(), pic: p => get(p) });
  return id;
}
async function pickFolder() {
  if (!self.showDirectoryPicker) return $("folder1").click();
  let d; try { d = await showDirectoryPicker(); } catch (e) { return; }
  const get = async p => { try { let h = d; const v = p.split("/"); for (const x of v.slice(0, -1)) h = await h.getDirectoryHandle(x); return await (await h.getFileHandle(v.pop())).getFile(); } catch (e) { return null; } };
  const id = await fromFolder(get).catch(e => log(e.message, true)); if (!id) return;
  openApp(id); clearInterval(pickFolder.t); pickFolder.t = setInterval(() => fromFolder(get).catch(() => {}), 1000);
}
$("folder").onclick = pickFolder;
$("folder1").onchange = async e => { const v = [...e.target.files]; e.target.value = ""; const id = await fromFolder(async p => v.find(f => f.webkitRelativePath.split("/").slice(1).join("/") === p) || null).catch(x => log(x.message, true)); if (id) openApp(id); };

// ───── 把应用跑起来 ─────
const runs = new Map(); let cur = "", page = "home";
// Worker 里最先跑的：留下要用的，别的都拿掉，再跑手机的接口程序
const INSIDE = `(function () {
  const G = self, post = G.postMessage.bind(G), later = G.setTimeout.bind(G), clear = G.clearTimeout.bind(G), clock = G.performance.now.bind(G.performance), run = G.eval, line = new G.MessageChannel(), lost = [];
  let t, mono, src, recv, flush, tick, oops;
  G.__send = s => post({ line: s }); G.__mono = mono = () => Math.trunc(clock());
  const work = f => { const a = clock(); post({ busy: 1 }); try { f(); } catch (e) { oops(e); } line.port2.postMessage(a); };
  // 等这一轮的 await 都走完再画
  line.port1.onmessage = e => { try { flush(); } catch (x) { oops(x); } lost.splice(0).forEach(oops); post({ rest: clock() - e.data }); clear(t); const n = tick(mono()); if (n >= 0) t = later(() => work(() => tick(mono())), n); };
  G.addEventListener("unhandledrejection", e => { e.preventDefault(); lost.push(e.reason); });
  G.onmessage = e => { const d = e.data; if (d.src === undefined) return work(() => recv(d.line)); work(() => { recv(d.line); try { run(d.src + "\\n//# sourceURL=main.js"); } catch (x) { oops(x); } }); };
  (${S.strip})(G); (${self.NbBoot})(G);
  recv = G.__recv; flush = G.__flush; tick = G.__tick; oops = G.__oops;
})();`;
const insideUrl = URL.createObjectURL(new Blob([INSIDE], { type: "text/javascript" }));

// 写错了括号之类：浏览器不在出错的字里给行号，另外开一个空的去问
function whereWrong(src) { const u = URL.createObjectURL(new Blob([src])), w = new Worker(u); w.onerror = e => { e.preventDefault(); if (/SyntaxError/.test(e.message)) log(`main.js 第 ${e.lineno} 行写错了：${e.message.replace(/^Uncaught /, "")}`, true); end(); }; const end = () => { w.terminate(); URL.revokeObjectURL(u); }; setTimeout(end, 50); }

async function start(id) {
  const x = appOf(id), data = await dataOf(id), src = await x.code();
  const w = new Worker(insideUrl), r = { id, x, w, closing: false, urls: {}, covers: [] };
  let sent = [], slow;
  r.send = m => { if (!r.dead) w.postMessage(m); };
  r.stop = () => { r.dead = true; clearTimeout(slow); w.terminate(); Object.values(r.urls).forEach(u => Promise.resolve(u).then(u => u && URL.revokeObjectURL(u))); if (runs.get(id) === r) runs.delete(id); forget(r); if (sing && sing.r === r) { sing = null; tape.pause(); } };
  const dead = why => { if (r.dead) return; const front = cur === id && page !== "home"; r.stop(); const s = `${x.app.name} ${why === "slow" ? "没有反应" : "出错了"}，已经关掉`; log(s + (why === "slow" ? "：一次算得太久（超过 2 秒）" : why === "flood" ? "：三秒里叫了系统 900 次以上" : ""), true); if (front) show("home"); toast(s); };
  const front = () => cur === id && page !== "home";
  r.talk = S.talk(x.app, data, {
    send: line => sent ? sent.push(line) : r.send({ line }),
    save: k => { const p = disk.put(`${id}/${k}`, data[k]); side(); return p; },
    show: v => { r.view = v; if (cur === id) drawPage(r); },
    toast, buzz: () => { log("震动"); phone.animate([{ translate: "2px" }, { translate: "-2px" }, { translate: "0" }], 90); },
    island: o => { if (!o) { if (pill && pill.r.id === id) pill = null; } else { pill = { r, text: o.text, until: o.seconds ? Date.now() + o.seconds * 1000 : 0 }; log(`灵动岛：${o.text}${o.seconds ? `，倒数 ${o.seconds} 秒` : ""}${front() ? "（自己的页面开着时不显示，回桌面就看得到）" : ""}`); } isle(); },
    ask: p => { if (!front()) return setTimeout(() => r.talk.answer(undefined)); asks.push({ r, p }); nextAsk(); },
    net: a => goNet(x.app, a),
    city: async () => { if ($("lost").checked) throw new Error("还不知道在哪个城市"); return { name: "北京", lat: 39.9, lon: 116.4 }; },
    camera: () => front() ? new Promise(y => { cam = { r, y }; scene(); show("camera"); }) : Promise.resolve(null),
    unphoto: async p => { await disk.drop(`${id}/${p}`); delete r.urls[p]; return null; },
    pick: (kind, many) => front() ? new Promise(y => { pick = { r, y, many, on: new Set() }; drawFiles(kind); show("pick"); }) : Promise.resolve([]),
    info: p => songInfo(r, data.files.find(f => f[0] === p)[1]),
    play: (p, at) => play(r, data.files.find(f => f[0] === p)[1], at),
    sound: (w, s) => { if (!sing || sing.r !== r) return; if (w === "pause") tape.pause(); else if (w === "resume") { if (!$("call").checked) tape.play().catch(() => {}); } else if (w === "seek") tape.currentTime = s; else { sing = null; tape.pause(); } isle(); },
    reminds: side, log: (s, bad, e) => { log(s.split("\n").filter(l => !l.includes("blob:")).join("\n"), bad); if (bad && /SyntaxError|Unexpected|Invalid or|missing/.test(e || "")) whereWrong(src); },
    exit: () => front() ? show("home") : quit(r), bye: () => r.stop(), dead
  });
  w.onmessage = ({ data: m }) => {
    if (r.dead) return;
    if (m.busy) { clearTimeout(slow); slow = setTimeout(dead, r.fresh ? 2000 : 3000, "slow"); }
    else if (m.rest !== undefined) { clearTimeout(slow); if (r.fresh && m.rest > 8) log(`这一下算了 ${Math.round(m.rest)} 毫秒。在电脑上就超过 8 毫秒，手机上会卡`, true); r.fresh = true; }
    else r.talk.hear(m.line);
  };
  w.onerror = e => { e.preventDefault(); log("出错：" + e.message, true); };
  r.stall = () => { clearTimeout(slow); dead("slow"); };
  runs.set(id, r); r.talk.init(); r.send({ line: sent[0], src }); sent = null;
  return r;
}
let opening = 0;
async function openApp(id, said) {
  const x = appOf(id); if (!x) return;
  if (x.bad.length) { log(`${x.id} 的 app.json 要先改好`, true); return toast("应用没开起来"); }
  const n = ++opening; let r = runs.get(id);
  if (r && r.closing) { r.stop(); r = null; }
  cur = id; location.hash = id; $("name").textContent = `${x.app.name} ${x.app.version}`; $("tell").textContent = id;
  if (!r) {
    $("title").textContent = x.app.name; $("parts").replaceChildren(); rows = []; $("parts").append(el("note p", "正在打开…")); scrolls = [0, 0, 0, 0]; shownDepth = 1; $("scroll").scrollTop = 0;
    show("app"); r = await start(id); if (n !== opening && cur !== id) return quit(r);
  } else { show("app"); if (r.view) drawPage(r); }
  if (said) r.talk.say(said);
  side();
}
const reopen = id => { const r = runs.get(id), here = cur === id && page !== "home"; if (r) r.stop(); if (here) openApp(id); };
// 真的关掉，给半秒收尾
function quit(r) { if (r.closing || r.dead) return; r.closing = true; r.talk.close(); forget(r); setTimeout(() => { if (!r.dead) { log(`${r.x.app.name} 半秒里没收好尾，直接关了`, true); r.stop(); } }, 500); }
function forget(r) { asks = asks.filter(a => a.r !== r); if (asked && asked.r === r) { asked = null; nextAsk(); } if (pill && pill.r === r && !pill.until) pill = null; if (cam && cam.r === r) cam = null; if (pick && pick.r === r) pick = null; isle(); }

// 换页：桌面、应用、选文件、相机
function show(p) {
  const was = page; page = p; phone.classList.remove("home", "app", "pick", "camera"); phone.classList.add(p);
  if (p !== "app") { const a = document.activeElement; if (a && a.classList.contains("box")) a.blur(); choose(null); }
  if (was === "camera" && p !== "camera" && cam) { const c = cam; cam = null; c.y(null); }
  if (was === "pick" && p !== "pick" && pick) { const c = pick; pick = null; c.y([]); }
  if (p === "home") { for (const a of [...(asked ? [asked] : []), ...asks]) setTimeout(() => a.r.dead || a.r.talk.answer(undefined)); asked = null; asks = []; nextAsk(); for (const r of runs.values()) if (!(sing && sing.r === r)) quit(r); }
  isle();
}
// 停了五分钟以上的也关
setInterval(() => { if (sing && tape.paused && sing.since && Date.now() - sing.since > 300000 && !(cur === sing.r.id && page !== "home")) { const r = sing.r; sing = null; quit(r); isle(); } }, 1000);

// ───── 画一页 ─────
let rows = [], scrolls = [0, 0, 0, 0], shownDepth = 1;
const number = p => Number.isInteger(p.min) && Number.isInteger(p.max) && p.max - p.min > 1;
async function picUrl(r, src) {
  if (r.urls[src] === undefined) r.urls[src] = (async () => {
    let b = null; const d = datas[r.id];
    if (src.startsWith("photo/")) b = /^photo\/\d+\.jpg$/.test(src) ? await disk.get(`${r.id}/${src}`) : null;
    else if (src.startsWith("cover/")) b = r.covers[+src.slice(6)];
    else if (src.startsWith("file/")) { const f = d.files.find(f => f[0] === src); b = f && await cardGet(f[1]); }
    else if (S.ownImage(src)) b = await r.x.pic(src);
    if (!b) log(`没有这张图：${src}`, true);
    return b ? URL.createObjectURL(b) : "";
  })();
  return r.urls[src];
}
const pic = (r, src, h) => { const e = el("pic"); if (h) e.style.height = h + "px"; if (src) picUrl(r, src).then(u => { if (u) e.style.backgroundImage = `url("${u}")`; }); return e; };
const btn = (p, c) => { const b = document.createElement("button"); b.className = "btn" + (p.on ? " main" : ""); b.textContent = p.text; b.dataset.c = c; b.tabIndex = -1; return b; };
function paint(r, p, i) {
  const e = el(`p s${p.spot || 0}`); let b;
  switch (p.kind) {
    case "text": case "note": b = el(p.kind, p.text); break;
    case "big": b = el("big" + ([...p.text].length > 9 ? " long" : ""), p.text); break;
    case "button": b = btn(p, 0); break;
    case "switch": b = el("line"); b.append(el("one", p.text), el("sw" + (p.on ? " on" : ""))); b.lastChild.dataset.c = 0; break;
    case "slider": {
      b = el(); const c = el("cap"), s = el("slide"); c.append(el("one", p.text), el("")); s.append(document.createElement("i"), document.createElement("b")); b.append(c, s);
      const put = v => { s.style.setProperty("--at", (v - p.min) / (p.max - p.min)); c.lastChild.textContent = number(p) ? Math.round(v) : v.toFixed(2); };
      const at = ev => { const q = s.getBoundingClientRect(), z = q.width / s.offsetWidth; const v = p.min + (p.max - p.min) * Math.max(0, Math.min(1, (ev.clientX - q.left - 20 * z) / (q.width - 40 * z))); return number(p) ? Math.round(v) : Math.round(v * 100) / 100; };
      let down = false; put(p.num);
      s.onpointerdown = ev => { ev.stopPropagation(); down = true; s.setPointerCapture(ev.pointerId); put(at(ev)); };
      s.onpointermove = ev => { if (down) put(at(ev)); }; s.onpointercancel = () => { down = false; put(p.num); };
      s.onpointerup = ev => { if (!down) return; down = false; const v = at(ev); put(v); press(i, 0, v); };
      e.again = q => { p = q; if (!down) put(p.num); c.firstChild.textContent = p.text; }; break;
    }
    case "input": {
      b = el(); const c = el("cap"), t = document.createElement("input"); t.className = "box"; t.value = p.value; t.placeholder = p.note; c.append(el("one", p.text)); b.append(c, t); t.onpointerdown = ev => ev.stopPropagation();
      let enter = false;
      t.onfocus = () => { phone.classList.add("typing"); t.scrollIntoView({ block: "center" }); };
      t.onkeydown = ev => { if (ev.key === "Enter" && !ev.isComposing) { enter = true; t.blur(); } };
      t.onblur = () => { phone.classList.remove("typing"); if (enter || t.value !== p.value) { const h = p.h, v = t.value; typed = { t: Date.now() }; r.talk.tap(r.view.turn, h, v); } enter = false; };
      e.again = q => { p = q; if (document.activeElement !== t) t.value = p.value; t.placeholder = p.note; c.firstChild.textContent = p.text; }; break;
    }
    case "choose": b = el("line"); b.append(el("one", p.text), el("pop one", p.options[p.index] || "")); break;
    case "item": b = el("row8" + (p.note ? " two8" : "")); if (p.image) b.append(pic(r, p.image)); { const t = el(); t.append(el("one", p.text)); if (p.note) { const s = document.createElement("small"); s.className = "one"; s.textContent = p.note; t.append(s); } b.append(t); } break;
    case "image": b = pic(r, p.image, p.height); b.style.borderRadius = "20px"; break;
    case "bars": { b = el("bars"); const top = Math.max(.0001, ...p.bars.map(x => x.value)); for (const x of p.bars) { const d = el(), q = document.createElement("i"), t = document.createElement("span"); q.style.height = Math.max(6, 106 * x.value / top) + "px"; t.textContent = x.label; if (p.bars.length > 12) t.style.fontSize = "9px"; d.append(q, t); b.append(d); } break; }
    case "row": b = el("cells"); p.cells.forEach((c, j) => { const q = c.kind === "button" ? btn(c, j + 1) : c.kind === "image" ? pic(r, c.image, c.height) : el(c.kind, c.text); b.append(q); }); break;
  }
  if ((p.kind === "item" || p.kind === "choose") && p.h) { e.classList.add("press"); e.dataset.c = 0; }
  e.append(b); return e;
}
const bare = p => JSON.stringify(p, (k, v) => k === "h" ? !!v : v);
function drawPage(r) {
  const v = r.view, box = $("parts"), d = v.depth; $("title").textContent = v.title;
  const moved = d !== shownDepth; if (moved) { scrolls[shownDepth] = $("scroll").scrollTop; choose(null); }
  if (!rows.length) box.replaceChildren();
  v.parts.forEach((p, i) => {
    const o = rows[i], key = bare(p);
    if (o && o.key === key && o.r === r) { o.p = p; if (o.e.again) o.e.again(p); return; }
    if (o && o.r === r && o.e.again && o.p.kind === p.kind && o.p.spot === p.spot) { o.p = p; o.key = key; return o.e.again(p); }
    const e = paint(r, p, i); e.dataset.i = i; if (o) o.e.replaceWith(e); else box.append(e); rows[i] = { p, key, e, r };
  });
  rows.splice(v.parts.length).forEach(o => o.e.remove());
  if (moved) { $("scroll").scrollTop = d < shownDepth ? scrolls[d] : 0; shownDepth = d; }
}
let typed = null;
// 按了第几行第几格；输入框刚收好时等应用先记下来，编号用按的那时候的
function press(i, c, v) {
  const r = runs.get(cur), o = rows[i]; if (!r || !o || !r.view) return;
  const p = c ? o.p.cells[c - 1] : o.p; if (!p) return;
  if (p.kind === "choose") return choose(i);
  const go = () => { const q = rows[i] && (c ? rows[i].p.cells[c - 1] : rows[i].p); if (q && q.kind === p.kind && q.text === p.text) r.talk.tap(r.view.turn, q.h, p.kind === "switch" ? !p.on : v); };
  if (typed && Date.now() - typed.t < 80) setTimeout(go, 80); else go();
}
function choose(i) {
  const c = $("choose"); c.classList.toggle("on", i !== null); if (i === null) return;
  const p = rows[i].p; c.querySelector("b").textContent = p.text;
  c.firstChild.lastChild.replaceChildren(...p.options.map((o, j) => { const e = el("o one" + (j === p.index ? " on" : ""), o); e.onclick = ev => { ev.stopPropagation(); choose(null); const q = rows[i]; if (q && q.p.kind === "choose" && j !== q.p.index) runs.get(cur).talk.tap(runs.get(cur).view.turn, q.p.h, j); }; return e; }));
  c.onclick = ev => { if (ev.target === c) choose(null); };
}

// ───── 手指 ─────
let hand = null;
const back = () => {
  if ($("choose").classList.contains("on")) return choose(null);
  if (asked) return answer(undefined);
  if (page === "pick" || page === "camera") return show("app");
  if (page !== "app") return; const a = document.activeElement; if (a && a.blur) a.blur(); const r = runs.get(cur); if (r) r.talk.back();
};
phone.onpointerdown = e => {
  const q = phone.getBoundingClientRect(), z = q.width / 360, x = (e.clientX - q.left) / z, y = (e.clientY - q.top) / z, t = e.target.closest("[data-c]"), w = t && t.closest("[data-i]");
  const a = document.activeElement; if (a && a.classList.contains("box")) a.blur();
  hand = { x, y, z, lx: x, ly: y, edge: y > 612 ? "home" : x < 16 || x > 344 ? "back" : "", move: false, scroll: e.target.closest("#scroll,#found,#apps,#choose>div>div"), hit: w && { i: +w.dataset.i, c: +t.dataset.c }, t };
};
addEventListener("pointermove", e => {
  if (!hand) return; const q = phone.getBoundingClientRect(), x = (e.clientX - q.left) / hand.z, y = (e.clientY - q.top) / hand.z;
  if (Math.hypot(x - hand.x, y - hand.y) > 8) hand.move = true;
  if (hand.move && !hand.edge && hand.scroll) hand.scroll.scrollTop -= y - hand.ly; hand.lx = x; hand.ly = y;
});
addEventListener("pointerup", () => {
  const h = hand; hand = null; if (!h) return; swiped = h.move ? Date.now() : 0;
  if (h.edge === "home" && h.y - h.ly > 50) return show("home");
  if (h.edge === "back" && Math.abs(h.lx - h.x) > 50) return back();
  if (!h.move && h.hit) press(h.hit.i, h.hit.c);
});
let swiped = 0;
addEventListener("pointercancel", () => { hand = null; });
// 划动时松手不算点；程序叫的 click()（没有手指）也认
phone.addEventListener("click", e => {
  if (swiped && Date.now() - swiped < 60) { e.stopPropagation(); return; }
  if (e.detail === 0 && e.target.closest) { const t = e.target.closest("[data-c]"), w = t && t.closest("[data-i]"); if (w) press(+w.dataset.i, +t.dataset.c); }
}, true);
addEventListener("keydown", e => { if (e.key === "Escape") back(); });

// ───── 问权限 ─────
const WANT = { remind: "它想到点时响铃提醒你", net: "它想上网", camera: "它想打开相机拍照", location: "它想知道你在哪个城市" };
const RIGHT = { remind: "提醒", net: "上网", camera: "拍照", location: "城市位置", files: "选文件", audio: "放声音", island: "灵动岛" };
let asks = [], asked = null;
function nextAsk() { if (!asked) asked = asks.shift() || null; const a = $("ask"); a.classList.toggle("on", !!asked); if (asked) { a.querySelector("strong").textContent = asked.r.x.app.name; a.querySelector("span").textContent = WANT[asked.p]; } }
function answer(y) { const a = asked; asked = null; if (a && !a.r.dead) a.r.talk.answer(y); nextAsk(); side(); }
$("ask").onclick = e => { const y = e.target.dataset.y; if (y !== undefined) answer(y === "" ? undefined : y === "1"); };

// ───── 岛、提醒 ─────
let pill = null, tip = null;
function toast(s) { tip = { s, t: Date.now() + 2200 }; isle(); }
function isle() {
  const e = $("isle"), n = Date.now(); let s = "", x = null, open = null;
  if (pill && pill.until && n >= pill.until) { log("倒数完了：" + pill.text); pill = null; }
  const front = r => page === "app" && cur === r.id;
  if (tip && n < tip.t) s = tip.s;
  else if (sing && !front(sing.r)) { s = "♪ " + sing.title; x = sing.r.x; open = sing.r.id; }
  else if (pill && !front(pill.r)) { const l = pill.until ? Math.ceil((pill.until - n) / 1000) : 0; s = pill.text + (pill.until ? `  ${Math.floor(l / 60)}:${String(l % 60).padStart(2, "0")}` : ""); x = pill.r.x; open = pill.r.id; }
  e.style.display = s ? "flex" : "none"; e.className = tip && n < tip.t ? "tip" : "";
  const key = s + (x ? x.id : ""); if (e.key === key) return; e.key = key;
  e.replaceChildren(document.createTextNode(s)); if (x) e.prepend(face(x, "dark"));
  e.onclick = open ? () => openApp(open) : null;
}
let ringing = null;
function ring(x, r) {
  ringing = { x, r }; log(`提醒响了：${r.text}`); $("ring").style.display = "block"; $("ring").querySelector("small").textContent = `提醒  ${x.app.name}`; $("ring").querySelector("b").textContent = r.text;
}
$("ring").onclick = async e => { const y = e.target.dataset.y; if (y === undefined || !ringing) return; const { x, r } = ringing; ringing = null; $("ring").style.display = "none"; if (y === "0") setTimeout(ring, 600000, x, r); };
setInterval(async () => {
  isle(); const d = new Date(), c = d.toTimeString().slice(0, 5); if ($("clock").textContent !== c) { $("clock").textContent = c; $("date").textContent = `${d.getMonth() + 1}月${d.getDate()}日 星期${"日一二三四五六"[d.getDay()]}`; }
  for (const x of apps) { const v = datas[x.id]; if (!v || !v.reminds.some(r => r.at <= Date.now())) continue; const { hit, left } = S.remind.fire(v.reminds, Date.now()); v.reminds = left; disk.put(`${x.id}/reminds`, left); side(); if (v.grants.remind) hit.forEach(r => ring(x, r)); }
}, 250);

// ───── 上网 ─────
async function goNet(app, a) {
  if ($("off").checked) { await sleep(300); throw new Error("连不上"); }
  log(`上网：${a.way} ${a.url}`);
  const stop = AbortSignal.timeout(10000);
  try {
    if (SERVED) {
      const r = await fetch("/net", { method: "POST", headers: { "Content-Type": "application/json", "X-Nb": "1" }, body: JSON.stringify({ id: app.id, ...a }), signal: stop }), v = await r.json();
      if (v.err) throw new Error(v.err); return v;
    }
    const r = await fetch(a.url, { method: a.way, headers: a.headers, body: a.way === "POST" ? a.body : undefined, credentials: "omit", referrerPolicy: "no-referrer", signal: stop }), text = await r.text();
    if (text.length > 4 << 20) throw new Error("回来的东西太大"); return { status: r.status, text };
  } catch (e) {
    if (e.name === "TimeoutError") e = new Error("等太久了");
    else if (e instanceof TypeError) { if (!SERVED) log("浏览器自己不让连这个网站，手机上没有这个限制。要试上网，用 node tools/serve.js 打开模拟手机", true); e = new Error("连不上"); }
    log("上网没成：" + e.message, true); throw e;
  }
}

// ───── 手机里的文件 ─────
const SONG = /\.(mp3|flac|wav|m4a)$/i, IMAGE = /\.(jpe?g|png)$/i;
let card = [];
const cardGet = async n => { const f = card.find(f => f.name === n); return f ? disk.get("card/" + n) : null; };
async function cardAdd(name, blob) { await disk.put("card/" + name, blob); card = card.filter(f => f.name !== name); card.unshift({ name, size: blob.size }); await disk.put("card", card); side(); }
function tune(notes, sec) {
  const hz = 16000, n = hz * sec, b = new DataView(new ArrayBuffer(44 + n * 2)), s = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF"); b.setUint32(4, 36 + n * 2, true); s(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, hz, true); b.setUint32(28, hz * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, "data"); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) { const t = i / hz, k = Math.floor(t * 2), f = 220 * 2 ** (notes[k % notes.length] / 12); b.setInt16(44 + i * 2, Math.sin(2 * Math.PI * f * t) * Math.exp(-4 * (t * 2 - k)) * 5000, true); }
  return new Blob([b], { type: "audio/wav" });
}
const draw2 = (c, w, h, a, b) => { const g = c.getContext("2d"), q = g.createLinearGradient(0, 0, w, h); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, w, h); return g; };
const jpeg = c => new Promise(y => c.toBlob(y, "image/jpeg", .85));
async function cardReady() {
  card = await disk.get("card") || []; if (card.length) return;
  const c = document.createElement("canvas"); c.width = 640; c.height = 480;
  for (const [n, a, b] of [["示例图-海.jpg", "#9fd3e6", "#1f5f8b"], ["示例图-山.jpg", "#f3d9a4", "#4f7a4a"]]) { draw2(c, 640, 480, a, b); await cardAdd(n, await jpeg(c)); }
  await cardAdd("示例文字.txt", new Blob(["近连 OS 示例文件\n"]));
  await cardAdd("示例歌-二.wav", tune([3, 7, 10, 15, 10, 7], 12)); await cardAdd("示例歌-一.wav", tune([0, 4, 7, 12, 7, 4], 20));
}
let pick = null, cam = null;
const sizeOf = n => n >= 1 << 20 ? (n / (1 << 20)).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB";
function drawFiles(kind) {
  const v = card.filter(f => kind === "audio" ? SONG.test(f.name) : kind === "image" ? IMAGE.test(f.name) : true), b = $("chosen");
  b.style.display = pick.many ? "block" : "none"; b.textContent = "选好了"; b.className = "btn";
  $("found").replaceChildren(...v.map(f => { const e = el("f" + (pick.many ? " many" : "")), s = document.createElement("small"); e.append(el("one", f.name)); s.textContent = sizeOf(f.size); e.append(s);
    e.onclick = () => { if (!pick.many) return picked([f]); pick.on.has(f) ? pick.on.delete(f) : pick.on.add(f); e.classList.toggle("on"); b.textContent = "选好了" + (pick.on.size ? "  " + pick.on.size : ""); b.classList.toggle("on", pick.on.size > 0); }; return e; }));
  if (!v.length) $("found").append(el("note", "没有找到。在右边“手机里的文件”放几个进去再来。"));
  b.onclick = () => pick && pick.on.size && picked([...pick.on]);
}
const picked = v => { const p = pick; pick = null; show("app"); p.y(v); };
$("put").onclick = () => $("put1").click(); const putAll = async v => { for (const f of v) await cardAdd(f.name, f); if (v.length) log(`放进手机 ${v.length} 个文件`); };
$("put1").onchange = e => { putAll([...e.target.files]); e.target.value = ""; };
addEventListener("dragover", e => e.preventDefault()); addEventListener("drop", e => { e.preventDefault(); putAll([...e.dataTransfer.files].filter(f => f.size)); });

// ───── 相机 ─────
function scene() { const c = $("scene"), h = Math.floor(Math.random() * 360), g = draw2(c, 720, 960, `hsl(${h} 50% 78%)`, `hsl(${h + 60} 45% 35%)`); g.fillStyle = "#fffc"; g.beginPath(); g.arc(200 + Math.random() * 320, 280 + Math.random() * 300, 110, 0, 7); g.fill(); g.font = "40px sans-serif"; g.fillText("模拟相机 " + new Date().toTimeString().slice(0, 8), 40, 900); }
$("shutter").onclick = async () => { const c = cam; if (!c) return; cam = null; const p = `photo/${Date.now()}.jpg`; try { await disk.put(`${c.r.id}/${p}`, await jpeg($("scene"))); c.y(p); } catch (e) { toast("照片没存成"); c.y(null); } show("app"); };

// ───── 声音 ─────
const tape = new Audio(); let sing = null, songUrl = "";
// 歌名、歌手、封面：只认 mp3 开头的 ID3。别的格式手机读得到，这里用文件名
function tags(b) {
  const u = new Uint8Array(b), o = {}; if (String.fromCharCode(...u.slice(0, 3)) !== "ID3" || u[3] < 3) return o;
  const n7 = i => u[i] << 21 | u[i + 1] << 14 | u[i + 2] << 7 | u[i + 3], n8 = i => (u[i] << 24 | u[i + 1] << 16 | u[i + 2] << 8 | u[i + 3]) >>> 0, all = Math.min(u.length, 10 + n7(6));
  const text = (e, v) => new TextDecoder(["latin1", "utf-16", "utf-16be", "utf-8"][e] || "utf-8").decode(v).replace(/\0+$/, "");
  for (let i = 10; i + 10 < all && u[i];) { const k = String.fromCharCode(...u.slice(i, i + 4)), n = u[3] === 4 ? n7(i + 4) : n8(i + 4), v = u.slice(i + 10, i + 10 + n); if (!n || i + 10 + n > all) break;
    if (k === "TIT2") o.title = text(v[0], v.slice(1)); if (k === "TPE1") o.artist = text(v[0], v.slice(1));
    if (k === "APIC" && !o.cover) { let j = 1; while (v[j]) j++; const type = text(0, v.slice(1, j)); j += 2; if (v[0] === 1 || v[0] === 2) { while (j < n && (v[j] || v[j + 1])) j += 2; j += 2; } else { while (v[j]) j++; j++; } o.cover = new Blob([v.slice(j)], { type }); }
    i += 10 + n; }
  return o;
}
async function songInfo(r, name) {
  const b = SONG.test(name) && await cardGet(name); if (!b) throw new Error("这首放不了");
  const u = URL.createObjectURL(b), a = new Audio(); try { await new Promise((y, n) => { a.onloadedmetadata = y; a.onerror = () => n(new Error("这首放不了")); a.preload = "metadata"; a.src = u; }); } finally { URL.revokeObjectURL(u); }
  const t = tags(await b.slice(0, 4 << 20).arrayBuffer()); let cover = ""; if (t.cover) { r.covers.push(t.cover); cover = "cover/" + (r.covers.length - 1); }
  return { title: t.title || name.replace(/\.[^.]+$/, ""), artist: t.artist || "", seconds: Math.round(a.duration), cover };
}
const told = (why, playing) => { if (sing && sing.ready) { sing.since = playing ? 0 : Date.now(); sing.r.talk.sound(why, playing, tape.currentTime, tape.duration || 0); } isle(); };
async function play(r, name, at) {
  const b = SONG.test(name) && await cardGet(name); if (!b) throw new Error();
  if (sing && sing.r !== r) { told("pause", false); const old = sing.r; if (old.id !== cur || page === "home") quit(old); }
  sing = { r, title: name.replace(/\.[^.]+$/, ""), ready: false }; const me = sing; tape.pause(); URL.revokeObjectURL(songUrl); tape.src = songUrl = URL.createObjectURL(b);
  try { await new Promise((y, n) => { tape.onloadedmetadata = y; tape.onerror = () => n(new Error()); }); tape.currentTime = at; await tape.play(); } catch (e) { if (sing === me) sing = null; if (e.name === "NotAllowedError") log("浏览器要你先在页面上点一下，才肯放声音", true); throw e; }
  if ($("call").checked) setTimeout(() => tape.pause()); me.ready = true; isle(); return { at: tape.currentTime, seconds: tape.duration };
}
tape.addEventListener("play", () => told("play", true)); tape.addEventListener("ended", () => told("end", false));
tape.addEventListener("pause", () => { if (!tape.ended) told($("call").checked ? "call" : "pause", false); });
tape.addEventListener("error", () => { if (sing && sing.ready) { told("error", false); sing = null; isle(); } });
$("call").onchange = () => { log($("call").checked ? "来电话了" : "挂断了"); if ($("call").checked && sing) tape.pause(); };
const key = k => { if (sing) sing.r.talk.key(k); else log("没有应用在放声音"); }; $("next").onclick = () => key("next"); $("prev").onclick = () => key("prev");

// ───── 桌面和右边 ─────
// 桌面图标有两种风格，跟手机设置里的“桌面图标”一样；没照规矩给的，系统怎么补也一样
let real = false;
function face(x, on) {
  const e = el("face"), name = x.app && x.app.name || x.id;
  if (!real) { e.innerHTML = S.lineSvg(x.app && x.app.line, name, on); return e; }
  (x.art ||= (async () => {
    const b = await x.pic("icon.png"); if (!b) return null; const m = await createImageBitmap(b), c = new OffscreenCanvas(m.width, m.height).getContext("2d", { willReadFrequently: true }); c.drawImage(m, 0, 0);
    const d = c.getImageData(0, 0, m.width, m.height).data, n = m.width * m.height; S.realFaults(d, m.width, m.height).forEach(s => log(`${x.id}：${s}（手机上能用，但是审核过不了）`, true));
    return { url: URL.createObjectURL(b), brick: [0, m.width - 1, n - m.width, n - 1].some(i => d[i * 4 + 3] >= 40) };
  })().catch(() => null)).then(a => { if (!a) { e.innerHTML = S.lineSvg(null, name, on); return; } const i = new Image(); i.alt = ""; i.src = a.url; if (a.brick) i.className = "brick"; e.replaceChildren(i); });
  return e;
}
$("style").onclick = () => { real = !real; $("style").textContent = "桌面图标：" + (real ? "拟物" : "线条"); drawDesk(); };
$("paper").onclick = () => { phone.classList.toggle("bright"); drawDesk(); };
function drawDesk() {
  $("apps").replaceChildren(...apps.map(x => { const d = el(); d.append(face(x, phone.classList.contains("bright") ? "light" : "dark"), el("one", x.app && x.app.name || x.id)); d.onclick = () => openApp(x.id); d.dataset.app = x.id; return d; }));
  if (!apps.length) $("apps").append(Object.assign(document.createElement("p"), { textContent: "还没有应用。在右边选你的应用文件夹。" }));
}
function side() {
  const x = appOf(cur), d = datas[cur]; if (!x || !x.app || !d) return;
  const line = (s, t, f) => { const e = el(); e.append(el("", s)); if (t) { const b = document.createElement("button"); b.textContent = t; b.onclick = f; e.append(b); } return e; };
  $("grants").replaceChildren(...(x.app.permissions || []).map(p => { if (!S.ASKED.includes(p)) return line(`${RIGHT[p]}：不用问`); const g = d.grants[p]; return line(`${RIGHT[p]}：${g === undefined ? "还没问" : g ? "允许" : "不允许"}`, g ? "改成不允许" : "改成允许", () => { d.grants[p] = !g; disk.put(`${cur}/grants`, d.grants); side(); }); }));
  if (!$("grants").firstChild) $("grants").append(line("什么权限都不要"));
  $("reminds").replaceChildren(...[...d.reminds].sort((a, b) => a.at - b.at).map(r => line(`${S.plain(new Date(r.at).toLocaleString("zh-CN"), 40)} ${r.text}${r.again === "day" ? "（每天）" : r.again === "week" ? "（每周）" : ""}`, "马上响", () => { r.at = Date.now(); })));
  if (!$("reminds").firstChild) $("reminds").append(line("没有提醒"));
  const s = Object.entries(d.store); $("store").textContent = s.length ? s.map(([k, v]) => `${k} = ${v.slice(0, 2000)}`).join("\n") : "什么都没存";
  $("card").replaceChildren(...card.map(f => line(`${f.name}  ${sizeOf(f.size)}`, "拿掉", async () => { card = card.filter(x => x !== f); await disk.drop("card/" + f.name); await disk.put("card", card); side(); })));
}
$("back").onclick = back; $("home").onclick = () => show("home"); $("dark").onclick = () => phone.classList.toggle("dark");
$("again").onclick = async () => { const id = cur; if (!id) return; show("home"); const r = runs.get(id); if (r && !r.closing) quit(r); for (let i = 0; i < 30 && runs.has(id); i++) await sleep(20); openApp(id); };
$("slow").onclick = () => { const r = runs.get(cur); if (r) r.stall(); };
$("wipe").onclick = async () => { const id = cur; if (!id) return; const r = runs.get(id); if (r) r.stop(); delete datas[id]; for (const k of await disk.keys(id + "/")) await disk.drop(k); log("资料和权限清空了，像刚装好"); openApp(id); };
$("say").onkeydown = e => { if (e.key !== "Enter" || e.isComposing) return; const s = $("say").value, h = S.hears(apps.filter(a => !a.bad.length).map(a => a.app), s); $("say").value = ""; log(`对手机说：${s}`); if (h) openApp(h.app.id, h.own ? s : ""); else { log("没有应用认得这句。要说“打开”加名字，或者和 app.json 的 say 里写的一样", true); } };

function fit() { document.documentElement.style.setProperty("--z", Math.max(.8, Math.min(1.5, (innerHeight - 40) / 640)).toFixed(3)); } addEventListener("resize", fit); fit();
(async () => {
  await cardReady(); drawDesk();
  if (SERVED) try { await fromServer(); $("load").style.display = "none"; (async function again() { for (;;) { await sleep(1000); await fromServer().catch(() => {}); } })(); } catch (e) { log("没有连上 tools/serve.js，可以自己选应用文件夹"); }
  for (const x of apps) if (!x.bad.length) await dataOf(x.id);
  $("tell").textContent = apps.length ? "点桌面上的图标打开。改了文件会自动重开。" : "选你的应用文件夹，里面要有 app.json 和 main.js。";
  const id = decodeURIComponent(location.hash.slice(1)); if (appOf(id)) openApp(id);
  document.documentElement.dataset.ready = "1";
})();
