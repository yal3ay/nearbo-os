// 近连 OS 接口草案 0.3 的电脑模拟版：预览页和自动检查都用它。手机上的实现以后会照这份接口做。
(function (root) {
  "use strict";
  const PERMS = ["island", "remind", "net", "camera", "location", "files", "audio"];
  const fail = m => { throw new Error("近连 OS：" + m); };
  const str = (v, n) => typeof v === "string" || typeof v === "number" ? String(v) : fail(n + " 要是文字");
  const fn = (v, n) => v === undefined || typeof v === "function" ? v : fail(n + " 要是函数");
  const num = (v, n) => Number.isFinite(v) ? v : fail(n + " 要是数字");
  const only = (o, keys, n) => { for (const k of Object.keys(o || fail(n + " 缺少参数"))) if (!keys.includes(k)) fail(`${n} 没有 ${k} 这一项`); return o; };

  // host：draw() 重画、say(文字)、log(文字)、load()/save(文字)、net(方法, 网址, 选项)、ask(权限)→布尔、photo()→路径或 null、files(选项)→数组、audio：放声音的那一套
  function make(app, host) {
    const pages = {}, stack = [];
    let every = [], onSay = null, onClose = null, onAudio = null, onKey = null, store = JSON.parse(host.load() || "{}");
    const asked = {};
    const need = async p => {
      if (!(app.permissions || []).includes(p)) { const e = new Error(`app.json 的 permissions 里没有写 ${p}`); host.fail(e); throw e; }
      if (p === "island") return;
      if (asked[p] === undefined) asked[p] = await host.ask(p);
      if (!asked[p]) throw new Error("用户没有允许：" + p);
    };
    const stop = () => { every.forEach(clearInterval); every = []; };
    const node = (is, o) => Object.assign({ is }, o);
    const kids = (v, n) => Array.isArray(v) ? v.filter(Boolean) : fail(n + " 里要放一个数组");
    const net = async (way, url, o = {}) => {
      await need("net");
      const u = new URL(url);
      if (u.protocol !== "https:") fail("只能连 https 网址");
      if (!(app.hosts || []).includes(u.hostname)) { const e = new Error(`app.json 的 hosts 里没有写 ${u.hostname}`); host.fail(e); throw e; }
      return host.net(way, url, only(o, ["headers", "body"], "nb.net"));
    };
    const nb = {
      page(name, f) { pages[str(name, "页面名")] = fn(f, "页面") || fail("页面缺少函数"); },
      start(name) { if (!pages[name]) fail("没有这个页面：" + name); stack.length = 0; stack.push({ name, arg: undefined }); host.draw(); },
      open(name, arg) { if (!pages[name]) fail("没有这个页面：" + name); if (stack.length >= 3) fail("页面最多 3 层"); stop(); stack.push({ name, arg }); host.draw(); },
      back() { stop(); if (stack.length > 1) { stack.pop(); host.draw(); } else host.close(); },
      refresh() { if (stack.length) host.draw(); },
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
        return node("list", { rows: v.map((x, i) => { const r = only(f(x, i), ["title", "note", "image", "onTap"], "list"); return { title: str(r.title, "title"), note: str(r.note === undefined ? "" : r.note, "note"), image: r.image, onTap: fn(r.onTap, "onTap") }; }) });
      },
      card: v => node("card", { body: kids(v, "card") }),
      row: v => node("row", { body: kids(v, "row") }),
      image: o => (only(o, ["src", "height"], "image"), node("image", { src: str(o.src, "src"), height: num(o.height, "height") })),
      bars: v => node("bars", { bars: kids(v, "bars").map(b => ({ label: str(b.label, "label"), value: num(b.value, "value") })) }),
      store: {
        async get(k, d) { return k in store ? JSON.parse(store[k]) : d; },
        async set(k, v) {
          const next = Object.assign({}, store, { [str(k, "名字")]: JSON.stringify(v) }), all = JSON.stringify(next);
          if (all.length > 5e6) fail("资料合计不能超过 5 MB");
          store = next; host.save(all);
        }
      },
      toast(s) { host.say(str(s, "toast")); },
      vibrate() { host.log("震动"); },
      island: {
        show(o) { only(o, ["icon", "text"], "island.show"); need("island").catch(() => {}); host.island({ text: str(o.text, "text") }); },
        timer(o) { only(o, ["text", "seconds"], "island.timer"); need("island").catch(() => {}); host.island({ text: str(o.text, "text"), until: Date.now() + num(o.seconds, "seconds") * 1000 }); },
        hide() { host.island(null); }
      },
      remind: {
        async add(o) {
          only(o, ["id", "at", "text", "repeat"], "remind.add"); str(o.id, "id"); num(o.at, "at"); str(o.text, "text");
          if (!["none", "day", "week", undefined].includes(o.repeat)) fail("repeat 只能是 none、day、week");
          await need("remind"); host.log(`设好提醒：${new Date(o.at).toLocaleString()} ${o.text}${o.repeat && o.repeat !== "none" ? "（重复）" : ""}`);
        },
        async remove(id) { await need("remind"); host.log("取消提醒：" + str(id, "id")); }
      },
      net: { get: (u, o) => net("GET", u, o), post: (u, o) => net("POST", u, o) },
      camera: { async take() { await need("camera"); return host.photo(); }, async remove() { host.log("删除照片"); } },
      location: { async city() { await need("location"); return { name: "北京", lat: 39.9, lon: 116.4 }; } },
      files: { async pick(o = {}) {
        only(o, ["kind", "many"], "files.pick"); if (!["audio", "image", "any", undefined].includes(o.kind)) fail("kind 只能是 audio、image、any");
        await need("files"); return host.files(o);
      } },
      audio: {
        async info(p) { await need("audio"); return host.audio.info(str(p, "path")); },
        async play(p, o = {}) { only(o, ["at"], "audio.play"); await need("audio"); return host.audio.play(str(p, "path"), num(o.at || 0, "at")); },
        pause() { host.audio.pause(); }, resume() { host.audio.resume(); }, stop() { host.audio.stop(); }, seek(s) { host.audio.seek(num(s, "秒")); },
        state: () => host.audio.state(),
        onChange(f) { onAudio = fn(f, "onChange"); }, onKey(f) { onKey = fn(f, "onKey"); }
      },
      every(s, f) { if (num(s, "秒数") < 1) fail("最快 1 秒一次"); const t = setInterval(f, s * 1000); every.push(t); return () => clearInterval(t); },
      onSay(f) { onSay = fn(f, "onSay"); },
      onClose(f) { onClose = fn(f, "onClose"); }
    };
    // 给预览页和检查用的，App 看不到
    const inside = {
      pages: () => Object.keys(pages), depth: () => stack.length,
      view() {
        const t = stack[stack.length - 1]; if (!t) return null;
        const v = only(pages[t.name](t.arg), ["title", "body"], "页面");
        return { title: str(v.title, "title"), body: kids(v.body, "body") };
      },
      hear(s) { if (onSay) onSay(s); else host.log("App 没有写 onSay"); },
      sound(why) { if (onAudio) return onAudio(why); }, key(k) { if (onKey) return onKey(k); },
      async close() { stop(); host.audio.stop(); if (onClose) await onClose(); },
      stop
    };
    return { nb, inside };
  }
  root.NbMock = { make, PERMS };
})(typeof module === "object" ? module.exports : window);
