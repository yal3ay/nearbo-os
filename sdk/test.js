// node sdk/test.js：模拟手机的规矩和真手机的一样不一样。例子照 nb-ui/src/apps 里的测试
const A = require("assert"), vm = require("vm"), S = require("./system.js").NbSystem, { NbBoot } = require("./boot.js");
const app = o => ({ id: "com.a.b", name: "甲", version: "1.2.3", api: "0.3", author: "乙", say: ["打开甲"], permissions: ["net"], hosts: ["a.com"], ...o });
A.deepEqual(S.faults(app(), "com.a.b"), []);
for (const o of [{ id: "../x" }, { id: "com.a" }, { id: "com.A.b" }, { id: "com.a./b" }, { name: "" }, { name: "一二三四五六七八九十一二三" }, { name: "甲\u202e乙" }, { version: "1.2" }, { version: "1.2.x" }, { version: "1.2.+3" }, { api: "9" }, { permissions: ["root"] }, { permissions: [] }, { permissions: [1] }, { hosts: ["*"] }, { hosts: ["192.168.1.1"] }, { hosts: ["a.com:80"] }, { hosts: ["A.com"] }, { hosts: [] }, { extra: 1 }]) A(S.faults(app(o)).length, JSON.stringify(o));
for (const s of ["../x.png", "img/../../x.png", "/etc/x.png", "img//x.png", "img/.x.png", "main.js", "app.json", "img/x.svg", "img/x.webp", "x.png", "img/a\0.png"]) A(!S.ownImage(s), s);
A(S.ownImage("icon.png") && S.ownImage("img/x/y.png"));
// 一页
const page = body => S.view({ turn: 1, depth: 1, title: "题\n目", body });
const v = page([{ is: "big", text: "5 / 8" }, { is: "card", body: [{ is: "note", text: "这几天" }, { is: "card", body: [{ is: "bars", bars: [{ label: "1", value: 3 }, { label: "2", value: -3 }] }] }, { is: "row", body: [{ is: "button", text: "上", h: 4 }, { is: "button", text: "下", h: 5 }] }] }, { is: "list", rows: [{ title: "一", h: 6 }] }]);
A.equal(v.title, "题目"); A.deepEqual(v.parts.map(p => [p.kind, p.spot || 0]), [["big", 0], ["note", 2], ["bars", 3], ["row", 4], ["item", 1]]); A.equal(v.parts[2].bars[1].value, 0);
for (const b of [[{ x: 1 }], [{ is: "html", text: "x" }], [null], [{ is: "row", body: [{ is: "input", label: "x" }] }], [{ is: "image" }]]) A.throws(() => page(b), JSON.stringify(b));
const w = page([{ is: "slider", label: "x", value: 1e300, min: 5, max: 5 }, { is: "choose", label: "x", options: [], index: 9 }, { is: "text", text: "字".repeat(9000) }, { is: "button", text: "\u202e倒" }]).parts;
A(w[0].max > w[0].min && w[0].num <= w[0].max && w[1].index === 0 && [...w[2].text].length === 4000 && w[3].text === "倒"); A.equal(page(Array(5000).fill({ is: "text", text: "x" })).parts.length, 400);
// 上网、提醒、说话
const net = (url, o) => S.net(app(), { way: "GET", url, headers: {}, ...o });
A.equal(net("https://A.com?x=1#k").url, "https://a.com/?x=1");
for (const u of ["https://evil.com/", "http://a.com/", "https://a.com@evil.com/", "https://a.com.evil.com/", "https://a.com\\@evil.com/", "https://a.com:81/", "https://a.com/中"]) A.throws(() => net(u), u);
for (const h of [{ Host: "x" }, { Cookie: "x" }, { "X-Nb-Hosts": "x" }, { a: "x\ny" }, { "a b": "x" }]) A.throws(() => net("https://a.com/", { headers: h }));
const now = 1.8e12, day = 86400000, r = (key, at, again = "none") => ({ key, at, text: "喝水", again });
let m = S.remind.add(S.remind.add(S.remind.add([], r("a", now + 1000), now), r("b", now + 2000, "day"), now), r("a", now + 3000), now);
A.equal(m.length, 2); A.throws(() => S.remind.add(m, r("c", now - 1), now)); A.throws(() => S.remind.add(m, r("c", now + 999 * day), now));
let f = S.remind.fire(m, now + 2500); A.deepEqual(f.hit.map(x => x.key), ["b"]); A.equal(f.left.find(x => x.key === "b").at, now + 2000 + day);
f = S.remind.fire(f.left, now + 3 * day + 5e6); A.equal(f.hit.length, 0); A.deepEqual(f.left.map(x => x.at), [now + 2000 + 4 * day]);
const water = [{ name: "喝水提醒", say: ["我喝了一杯水"] }]; A(S.hears(water, "我喝了一杯水。").own && !S.hears(water, "打开 喝水提醒").own && !S.hears(water, "我喝了") && !S.hears(water, ""));
// 电脑上有、手机上没有的拿掉；写法照手机的引擎（QuickJS，实测）
const G = vm.createContext({ __send() {}, fetch() {}, setTimeout() {}, process }); vm.runInContext(`(${S.strip})(globalThis);(${NbBoot})(globalThis)`, G);
A.equal(vm.runInContext(`["fetch", "setTimeout", "process", "Intl", "WebAssembly", "eval", "Function", "__send"].filter(k => typeof globalThis[k] !== "undefined").join()`, G), "");
A.equal(vm.runInContext(`const d = new Date(2027, 0, 2, 15, 4, 5); [d.toLocaleString(), d.toLocaleDateString("zh-CN"), d.toLocaleTimeString(), (1234567.891).toLocaleString(), ["乙", "甲", "a", "B"].sort((a, b) => a.localeCompare(b)).join()].join("|")`, G), "01/02/2027, 03:04:05 PM|01/02/2027|03:04:05 PM|1234567.891|B,a,乙,甲");
console.log("模拟手机的规矩：全部通过");
