# 写给 AI 的说明书（接口草案 0.2）

你要帮我把一个 App 做成能在“近连 OS”（英文名 Nearbo OS）手机系统上运行的版本。请完整读完下面的说明再动手。

【我的 App】
（在这里写：App 叫什么、做什么用、主要有哪几个功能。有现成的源码、网页或这个 App 自己的截图就一起给 AI。）
如果这里没有写，先问我是什么 App，不要从截图去猜。

【先知道这些】
1. 近连 OS 是一个自己做的手机系统，底子是 Linux，不是安卓，也不是 iOS。安卓安装包（APK）装不上，安卓、iOS、React Native、Flutter 的界面代码都不能用，只能把功能和逻辑搬过来重写。
2. 接口是草案 0.2，手机上还没有正式的运行环境，以后可能会改。所以：所有调用系统的代码必须集中在 main.js 最上面的 `sys` 对象里，别处不准直接调用系统接口。
3. 系统自己已经有这些，不用做，也不能替换：桌面、锁屏、电话、短信、相机、相册、音乐、时钟和闹钟、日历、天气、热点、浏览器、设置。看到带大时钟、八个图标和右边一排字母的截图，那是系统桌面，不是要做的 App。
4. 下面没有写到的功能就当作没有。需要的话列在最后的清单里告诉我，不要自己编接口。

【手机】
Sony XZ1 Compact，竖屏，界面按 360×640 设计（实际屏幕 720×1280），内存 4 GB，处理器是 2017 年的。只有触摸，没有鼠标和悬停。

【交付】
在这个仓库里新建文件夹 `apps/应用编号/`，里面放：
- app.json：说明文件
- main.js：全部代码，一个文件，标准 JavaScript（ES2020），不用任何第三方库，不需要编译，不超过 300 KB
- icon.png：512×512，不要自己切圆角
- img/：其他图片，可以没有，合计不超过 1 MB
样板在 `apps/com.example.water/`，照它的写法来。

app.json 例子：
{
  "id": "com.example.water",
  "name": "喝水提醒",
  "version": "1.0.0",
  "author": "你的名字或网名",
  "api": "0.2",
  "say": ["打开喝水提醒", "我喝了一杯水"],
  "permissions": ["island", "remind"]
}
permissions 只能从这些里选，用不到的不要写：island（灵动岛）、remind（定时提醒）、net（联网）、camera（拍照）、location（城市位置）。
用 net 时还要加 "hosts": ["api.example.com"]，只能连这里写明的网站。

【运行环境】
这不是浏览器：没有 window、document、DOM、CSS、fetch、localStorage、npm，也没有 Node 的模块。只有标准 JavaScript 加一个全局对象 `nb`。

界面不能自己画，用系统的零件拼。写法是一个函数返回零件列表，数据变了就调用 nb.refresh()，系统会重新调用这个函数：

nb.page("home", () => ({
  title: "喝水提醒",
  body: [
    nb.big("5 / 8 杯"),
    nb.slider({ label: "今天的目标", value: 8, min: 1, max: 20, onChange: v => setGoal(v) }),
    nb.button({ text: "喝了一杯", main: true, onTap: addCup }),
    nb.list(items, i => ({ title: i.time, note: i.amount, onTap: () => nb.open("detail", { id: i.id }) }))
  ]
}))
nb.start("home")

零件：
- nb.text(文字)　nb.big(大字)　nb.note(灰色小字)
- nb.button({ text, main, onTap })
- nb.switch({ label, on, onChange })
- nb.slider({ label, value, min, max, onChange })
- nb.input({ label, value, hint, onDone })
- nb.choose({ label, options: [文字], index, onChange })
- nb.list(数组, 每项 => ({ title, note, image, onTap }))
- nb.card([零件])　nb.row([零件])
- nb.image({ src, height })
- nb.bars([{ label, value }])（柱状图）

页面：nb.open(页面名, 参数)、nb.back()、nb.refresh()。要用参数时，页面函数的第一个参数就是它。

系统功能（带 await 的是异步，会失败，必须处理失败）：
- await nb.store.get(名字, 默认值)、await nb.store.set(名字, 值)：存资料，只能存能转成 JSON 的，合计不超过 5 MB
- nb.toast(一句短话)
- nb.vibrate()
- nb.island.show({ icon, text })、nb.island.timer({ text, seconds })、nb.island.hide()
- await nb.remind.add({ id, at: 毫秒时间, text, repeat: "none" 或 "day" 或 "week" })、await nb.remind.remove(id)：到点由系统出声并在灵动岛提醒，App 没开也会提醒，但不会运行 App 的代码
- await nb.net.get(网址, { headers })、await nb.net.post(网址, { headers, body })：返回 { status, text }，10 秒超时
- await nb.camera.take()：返回图片路径，用户不拍就返回 null。图片存在这个 App 自己的文件夹里，重启后还在；await nb.camera.remove(路径) 删除
- nb.every(秒数, () => { ... })：页面开着时定时执行，最快 1 秒一次；离开页面就停。返回一个函数，调用它就停止
- await nb.location.city()：返回 { name, lat, lon }，只精确到城市
- nb.onSay((原话) => { ... })：用户说了 app.json 里 say 的句子时调用
- nb.onClose(() => { ... })：App 要被关掉时调用，最多给 0.5 秒

【规矩】
1. 省内存：目标不超过 20 MB。长列表一次最多给 200 项。不要一次读进很多图片。
2. 要流畅：主线程里一次计算不超过 8 毫秒，多的分几次做。不要写动画，动画和滑动由系统负责。
3. 用完就走：用户把 App 关掉就是真的退出，没有后台。到点要提醒就用 nb.remind，不要用计时器一直等。数据一变就马上存。
4. 灵动岛只放正在进行的事，比如计时、播放、进度。结束了马上 hide()。不能拿来发广告或通知。
5. 简单：一页只做一件事，层数不超过 3 层。不要关闭按钮和返回按钮，从屏幕侧边往里滑是返回，从底部往上滑是回桌面。
6. 颜色、字体、圆角都由系统决定，不要自己指定，深色和浅色由系统换。
7. 尽量让主要功能一句话就能完成，写进 say。
8. 隐私：不收集用户资料，不放广告和统计代码。代码里不能写密钥或密码。不能打电话、发短信、读短信和通讯录。
9. 图标、图片、文字必须是自己的，或者有许可可以用的，写明来源。
10. 界面默认简体中文。文字集中放在一个对象里，方便以后翻译。

【在电脑上试】
仓库里有现成的预览页和检查程序，不用自己写，只要装了 Node.js 18 以上：
- `node tools/serve.js`，然后用浏览器打开它印出来的网址
- `node tools/check.js 应用编号`，要全部通过

【做的顺序】
1. 先告诉我：这个 App 哪些功能能做、哪些现在做不了、哪些要改，等我同意再写。
2. 写代码，在预览页里把每个功能都试一遍，包括没有资料、没有网络、拒绝权限、拍照取消这几种情况，再跑检查程序。
3. 开一个 Pull Request，按模板写清楚：做什么用、每一页的截图、用了哪些权限和为什么、还缺哪些系统接口、哪些没有试过。没有在真手机上试过，就直接说没有试过。
4. 只改自己的 `apps/应用编号/`，不要改仓库里别的文件。接口不够用就开 Issue，不要自己编。
