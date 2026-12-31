// 所有跟系统打交道的都在这里，接口以后变了只改这一段
const sys = {
  load: () => nb.store.get("player", null),
  save: v => nb.store.set("player", v),
  tip: s => nb.toast(s),
  pick: () => nb.files.pick({ kind: "audio", many: true }),
  info: p => nb.audio.info(p),
  play: (p, at) => nb.audio.play(p, { at }),
  pause: () => nb.audio.pause(),
  resume: () => nb.audio.resume(),
  stop: () => nb.audio.stop(),
  seek: s => nb.audio.seek(s),
  now: () => nb.audio.state()
};
const T = {
  name: "小播放器", add: "添加歌曲", empty: "还没有歌，先添加几首", play: "播放", pause: "暂停", next: "下一首", prev: "上一首",
  order: "播放顺序", orders: ["顺序播放", "单曲循环", "随机播放"], at: "进度", cannot: "放不了这一首", noPick: "没有添加", remove: "从列表拿掉", notSaved: "没存成"
};
let s = { songs: [], cur: -1, order: 0 };
let bad = 0; // 连着几首放不了，免得一直往下跳

const clock = n => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;
const save = () => sys.save(s).catch(() => sys.tip(T.notSaved));

async function add() {
  try {
    for (const f of await sys.pick()) {
      if (s.songs.length >= 200) break;
      if (s.songs.some(x => x.path === f.path)) continue;
      const i = await sys.info(f.path).catch(() => null);
      if (i) s.songs.push({ path: f.path, title: i.title || f.name, artist: i.artist, seconds: i.seconds });
      else sys.tip(T.cannot);
    }
  } catch (e) { sys.tip(T.noPick); }
  nb.refresh();
  await save();
}

async function play(i) {
  if (!s.songs[i]) return;
  s.cur = i;
  try { await sys.play(s.songs[i].path, 0); bad = 0; } catch (e) { bad++; sys.tip(T.cannot); }
  nb.refresh();
  await save();
}

// 往前或往后换一首。放完了自动换时，单曲循环就再放一遍
function step(by, ended) {
  const n = s.songs.length;
  if (!n) return;
  if (ended && s.order === 1) return play(s.cur);
  if (s.order === 2 && n > 1) return play((s.cur + 1 + Math.floor(Math.random() * (n - 1))) % n);
  if (ended && s.cur + by >= n) { sys.stop(); return nb.refresh(); }
  return play((s.cur + by + n) % n);
}

function toggle() {
  const t = sys.now();
  if (t.playing) sys.pause(); else if (t.path) sys.resume(); else return play(Math.max(0, s.cur));
  nb.refresh();
}

nb.page("home", () => ({
  title: T.name,
  body: [
    s.songs[s.cur] && nb.card([nb.text(s.songs[s.cur].title), nb.button({ text: sys.now().playing ? T.pause : T.play, main: true, onTap: toggle })]),
    s.songs.length === 0 && nb.note(T.empty),
    nb.list(s.songs, (x, i) => ({ title: x.title, note: [x.artist, clock(x.seconds)].filter(Boolean).join(" · "), onTap: async () => { await play(i); nb.open("song"); tick(); } })),
    nb.button({ text: T.add, onTap: add })
  ]
}));

// 页面开着时每秒更新一次进度
function tick() { nb.every(1, () => { if (sys.now().playing) nb.refresh(); }); }

nb.page("song", () => {
  const x = s.songs[s.cur], t = sys.now();
  if (!x) return { title: T.name, body: [nb.note(T.empty)] };
  return {
    title: x.title,
    body: [
      nb.note(x.artist || " "),
      nb.big(`${clock(t.at)} / ${clock(x.seconds)}`),
      nb.slider({ label: T.at, value: Math.min(Math.floor(t.at), x.seconds), min: 0, max: Math.max(1, x.seconds), onChange: v => { sys.seek(v); nb.refresh(); } }),
      nb.button({ text: t.playing ? T.pause : T.play, main: true, onTap: toggle }),
      nb.row([nb.button({ text: T.prev, onTap: () => step(-1) }), nb.button({ text: T.next, onTap: () => step(1) })]),
      nb.choose({ label: T.order, options: T.orders, index: s.order, onChange: i => { s.order = i; nb.refresh(); return save(); } }),
      nb.button({ text: T.remove, onTap: () => { sys.stop(); s.songs.splice(s.cur, 1); s.cur = -1; nb.back(); return save(); } })
    ]
  };
});

nb.audio.onChange(why => {
  if (why === "end") return step(1, true);
  if (why === "error" && ++bad < 3) { sys.tip(T.cannot); return step(1); }
  nb.refresh();
});
nb.audio.onKey(k => step(k === "next" ? 1 : -1));
nb.onSay(t => { if (t.includes("下一首")) return step(1); });

sys.load().then(v => { if (v) s = v; }).catch(() => {}).then(() => nb.start("home"));
