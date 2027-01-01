// 手机上真正在用的接口程序，一字没改，只包了一层。不要手改：由 nb-app/tools/sdk.sh 生成
(typeof module === "object" ? module.exports : self).NbBoot = function (globalThis) {
// 应用进程里先跑这一份，再跑应用的 main.js。应用只看得到 nb；和系统之间一行一条 JSON。
// 原生那边给：__send(一行)、__mono()（开机以来的毫秒，改时间不影响；没有就用 Date.now）。原生那边调：__recv(一行)、__tick(毫秒，和 __mono 同一个钟) → 离下一次定时还有多少毫秒（-1 是没有）、__flush()
// 权限、网站、大小在系统那边还要再查一遍：这里查只是为了早点报错，不算防线。
(function (G) {
  "use strict";
  const send = G.__send, J = JSON, stringify = J.stringify, parse = J.parse, now = G.__mono || Date.now;
  delete G.__send; delete G.__mono;
  // 不许把文字当程序跑：eval 和各种函数的构造都拿掉
  const never = function () { throw new Error("近连 OS：不能把文字当程序跑"); };
  for (const f of [function () {}, async function () {}, function* () {}, async function* () {}]) Object.defineProperty(Object.getPrototypeOf(f), "constructor", { value: never, writable: false, configurable: false });
  delete G.eval; delete G.Function;
  const PERMS = ["island", "remind", "net", "camera", "location", "files", "audio"];
  const out = o => send(stringify(o));
  const fail = m => { throw new Error("近连 OS：" + m); };
  const str = (v, n) => typeof v === "string" || typeof v === "number" ? String(v) : fail(n + " 要是文字");
  const fn = (v, n) => v === undefined || typeof v === "function" ? v : fail(n + " 要是函数");
  const num = (v, n) => Number.isFinite(v) ? v : fail(n + " 要是数字");
  const kids = (v, n) => Array.isArray(v) ? v.filter(Boolean) : fail(n + " 里要放一个数组");
  const only = (o, keys, n) => { if (!o || typeof o !== "object") fail(n + " 缺少参数"); for (const k of Object.keys(o)) if (!keys.includes(k)) fail(`${n} 没有 ${k} 这一项`); return o; };

  let app = {}, store = {}, dirty = false, closing = false, seq = 0;
  const pages = {}, stack = [], wait = new Map(), timers = new Map();
  let onSay, onClose, onAudio, onKey, tape = { path: "", playing: false, at: 0, seconds: 0 }, taped = 0;
  // 这一页上能按的东西：编号 → 函数。每画一次换一批，页号对不上的旧手指不算
  let acts = [], turn = 0, was = null, drawn = 0; // was：刚换掉的那一页，手指可能还按在上面

  const oops = e => out({ t: "err", text: String(e && e.message || e).slice(0, 500), at: String(e && e.stack || "").slice(0, 1500) });
  const run = (f, ...a) => { try { const r = f(...a); if (r && typeof r.then === "function") r.then(undefined, oops); return r; } catch (e) { oops(e); } };
  const call = (name, args) => new Promise((ok, no) => { const id = ++seq; wait.set(id, [ok, no]); out({ t: "call", id, name, args }); });
  const need = p => { if (!(app.permissions || []).includes(p)) fail(`app.json 的 permissions 里没有写 ${p}`); };
  const ask = async (p, name, args) => { need(p); return call(name, args); };
  const stop = () => timers.clear();
  const node = (is, o) => Object.assign({ is }, o);

  // 把函数换成编号
  const flat = v => {
    const h = f => f ? acts.push(f) : 0, o = Object.assign({}, v);
    for (const k of ["onTap", "onChange", "onDone"]) if (k in o) { o.h = h(o[k]); delete o[k]; }
    if (o.body) o.body = o.body.map(x => x && x.is ? flat(x) : fail("页面里有不认得的零件"));
    if (o.rows) o.rows = o.rows.map(flat);
    return o;
  };
  const draw = () => {
    dirty = false;
    const t = stack[stack.length - 1]; if (!t || closing) return;
    const v = only(pages[t.name](t.arg), ["title", "body"], "页面");
    was = { turn, acts, at: now(), deep: drawn }; drawn = stack.length; acts = []; turn++;
    out({ t: "view", turn, depth: stack.length, title: str(v.title, "title"), body: kids(v.body, "body").map(x => x && x.is ? flat(x) : fail("页面里有不认得的零件")) });
  };
  const net = async (way, url, o = {}) => {
    need("net"); only(o, ["headers", "body"], "nb.net");
    const m = /^https:\/\/([a-z0-9.-]+)(?:[\/?#]|$)/i.exec(str(url, "网址"));
    if (!m) fail("只能连 https 网址");
    if (!(app.hosts || []).includes(m[1].toLowerCase())) fail(`app.json 的 hosts 里没有写 ${m[1]}`);
    return call("net", { way, url: String(url), headers: o.headers || {}, body: o.body === undefined ? null : str(o.body, "body") });
  };
  const nb = {
    page(name, f) { pages[str(name, "页面名")] = fn(f, "页面") || fail("页面缺少函数"); },
    start(name) { if (!pages[name]) fail("没有这个页面：" + name); stop(); stack.length = 0; stack.push({ name }); dirty = true; },
    open(name, arg) { if (!pages[name]) fail("没有这个页面：" + name); if (stack.length >= 3) fail("页面最多 3 层"); stop(); stack.push({ name, arg }); dirty = true; },
    back() { stop(); if (stack.length > 1) { stack.pop(); dirty = true; } else out({ t: "exit" }); },
    refresh() { dirty = true; },
    text: s => node("text", { text: str(s, "text") }),
    big: s => node("big", { text: str(s, "big") }),
    note: s => node("note", { text: str(s, "note") }),
    button: o => (only(o, ["text", "main", "onTap"], "button"), node("button", { text: str(o.text, "button.text"), main: !!o.main, onTap: fn(o.onTap, "onTap") })),
    switch: o => (only(o, ["label", "on", "onChange"], "switch"), node("switch", { label: str(o.label, "label"), on: !!o.on, onChange: fn(o.onChange, "onChange") })),
    slider: o => (only(o, ["label", "value", "min", "max", "onChange"], "slider"), node("slider", { label: str(o.label, "label"), value: num(o.value, "value"), min: num(o.min, "min"), max: num(o.max, "max"), onChange: fn(o.onChange, "onChange") })),
    input: o => (only(o, ["label", "value", "hint", "onDone"], "input"), node("input", { label: str(o.label, "label"), value: str(o.value === undefined ? "" : o.value, "value"), hint: str(o.hint || "", "hint"), onDone: fn(o.onDone, "onDone") })),
    choose: o => (only(o, ["label", "options", "index", "onChange"], "choose"), node("choose", { label: str(o.label, "label"), options: kids(o.options, "options").map(x => str(x, "options")), index: num(o.index, "index"), onChange: fn(o.onChange, "onChange") })),
    list(v, f) {
      if (kids(v, "list").length > 200) fail("列表一次最多 200 项");
      return node("list", { rows: v.map((x, i) => { const r = only(f(x, i), ["title", "note", "image", "onTap"], "list"); return { title: str(r.title, "title"), note: str(r.note === undefined ? "" : r.note, "note"), image: r.image ? str(r.image, "image") : "", onTap: fn(r.onTap, "onTap") }; }) });
    },
    card: v => node("card", { body: kids(v, "card") }),
    row: v => node("row", { body: kids(v, "row") }),
    image: o => (only(o, ["src", "height"], "image"), node("image", { src: str(o.src, "src"), height: num(o.height, "height") })),
    bars: v => node("bars", { bars: kids(v, "bars").map(b => ({ label: str(b.label, "label"), value: num(b.value, "value") })) }),
    store: {
      async get(k, d) { return Object.prototype.hasOwnProperty.call(store, k) ? parse(store[k]) : d; },
      async set(k, v) {
        const text = stringify(v); if (text === undefined) fail("只能存能转成 JSON 的");
        const next = Object.assign({}, store, { [str(k, "名字")]: text });
        if (stringify(next).length > 5e6) fail("资料合计不能超过 5 MB");
        store = next; await call("store", { key: String(k), text });
      }
    },
    toast(s) { out({ t: "do", name: "toast", args: { text: str(s, "toast").slice(0, 60) } }); },
    vibrate() { out({ t: "do", name: "vibrate" }); },
    island: {
      show(o) { only(o, ["icon", "text"], "island.show"); need("island"); out({ t: "do", name: "island", args: { icon: str(o.icon || "", "icon"), text: str(o.text, "text") } }); },
      timer(o) { only(o, ["text", "seconds"], "island.timer"); need("island"); out({ t: "do", name: "island", args: { text: str(o.text, "text"), seconds: num(o.seconds, "seconds") } }); },
      hide() { out({ t: "do", name: "island", args: null }); }
    },
    remind: {
      async add(o) {
        only(o, ["id", "at", "text", "repeat"], "remind.add");
        const repeat = o.repeat || "none"; if (!["none", "day", "week"].includes(repeat)) fail("repeat 只能是 none、day、week");
        await ask("remind", "remind.add", { id: str(o.id, "id"), at: num(o.at, "at"), text: str(o.text, "text"), repeat });
      },
      async remove(id) { await ask("remind", "remind.remove", { id: str(id, "id") }); }
    },
    net: { get: (u, o) => net("GET", u, o), post: (u, o) => net("POST", u, o) },
    camera: { take: async () => ask("camera", "camera.take"), remove: async p => ask("camera", "camera.remove", { path: str(p, "path") }) },
    location: { city: async () => ask("location", "location.city") },
    files: { async pick(o = {}) {
      only(o, ["kind", "many"], "files.pick"); const kind = o.kind || "any"; if (!["audio", "image", "any"].includes(kind)) fail("kind 只能是 audio、image、any");
      return ask("files", "files.pick", { kind, many: !!o.many });
    } },
    audio: {
      info: async p => ask("audio", "audio.info", { path: str(p, "path") }),
      async play(p, o = {}) { only(o, ["at"], "audio.play"); keep(await ask("audio", "audio.play", { path: str(p, "path"), at: num(o.at || 0, "at") })); },
      pause() { need("audio"); keep(Object.assign(nb.audio.state(), { playing: false })); out({ t: "do", name: "audio.pause" }); },
      resume() { need("audio"); if (tape.path) keep(Object.assign(nb.audio.state(), { playing: true })); out({ t: "do", name: "audio.resume" }); },
      stop() { need("audio"); keep(null); out({ t: "do", name: "audio.stop" }); },
      seek(s) { need("audio"); keep(Object.assign(nb.audio.state(), { at: num(s, "秒") })); out({ t: "do", name: "audio.seek", args: { at: s } }); },
      state() { const s = Object.assign({}, tape); if (s.playing) s.at = Math.min(s.seconds || Infinity, s.at + (now() - taped) / 1000); return s; },
      onChange(f) { onAudio = fn(f, "onChange"); }, onKey(f) { onKey = fn(f, "onKey"); }
    },
    every(s, f) { if (num(s, "秒数") < 1) fail("最快 1 秒一次"); fn(f, "every") || fail("every 缺少函数"); const id = ++seq; timers.set(id, { ms: s * 1000, f, due: now() + s * 1000 }); return () => { timers.delete(id); }; },
    onSay(f) { onSay = fn(f, "onSay"); },
    onClose(f) { onClose = fn(f, "onClose"); }
  };
  // 播放到哪：系统每次报一下，中间自己按时间算
  function keep(s) { tape = s ? { path: String(s.path || ""), playing: !!s.playing, at: +s.at || 0, seconds: +s.seconds || 0 } : { path: "", playing: false, at: 0, seconds: 0 }; taped = now(); }

  const got = {
    init(m) { app = m.app; store = m.store || {}; },
    act(m) { const f = m.turn === turn ? acts : was && m.turn === was.turn && was.deep === stack.length && now() - was.at < 400 ? was.acts : []; if (f[m.h - 1]) run(f[m.h - 1], m.v); },
    back() { run(nb.back); },
    ping() { out({ t: "pong" }); },
    ret(m) { const w = wait.get(m.id); wait.delete(m.id); if (w) m.ok ? w[0](m.v) : w[1](new Error(String(m.err || "没成功"))); },
    sound(m) { keep(m.state); if (onAudio) run(onAudio, m.why); },
    key(m) { if (onKey) run(onKey, m.key); },
    say(m) { if (onSay) run(onSay, m.text); else out({ t: "err", text: "App 没有写 onSay", at: "" }); },
    close() { closing = true; stop(); const bye = () => out({ t: "bye" }); const r = onClose && run(onClose); r && r.then ? r.then(bye, bye) : bye(); }
  };
  const def = (k, v) => Object.defineProperty(G, k, { value: v, writable: false, configurable: false, enumerable: false });
  def("__recv", line => { const m = parse(line); if (Object.prototype.hasOwnProperty.call(got, m.t)) got[m.t](m); });
  def("__flush", () => { if (dirty) run(draw); });
  def("__tick", t => {
    for (const [id, x] of [...timers]) if (x.due <= t && timers.has(id)) { x.due = t + x.ms; run(x.f); }
    let n = -1; for (const x of timers.values()) n = n < 0 ? x.due - t : Math.min(n, x.due - t);
    return n < 0 ? -1 : Math.max(0, n);
  });
  def("__oops", oops);
  const freeze = o => { Object.values(o).forEach(v => { if (v && typeof v === "object") freeze(v); }); return Object.freeze(o); };
  def("nb", freeze(nb));
  def("console", freeze({ log: (...a) => out({ t: "log", text: a.map(String).join(" ").slice(0, 500) }) }));
})(globalThis);
};
