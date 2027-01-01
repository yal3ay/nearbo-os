// 手机系统那一边的规矩：看 app.json、看页面、问权限、存资料、提醒、上网。照手机上的程序（nb-ui/src/apps）改写，电脑上的手机和检查程序共用这一份。
(function (root) {
  "use strict";
  const API = "0.3", PERMS = ["island", "remind", "net", "camera", "location", "files", "audio"];
  // 用到时要先问人的
  const ASKED = ["remind", "net", "camera", "location"];
  const DAY = 86400000, bytes = s => new TextEncoder().encode(s).length;
  const no = m => { throw new Error(m); };
  // 一行字：去掉控制符和会把字倒过来排的符号
  const plain = (s, most) => [...String(s)].filter(c => !/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(c)).slice(0, most).join("");
  const words = (s, most) => [...String(s).split(/\r?\n/).map(l => plain(l, most)).join("\n")].slice(0, most).join("");

  const goodId = s => s.length <= 80 && /^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){2,}$/.test(s);
  const goodHost = s => s.length <= 200 && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) && /[a-z]/.test(s.split(".").pop());
  // app.json 有哪些不对，一次全说出来
  function faults(v, id) {
    const bad = [], need = (y, s) => { if (!y) bad.push(s); };
    if (!v || typeof v !== "object" || Array.isArray(v)) return ["app.json 读不了"];
    const s = k => typeof v[k] === "string" ? v[k] : "", list = k => Array.isArray(v[k]) && v[k].every(x => typeof x === "string") ? v[k] : null;
    need(goodId(s("id")), "应用编号要像 com.名字.应用，只用小写字母和数字");
    if (id) need(s("id") === id, "app.json 的 id 要和文件夹名字一样");
    need(s("name").trim() && [...s("name")].length <= 12 && plain(s("name"), 12) === s("name"), "name 要有，最多 12 个字");
    need(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(s("version")), "version 要像 1.0.0");
    need(s("api") === API, "api 现在要写 " + API);
    need(s("author").trim(), "要写 author");
    need(list("say") && v.say.length <= 8 && v.say.every(x => x.trim() && [...x].length <= 30), "say 要是一组句子，最多 8 句，每句最多 30 个字");
    need(list("permissions") && v.permissions.every(p => PERMS.includes(p)), "permissions 只能选：" + PERMS.join("、"));
    const hosts = v.hosts === undefined ? [] : list("hosts") || [""], net = (list("permissions") || []).includes("net");
    need(net === hosts.length > 0, "用 net 就要写 hosts，不用就都不写");
    need(hosts.length <= 10 && hosts.every(goodHost), "hosts 只写网站名字，最多 10 个，不要 https://、端口、* 和数字地址");
    for (const k of Object.keys(v)) need(["id", "name", "version", "api", "author", "say", "permissions", "hosts", "line"].includes(k), "app.json 里不认得：" + k);
    if (v.line !== undefined) need(line(v.line), "line 写得不对：只能有 ink、warm、dot，写法和 SVG 的 d 一样，格子 38×38，不能出格");
    return bad;
  }

  // 线条图标：只写三笔怎么走，粗细和颜色由系统定。照手机上的 nb-ui/src/apps/line.rs
  function walk(s) {
    if (typeof s !== "string" || bytes(s) > 800) return null;
    let i = 0, cmd = "", at = [0, 0], from = at; const out = [], last = () => out[out.length - 1];
    const skip = () => { while (i < s.length && " ,\n\t".includes(s[i])) i++; };
    const num = () => { skip(); const m = /^[-+]?(\d+\.?\d*|\.\d+)/.exec(s.slice(i, i + 40)); if (!m || Math.abs(+m[0]) > 1000) no("数字"); i += m[0].length; return +m[0]; };
    const flag = () => { skip(); const c = s[i++]; if (c !== "0" && c !== "1") no("弧"); return c === "1"; };
    try {
      for (;;) {
        skip(); if (i >= s.length) break;
        if (/[A-Za-z]/.test(s[i])) cmd = s[i++]; else if (!cmd || /z/i.test(cmd)) return null;
        const big = cmd.toUpperCase(), base = cmd === big ? [0, 0] : at, dot = () => [num() + base[0], num() + base[1]];
        if (!out.length && big !== "M") return null;
        if (!"MZ".includes(big) && !last().length) last().push(at);
        if (big === "M") { at = from = dot(); if (out.length && !last().length) out.pop(); out.push([at]); cmd = cmd === big ? "L" : "l"; }
        else if (big === "L") last().push(at = dot());
        else if (big === "H") last().push(at = [num() + base[0], at[1]]);
        else if (big === "V") last().push(at = [at[0], num() + base[1]]);
        else if (big === "Q" || big === "C") {
          let p = dot(), q = dot(), e; if (big === "C") e = dot(); else { e = q; const c = p, m = a => a.map((v, j) => v + (c[j] - v) * 2 / 3); p = m(at); q = m(e); }
          for (let n = 1; n <= 12; n++) { const t = n / 12, u = 1 - t; last().push([0, 1].map(j => u * u * u * at[j] + 3 * u * u * t * p[j] + 3 * u * t * t * q[j] + t * t * t * e[j])); }
          at = e;
        } else if (big === "A") { const r = [Math.abs(num()), Math.abs(num())], tilt = num() * Math.PI / 180, large = flag(), sweep = flag(), e = dot(); arc(last(), at, e, r, tilt, large, sweep); at = e; }
        else if (big === "Z") { if (last().length > 1) last().push(from); at = from; out.push([]); }
        else return null;
        if (out.reduce((n, p) => n + p.length, 0) > 4000) return null;
      }
    } catch (e) { return null; }
    if (out.length && !last().length) out.pop();
    return out.length && out.flat(2).every(v => v >= 0 && v <= 38) ? out : null;
  }
  function arc(o, a, e, r, tilt, large, sweep) {
    if (a[0] === e[0] && a[1] === e[1]) return; if (!r[0] || !r[1]) { o.push(e); return; }
    const sn = Math.sin(tilt), cs = Math.cos(tilt), hx = (a[0] - e[0]) / 2, hy = (a[1] - e[1]) / 2, x = cs * hx + sn * hy, y = cs * hy - sn * hx;
    const g = Math.max(1, Math.hypot(x / r[0], y / r[1])), rx = r[0] * g, ry = r[1] * g, p = (rx * y) ** 2 + (ry * x) ** 2, k = Math.sqrt(Math.max(0, ((rx * ry) ** 2 - p) / p)) * (large === sweep ? -1 : 1);
    const ux = k * rx * y / ry, uy = -k * ry * x / rx, cx = cs * ux - sn * uy + (a[0] + e[0]) / 2, cy = sn * ux + cs * uy + (a[1] + e[1]) / 2, t0 = Math.atan2((y - uy) / ry, (x - ux) / rx);
    let d = Math.atan2((-y - uy) / ry, (-x - ux) / rx) - t0; if (sweep && d < 0) d += 2 * Math.PI; else if (!sweep && d > 0) d -= 2 * Math.PI;
    const n = Math.max(1, Math.ceil(Math.abs(d) / 0.2)); for (let i = 1; i < n; i++) { const s = Math.sin(t0 + d * i / n), c = Math.cos(t0 + d * i / n); o.push([cx + cs * rx * c - sn * ry * s, cy + sn * rx * c + cs * ry * s]); } o.push(e);
  }
  // 三笔拆成小段；写得不对就是 null
  function line(v) {
    if (!v || typeof v !== "object" || Array.isArray(v) || Object.keys(v).some(k => !["ink", "warm", "dot"].includes(k)) || v.ink === undefined) return null;
    const o = { ink: walk(v.ink), warm: v.warm === undefined ? [] : walk(v.warm), dot: v.dot === undefined ? [] : walk(v.dot) };
    return o.ink && o.warm && o.dot ? o : null;
  }
  // 线条图标像不像自带的：多大、摆没摆正、是不是太密。上架要过，模拟手机里只提醒
  function lineFaults(v) {
    const o = line(v), bad = [], need = (y, s) => { if (!y) bad.push("线条图标：" + s); }; if (!o) return ["线条图标：app.json 要写 line，怎么写看 icons/README.md"];
    const all = [...o.ink, ...o.warm, ...o.dot].flat(), side = j => { const v = all.map(p => p[j]); return [Math.min(...v), Math.max(...v)]; }, [x, y] = [side(0), side(1)];
    const long = ps => ps.reduce((n, p) => n + p.slice(1).reduce((m, q, i) => m + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0), 0);
    need(o.warm.length + o.dot.length, "要有一处暖色（warm 或 dot）");
    need(Math.min(x[0], y[0]) >= 4 && Math.max(x[1], y[1]) <= 34, "四边各留 4 格以上");
    need(Math.max(x[1] - x[0], y[1] - y[0]) >= 22, "画得太小，长的一边要有 22 到 30 格");
    need(Math.abs(x[0] + x[1] - 38) <= 6 && Math.abs(y[0] + y[1] - 38) <= 6, "没有摆在正中间");
    need(long(o.ink) >= 30, "主线太少，认不出是什么"); need(long(o.ink) + long(o.warm) <= 260, "线太密，手机上会糊成一团");
    need(long(o.warm) <= long(o.ink), "暖色只点一处，不能比主线多");
    return bad;
  }
  // 拟物图标：四个字节一点的图，看背景、大小、位置、有没有光影
  function realFaults(o, w, h) {
    const at = (x, y) => o[(y * w + x) * 4 + 3], bad = [], need = (y, s) => { if (!y) bad.push("拟物图标：" + s); };
    if ([at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)].some(a => a > 20)) return ["拟物图标：四角要透明，只画东西本身，不要铺满一张方图"];
    let x0 = w, x1 = 0, y0 = h, y1 = 0, full = 0; const seen = new Set();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y) > 200) { full++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); const i = (y * w + x) * 4; seen.add((o[i] >> 3) << 10 | (o[i + 1] >> 3) << 5 | o[i + 2] >> 3); }
    need(Math.max(x1 - x0, y1 - y0) >= w * 0.88, "画得太小，长的一边要占满九成以上"); need(Math.abs(x0 + x1 - w) <= w * 0.06 && Math.abs(y0 + y1 - h) <= h * 0.06, "没有摆在正中间");
    need(full >= w * h * 0.42, "太细太空，缩小了看不清"); need(seen.size >= 60, "颜色太平，要有光影和厚度，不要扁平的图形");
    return bad;
  }
  // 网页里照手机的样子画出来。没给线条的，系统画一个框，里面写名字的第一个字
  const INKS = { dark: ["#FCFAF4", "#FFCA85"], light: ["#19242A", "#EA522B"] };
  function lineSvg(v, name, on) {
    const ok = v && line(v), [ink, warm] = INKS[on], one = (d, c, w) => d ? `<path fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d.replace(/[^\w .,+-]/g, " ")}"/>` : "";
    const first = ([...String(name || "")][0] || "").toUpperCase().replace(/[<>&"']/g, "");
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 38 38">${ok ? one(v.ink, ink, 2.35) + one(v.warm, warm, 2.6) + (v.dot ? `<path fill="${warm}" d="${v.dot.replace(/[^\w .,+-]/g, " ")}"/>` : "") : one("M13 6h12q7 0 7 7v12q0 7 -7 7h-12q-7 0 -7 -7v-12q0 -7 7 -7Z", ink, 2.35) + `<text x="19" y="24.6" font-size="16" font-weight="600" text-anchor="middle" font-family="system-ui, sans-serif" fill="${ink}">${first}</text>`}</svg>`;
  }

  // 应用只读得到自己的 icon.png 和 img/ 里的图
  const ownImage = s => (s === "icon.png" || s.startsWith("img/")) && /\.(png|jpg)$/.test(s) && s.replace(/^img\//, "").split("/").every(p => p && !p.startsWith(".") && /^[A-Za-z0-9_.-]+$/.test(p));

  // 一页：一层层的零件摊平成一行一行。长的截掉，不认得的整页不要
  const has = v => typeof v === "string" ? v : no("这一页有不认得的零件");
  const f = v => Number.isFinite(v) ? Math.max(-1e9, Math.min(1e9, v)) : 0;
  function leaf(v) {
    const s = (k, n) => plain(typeof v[k] === "string" ? v[k] : "", n), h = v.h || 0;
    switch (v.is) {
      case "text": return { kind: "text", text: words(has(v.text), 4000), h };
      case "note": return { kind: "note", text: words(has(v.text), 1000), h };
      case "big": return { kind: "big", text: s("text", 60), h };
      case "button": return { kind: "button", text: s("text", 30), on: v.main === true, h };
      case "switch": return { kind: "switch", text: s("label", 40), on: v.on === true, h };
      case "slider": { const min = f(v.min), max = f(v.max) > min ? f(v.max) : min + 1; return { kind: "slider", text: s("label", 40), min, max, num: Math.max(min, Math.min(max, f(v.value))), h }; }
      case "input": return { kind: "input", text: s("label", 40), value: s("value", 1000), note: s("hint", 60), h };
      case "choose": { const options = (v.options || []).slice(0, 30).map(x => plain(x, 30)); return { kind: "choose", text: s("label", 40), options, index: Math.max(0, Math.min(options.length - 1, Math.trunc(f(v.index)))), h }; }
      case "image": return { kind: "image", image: has(v.src).slice(0, 300), height: Math.max(20, Math.min(600, f(v.height))), h };
      case "bars": return { kind: "bars", bars: (v.bars || []).slice(0, 31).map(b => ({ label: plain(b.label, 6), value: Math.max(0, f(b.value)) })), h };
    }
    return no("这一页有不认得的零件");
  }
  const spots = v => v.forEach((p, i) => { p.spot = v.length === 1 ? 1 : i === 0 ? 2 : i + 1 === v.length ? 4 : 3; });
  function flat(v, out, inside) {
    for (const x of v) {
      if (x.is === "card") { const c = []; flat(x.body, c, true); if (!inside) spots(c); out.push(...c); }
      else if (x.is === "row") {
        const cells = x.body.slice(0, 4).map(leaf);
        if (cells.some(c => !["text", "big", "note", "button", "image"].includes(c.kind))) no("nb.row 里只能放 text、big、note、button、image");
        out.push({ kind: "row", cells, h: 0, lost: x.body.length > 4 ? "nb.row 一排最多 4 个，多的不显示" : "" });
      } else if (x.is === "list") {
        const c = x.rows.map(r => ({ kind: "item", text: plain(r.title, 80), note: plain(r.note, 120), image: String(r.image || "").slice(0, 300), h: r.h || 0 }));
        if (!inside) spots(c); out.push(...c);
      } else out.push(leaf(x));
    }
  }
  function view(m) { const parts = []; flat(m.body, parts, false); return { turn: m.turn, depth: m.depth, title: plain(m.title, 30), parts: parts.slice(0, 400) }; }

  // 网址和头再查一遍
  const OWN = ["host", "connection", "content-length", "transfer-encoding", "upgrade", "te", "trailer", "expect", "cookie", "accept-encoding"];
  function net(app, a) {
    const url = String(a.url || ""), m = /^https:\/\/([^\/?#]*)([^#]*)/i.exec(url);
    if (!m) no("只能连 https 网址");
    if (url.length > 4000 || !/^[!-\[\]-~]*$/.test(url)) no("网址不对（中文要先用 encodeURIComponent 转一下）");
    const host = m[1].toLowerCase(); if (!(app.hosts || []).includes(host)) no("没有写明要连 " + plain(host, 60));
    if (a.way !== "GET" && a.way !== "POST") no("网址不对");
    const headers = {}, list = Object.entries(a.headers || {}); if (list.length > 20) no("请求头不对");
    for (const [k, v] of list) {
      const x = String(v), low = k.toLowerCase();
      if (!/^[A-Za-z0-9-]{1,60}$/.test(k) || (typeof v !== "string" && !Number.isInteger(v)) || !/^[ -~]{0,4000}$/.test(x)) no("请求头不对");
      if (OWN.includes(low) || low.startsWith("proxy-") || low.startsWith("x-nb-")) no("不能自己写 " + k);
      headers[k] = x;
    }
    const body = a.body || ""; if (bytes(body) > 1 << 20) no("要发的太大");
    return { way: a.way, url: `https://${host}${m[2].startsWith("/") ? "" : "/"}${m[2]}`, headers, body: a.way === "POST" ? body : "" };
  }

  const remind = {
    add(v, r, now) {
      if (r.again === "none" && r.at <= now) no("这个时间已经过了");
      if (Math.abs(r.at - now) > 366 * DAY) no("时间太远了");
      const o = v.filter(x => x.key !== r.key); if (o.length >= 50) no("提醒最多 50 条");
      return [...o, r];
    },
    // 到点的拿出来；重复的排到下一次。错过一小时以上的不补响
    fire(v, now) {
      const hit = [], left = [];
      for (const r of v) {
        if (r.at > now) { left.push(r); continue; }
        if (now - r.at < 3600000) hit.push(r);
        const step = r.again === "day" ? DAY : r.again === "week" ? 7 * DAY : 0;
        if (step) left.push({ ...r, at: r.at + (Math.floor((now - r.at) / step) + 1) * step });
      }
      return { hit, left };
    }
  };

  // 说的话归哪个应用：“打开某某”，或者和 say 里写的一样
  const tidy = s => String(s).replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  function hears(apps, said) {
    const t = tidy(said), a = apps.find(a => ["打开", "启动", "进入"].some(w => t === w + tidy(a.name)));
    if (a) return { app: a, own: false };
    const b = t && apps.find(a => a.say.some(s => tidy(s) === t)); return b ? { app: b, own: true } : null;
  }

  // 和一个开着的应用说话。data：{ store, grants, files, reminds }，变了就叫 host.save(名字)。
  // host 里要有：send(给应用的)、save、show(页面)、toast、buzz、island(东西或 null)、ask(权限)、net、city、camera、pick、info、play、sound(做什么, 秒)、reminds、exit、bye、dead(为什么)、log(文字, 是不是坏事)
  function talk(app, data, host) {
    const open = new Set(), held = [], wants = p => app.permissions.includes(p);
    let asking = null, nets = 0, now = null, lines = [0, 0], toasted = -1e9, buzzed = -1e9, tape = "";
    const tell = o => host.send(JSON.stringify(o)), mono = () => Date.now();
    const done = (id, err, v) => { if (open.delete(id)) tell(err ? { t: "ret", id, ok: false, err: String(err.message || err) } : { t: "ret", id, ok: true, v: v === undefined ? null : v }); };
    const answerWith = (id, p) => Promise.resolve(p).then(v => done(id, null, v), e => done(id, e));
    const state = (playing, at, seconds) => tape ? { path: tape, playing, at, seconds } : null;
    const file = p => p.startsWith("file/") && data.files.some(x => x[0] === p) ? p : no("没有这个文件");
    const next = () => { if (!asking && held.length) { asking = held[0].p; host.ask(asking); } };
    async function go(name, a) {
      switch (name) {
        case "net": { const r = net(app, a); if (nets >= 4) no("同时连的太多"); nets++; try { return await host.net(r); } finally { nets--; } }
        case "location.city": return host.city();
        case "camera.take": return host.camera();
        case "camera.remove": if (!/^photo\/\d+\.jpg$/.test(a.path)) no("没有这张照片"); return host.unphoto(a.path);
        case "files.pick": return (await host.pick(a.kind, a.many === true)).slice(0, 200).map(x => {
          let k = data.files.find(y => y[1] === x.name); if (!k) { if (data.files.length >= 2000) return null;
            const n = data.files.reduce((m, y) => Math.max(m, parseInt(y[0].slice(5))), 0) + 1, ext = (/\.([^.]*)$/.exec(x.name) || ["", ""])[1].replace(/[^A-Za-z0-9]/g, "").slice(0, 6);
            k = [`file/${n}.${ext}`, x.name]; data.files.push(k); host.save("files"); }
          return { path: k[0], name: plain(x.name, 120), size: x.size };
        }).filter(Boolean);
        case "audio.info": { const i = await host.info(file(a.path)); return { title: plain(i.title, 200), artist: plain(i.artist, 200), album: "", seconds: i.seconds, cover: i.cover || "" }; }
        case "audio.play": { tape = file(a.path); try { const r = await host.play(tape, Math.max(0, a.at || 0)); return state(true, r.at, r.seconds); } catch (e) { tape = ""; throw new Error("放不了这个文件"); } }
        case "remind.add": data.reminds = remind.add(data.reminds, { key: plain(a.id, 80), at: Math.trunc(a.at), text: plain(a.text, 60), again: a.repeat }, Date.now()); host.save("reminds"); host.reminds(); return null;
        case "remind.remove": data.reminds = data.reminds.filter(x => x.key !== plain(a.id, 80)); host.save("reminds"); host.reminds(); return null;
      }
      return no("没有这个功能");
    }
    function call(id, name, a) {
      if (open.size >= 32) return tell({ t: "ret", id, ok: false, err: "一下子要做的事太多" });
      open.add(id);
      if (name === "store") {
        const s = { ...data.store, [a.key]: a.text }, size = Object.entries(s).reduce((n, [k, v]) => n + bytes(k) + bytes(v), 0);
        if (size > 5e6 || bytes(a.key) > 200 || Object.keys(s).length > 1000) return done(id, "资料合计不能超过 5 MB");
        data.store = s; return answerWith(id, host.save("store"));
      }
      const p = name.split(".")[0]; if (!wants(p)) return done(id, "没有写要用这个");
      if (ASKED.includes(p)) {
        if (data.grants[p] === false) return done(id, "用户没有允许：" + p);
        if (data.grants[p] === undefined) { held.push({ p, id, name, a }); return next(); }
      }
      answerWith(id, go(name, a));
    }
    function quick(name, a) {
      const t = mono(), audio = wants("audio") && tape;
      if (name === "toast") { if (t - toasted >= 700) { toasted = t; host.toast(plain(a.text, 40)); } else host.log("0.7 秒里只显示一句话，这句没有显示：" + a.text, false); }
      else if (name === "vibrate") { if (t - buzzed >= 300) { buzzed = t; host.buzz(); } }
      else if (name === "island" && wants("island")) host.island(a && typeof a.text === "string" ? { text: plain(a.text, 20), seconds: a.seconds > 0 ? Math.trunc(Math.min(86400, a.seconds)) : 0 } : null);
      else if (name.startsWith("audio.") && audio) { const w = name.slice(6); if (w === "stop") tape = ""; host.sound(w, w === "seek" ? Math.max(0, a.at || 0) : 0); }
    }
    return {
      init: () => tell({ t: "init", app: { id: app.id, permissions: app.permissions, hosts: app.hosts || [] }, store: data.store }),
      hear(line) {
        const t = mono(); if (t - lines[0] > 3000) lines = [t, 0];
        if (++lines[1] > 900) return host.dead("flood");
        const m = JSON.parse(line);
        switch (m.t) {
          case "view": { let v; try { v = view(m); } catch (e) { return host.log("这一页没有显示：" + e.message, true); } now = v; v.parts.forEach(p => p.lost && host.log(p.lost, true)); return host.show(v); }
          case "do": return quick(m.name, m.args || null);
          case "call": return call(m.id, m.name, m.args || {});
          case "exit": return host.exit();
          case "bye": return host.bye();
          case "err": return host.log("出错：" + m.text + (m.at ? "\n" + m.at : ""), true, m.text);
          case "log": return host.log(m.text, false);
        }
      },
      // 人答了权限。undefined 是没答就划走：这次不行，下次再问
      answer(y) {
        const p = asking; if (!p) return; asking = null;
        if (y !== undefined) { data.grants[p] = y; host.save("grants"); }
        for (const h of held.splice(0)) if (h.p !== p) held.push(h); else if (y) answerWith(h.id, go(h.name, h.a)); else done(h.id, "用户没有允许：" + p);
        next();
      },
      // 按了、拨了、填了。这一页上没有的编号不发
      tap(turn, h, v) { if (h && now && now.turn === turn && now.parts.some(p => p.h === h || (p.cells || []).some(c => c.h === h))) tell({ t: "act", turn, h, v: v === undefined ? null : v }); },
      back: () => tell({ t: "back" }), close: () => tell({ t: "close" }), say: s => tell({ t: "say", text: plain(s, 200) }), key: k => tell({ t: "key", key: k }),
      sound: (why, playing, at, seconds) => tell({ t: "sound", why, state: state(playing, at, seconds) }),
      view: () => now, tape: () => tape
    };
  }

  // 在 boot.js 之前跑：把电脑上有、手机上没有的拿掉，写法不同的换成手机的样子。G 是应用看得到的全局
  function strip(G) {
    const ES = "AggregateError Array ArrayBuffer AsyncDisposableStack Atomics BigInt BigInt64Array BigUint64Array Boolean DataView Date DisposableStack Error EvalError FinalizationRegistry Float16Array Float32Array Float64Array Function Infinity Int16Array Int32Array Int8Array Iterator JSON Map Math NaN Number Object Promise Proxy RangeError ReferenceError Reflect RegExp Set SharedArrayBuffer String SuppressedError Symbol SyntaxError TypeError URIError Uint16Array Uint32Array Uint8Array Uint8ClampedArray WeakMap WeakRef WeakSet decodeURI decodeURIComponent encodeURI encodeURIComponent escape eval globalThis isFinite isNaN parseFloat parseInt queueMicrotask undefined unescape __send __mono".split(" ");
    const two = n => String(n).padStart(2, "0"), put = (o, k, value) => Object.defineProperty(o, k, { value, writable: true, configurable: true, enumerable: false });
    const D = Date.prototype, day = d => `${two(d.getMonth() + 1)}/${two(d.getDate())}/${String(d.getFullYear()).padStart(4, "0")}`, hour = d => `${two(d.getHours() % 12 || 12)}:${two(d.getMinutes())}:${two(d.getSeconds())} ${d.getHours() < 12 ? "AM" : "PM"}`;
    const ok = (d, s) => isNaN(d) ? "Invalid Date" : s(d), long = D.toString, clock = D.toTimeString;
    put(D, "toLocaleString", function toLocaleString() { return ok(this, d => day(d) + ", " + hour(d)); });
    put(D, "toLocaleDateString", function toLocaleDateString() { return ok(this, day); });
    put(D, "toLocaleTimeString", function toLocaleTimeString() { return ok(this, hour); });
    put(D, "toString", function toString() { return long.call(this).replace(/ \(.*\)$/, ""); });
    put(D, "toTimeString", function toTimeString() { return clock.call(this).replace(/ \(.*\)$/, ""); });
    put(Number.prototype, "toLocaleString", function toLocaleString() { return String(this); });
    put(String.prototype, "localeCompare", function localeCompare(x) { const a = [...String(this).normalize()], b = [...String(x).normalize()]; for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) return a[i].codePointAt(0) < b[i].codePointAt(0) ? -1 : 1; return Math.sign(a.length - b.length); });
    for (let o = G; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) for (const k of Object.getOwnPropertyNames(o)) if (!ES.includes(k) && k !== "constructor") { try { delete o[k]; } catch (e) {} if (k in G) try { Object.defineProperty(G, k, { value: undefined, configurable: false }); } catch (e) {} }
  }

  Object.assign(root, { NbSystem: { API, PERMS, ASKED, plain, faults, line, lineFaults, realFaults, lineSvg, ownImage, view, net, remind, hears, talk, strip } });
})(typeof module === "object" ? module.exports : self);
