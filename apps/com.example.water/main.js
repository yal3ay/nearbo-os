// 所有跟系统打交道的都在这里，接口以后变了只改这一段
const sys = {
  load: () => nb.store.get("water", null),
  save: v => nb.store.set("water", v),
  tip: s => nb.toast(s),
  buzz: () => nb.vibrate(),
  remind: (id, at, text) => nb.remind.add({ id, at, text, repeat: "day" }),
  forget: id => nb.remind.remove(id)
};
const T = {
  name: "喝水提醒", goal: "每天的目标", drink: "喝了一杯", undo: "少记一杯", done: "今天喝够了",
  remind: "每两小时提醒", remindText: "该喝水了", noRemind: "没有允许提醒", week: "这几天", notSaved: "没存成，再试一次", cup: "杯"
};
const HOURS = [9, 11, 13, 15, 17, 19, 21];
let s = { goal: 8, remind: false, days: {} };

const key = (back = 0) => { const d = new Date(); d.setDate(d.getDate() - back); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const cups = (back = 0) => s.days[key(back)] || 0;

async function save() { try { await sys.save(s); } catch (e) { sys.tip(T.notSaved); } }

async function add(n) {
  s.days[key()] = Math.max(0, cups() + n);
  // 只留 30 天
  const keep = new Set(Array.from({ length: 30 }, (_, i) => key(i)));
  for (const k of Object.keys(s.days)) if (!keep.has(k)) delete s.days[k];
  if (n > 0) { sys.buzz(); sys.tip(cups() >= s.goal ? T.done : `${cups()} / ${s.goal} ${T.cup}`); }
  nb.refresh();
  await save();
}

async function setRemind(on) {
  try {
    for (const h of HOURS) {
      if (!on) { await sys.forget("h" + h); continue; }
      const d = new Date(); d.setHours(h, 0, 0, 0);
      if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
      await sys.remind("h" + h, d.getTime(), T.remindText);
    }
    s.remind = on;
    await save();
  } catch (e) { sys.tip(T.noRemind); }
  nb.refresh();
}

nb.page("home", () => ({
  title: T.name,
  body: [
    nb.big(`${cups()} / ${s.goal} ${T.cup}`),
    nb.button({ text: T.drink, main: true, onTap: () => add(1) }),
    cups() > 0 && nb.button({ text: T.undo, onTap: () => add(-1) }),
    nb.slider({ label: T.goal, value: s.goal, min: 1, max: 20, onChange: v => { s.goal = v; nb.refresh(); return save(); } }),
    nb.switch({ label: T.remind, on: s.remind, onChange: setRemind }),
    nb.card([nb.note(T.week), nb.bars([6, 5, 4, 3, 2, 1, 0].map(i => ({ label: key(i).split("-")[2], value: cups(i) })))])
  ]
}));

nb.onSay(t => { if (t.includes("少记")) return cups() > 0 ? add(-1) : undefined; if (t.includes("喝了")) return add(1); });

sys.load().then(v => { if (v) s = v; }).catch(() => {}).then(() => nb.start("home"));
