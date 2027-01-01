// 做图标的页面：把两种图标放在自带的中间看，存成手机要的样子
"use strict";
const S = NbSystem, $ = id => document.getElementById(id), OWN = [
  ["电话",{"ink":"M6 12Q6 7 13 5L17 13L13 17Q16 22 21 25L25 21L33 25Q31 32 26 32Q19 32 12 25Q6 19 6 12Z","warm":"M23 6Q31 7 32 15"}],
  ["短信",{"ink":"M11 29L6 32L7.5 25C2 16 7 6 19 6C27 6 33 11 33 18C33 26 26 32 16 30L11 29M13 18H20","dot":"M23.3 18a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0"}],
  ["相机",{"ink":"M5 15Q5 11 9 11H12L15 7H23L26 11H29Q33 11 33 15V26Q33 31 28 31H10Q5 31 5 26ZM12.6 20.5a6.4 6.4 0 1 0 12.8 0a6.4 6.4 0 1 0 -12.8 0","dot":"M26.95 15.6a1.55 1.55 0 1 0 3.1 0a1.55 1.55 0 1 0 -3.1 0"}],
  ["相册",{"ink":"M13 6h12q7 0 7 7v12q0 7 -7 7h-12q-7 0 -7 -7v-12q0 -7 7 -7ZM6 24L13 17L21 25L26 20L32 26","dot":"M19.9 13.5a3.1 3.1 0 1 0 6.2 0a3.1 3.1 0 1 0 -6.2 0"}],
  ["音乐",{"ink":"M5.5 17V22M12.3 10V28M25.7 13V25M32.5 17V21","warm":"M19 5V33"}],
  ["时钟",{"ink":"M5.4 19a13.6 13.6 0 1 0 27.2 0a13.6 13.6 0 1 0 -27.2 0M19 10V19L25 22","dot":"M16.65 19a2.35 2.35 0 1 0 4.7 0a2.35 2.35 0 1 0 -4.7 0"}],
  ["门禁卡",{"ink":"M8.5 9h21q4 0 4 4v12q0 4 -4 4h-21q-4 0 -4 -4v-12q0 -4 4 -4ZM10 23H15M22 14Q26 19 22 24","warm":"M27 13Q32 19 27 25"}],
  ["设置",{"ink":"M6 12H17M28 12H32M6 26H10M21 26H32M18.4 12a4.1 4.1 0 1 0 8.2 0a4.1 4.1 0 1 0 -8.2 0","warm":"M11.4 26a4.1 4.1 0 1 0 8.2 0a4.1 4.1 0 1 0 -8.2 0"}]
];
let name = "我的应用", pic = null, shot = null;
const row = (k, label, mine) => { const d = document.createElement("div"), f = document.createElement("i"); if (mine) d.className = "mine"; typeof k === "string" ? f.innerHTML = k : k && f.append(k); d.append(f, label); return d; };
const image = src => { const i = new Image(); i.src = src; i.alt = ""; return i; };
const say = (e, v, ok) => { e.replaceChildren(...(v.length ? v : [ok]).map(s => Object.assign(document.createElement("div"), { textContent: s.replace(/^.{4}：/, ""), className: v.length ? "bad" : "good" }))); };
const mine = () => { const v = {}; for (const k of ["ink", "warm", "dot"]) { const t = $(k).value.trim(); if (t) v[k] = t; } return v; };
function draw() {
  const v = mine(), ok = S.line(v);
  for (const on of ["dark", "light"]) $("line-" + on).replaceChildren(...OWN.flatMap(([n, l], i) => i === 2 ? [row(S.lineSvg(v, name, on), name, true), row(S.lineSvg(l, n, on), n)] : [row(S.lineSvg(l, n, on), n)]));
  for (const on of ["dark", "light"]) $("real-" + on).replaceChildren(row(image("../icons/water.svg"), "喝水提醒"), row(pic && image(pic), name, true), row(image("../icons/player.svg"), "小播放器"));
  say($("line-say"), v.ink ? S.lineFaults(v) : ["线条图标：先写主线"], "可以，大小、位置、疏密都对");
  $("json").textContent = ok ? '"line": ' + JSON.stringify(v, null, 2) : "写对了，这里会出来要放进 app.json 的那一段";
  keep(v);
}
// 刷新了还在；双击打开时浏览器可能不给存，那就算了
function keep(v) { try { localStorage.setItem("line", JSON.stringify([name, v])); } catch (e) {} }
async function load(f) {
  const url = URL.createObjectURL(f), i = image(url);
  try { await i.decode(); } catch (e) { return say($("real-say"), ["拟物图标：这张图打不开"]); }
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d", { willReadFrequently: true }), z = Math.min(512 / (i.naturalWidth || 512), 512 / (i.naturalHeight || 512)), w = (i.naturalWidth || 512) * z, h = (i.naturalHeight || 512) * z;
  g.imageSmoothingQuality = "high"; g.drawImage(i, (512 - w) / 2, (512 - h) / 2, w, h); const bad = S.realFaults(g.getImageData(0, 0, 512, 512).data, 512, 512);
  shot = await new Promise(r => c.toBlob(r, "image/png")); if (shot.size > 300 * 1024) bad.push("拟物图标：超过 300 KB，画得简单一点");
  pic = URL.createObjectURL(shot); URL.revokeObjectURL(url); say($("real-say"), bad, "大小、位置、背景都对。像不像真东西，跟上下两个比一比"); $("save").disabled = false; draw();
}
for (const k of ["ink", "warm", "dot"]) $(k).oninput = draw;
$("name").oninput = () => { name = $("name").value.trim().slice(0, 12) || "我的应用"; draw(); };
$("pick").onclick = () => $("file").click(); $("file").onchange = () => $("file").files[0] && load($("file").files[0]);
document.ondragover = e => e.preventDefault(); document.ondrop = e => { e.preventDefault(); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); };
$("save").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(shot); a.download = "icon.png"; a.click(); };
$("copy").onclick = () => navigator.clipboard.writeText($("json").textContent);
try { const [n, v] = JSON.parse(localStorage.getItem("line")); name = n; $("name").value = n === "我的应用" ? "" : n; for (const k in v) $(k).value = v[k]; } catch (e) {}
draw();
