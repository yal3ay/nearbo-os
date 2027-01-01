# 写给 AI 的说明书（接口草案 0.3）

用户多半只给了你这个仓库的网址和一句话，其余的都在这里。用户可能不懂编程，跟他说话不要用术语。先看他是哪一种：

- **只有想法**：先问清楚三件事（做什么用、最重要的一两个功能、要不要存资料），再按下面“做的顺序”做。
- **已经有做好的 App，要搬过来**：先向他要源码。拿不到源码就要功能清单和每一页的截图，按“搬过来”那一章做。

如果你打不开 GitHub，请用户把这份 AI.md、`sdk/boot.js` 和 `apps/com.example.player/main.js` 下载下来发给你，不要凭记忆猜接口。

你要帮我把一个 App 做成能在“近连 OS”（英文名 Nearbo OS）手机系统上运行的版本。请完整读完下面的说明再动手。

【我的 App】
（在这里写：App 叫什么、做什么用、主要有哪几个功能。有现成的源码、网页或这个 App 自己的截图就一起给 AI。）
如果这里没有写，先问我是什么 App，不要从截图去猜。

【先知道这些】
1. 近连 OS 是一个自己做的手机系统，底子是 Linux，不是安卓，也不是 iOS。安卓安装包（APK）装不上，安卓、iOS、React Native、Flutter 的界面代码都不能用，只能把功能和逻辑搬过来重写。
2. 接口是草案 0.3，以后可能会改。所以：所有调用系统的代码必须集中在 main.js 最上面的 `sys` 对象里，别处不准直接调用系统接口。
3. 桌面、锁屏、电话、短信、热点、设置是系统的，不能替换。相机、相册、音乐、闹钟、日历、天气、浏览器系统也有，但可以做自己的版本，要有自己的特点。看到带大时钟、八个图标和右边一排字母的截图，那是系统桌面，不是要做的 App。
4. 下面没有写到的功能就当作没有。需要的话列在最后的清单里告诉我，不要自己编接口。

【手机】
Sony XZ1 Compact，竖屏，界面按 360×640 设计（实际屏幕 720×1280），内存 4 GB，处理器是 2017 年的。只有触摸，没有鼠标和悬停。

【交付】
在这个仓库里新建文件夹 `apps/应用编号/`，里面放：
- app.json：说明文件
- main.js：全部代码，一个文件，标准 JavaScript（ES2020），不用任何第三方库，不需要编译，不超过 300 KB
- icon.png：拟物图标，512×512，背景透明（见“图标”那一章，**线条图标写在 app.json 里，两种都要有**）
- img/：其他图片，可以没有，只收 png 和 jpg（不收 webp、gif、svg），文件名只用英文、数字、`-` 和 `_`，合计不超过 1 MB
样板有两个：`apps/com.example.water/`（记录和提醒）、`apps/com.example.player/`（选文件和放音乐），照它们的写法来。

app.json 例子：
{
  "id": "com.example.water",
  "name": "喝水提醒",
  "version": "1.0.0",
  "author": "你的名字或网名",
  "api": "0.3",
  "say": ["打开喝水提醒", "我喝了一杯水"],
  "permissions": ["island", "remind"],
  "line": {
    "ink": "M8.5 6H29.5L27 28.5Q26.6 32 23 32H15Q11.4 32 11 28.5Z",
    "warm": "M10.2 18.5Q14.6 15 19 18.5Q23.4 22 27.8 18.5"
  }
}
name 最多 12 个字；say 最多 8 句，每句最多 30 个字，用户要说得一模一样才认得，“打开加名字”不写也认得。
permissions 只能从这些里选，用不到的不要写：island（灵动岛）、remind（定时提醒）、net（联网）、camera（拍照）、location（城市位置）、files（让用户选文件）、audio（放声音）。
用 net 时还要加 "hosts": ["api.example.com"]，只能连这里写明的网站。

line 是线条图标，见下一章。

【图标：两种都要给】
手机的桌面图标有两种风格，用的人在设置里自己换，所有图标一起变。你的图标在两种风格里都要像是系统自带的，不能只做一张彩色方块。完整的规矩和模板在 `icons/README.md`，要点：

**线条**（默认的那种）：写在 app.json 的 `line` 里，不是图片。
- 格子 38×38，写法和 SVG 的 `d` 一样，只认 M L H V C Q A Z（大小写都行），每样最多 800 个字。
- `ink` 主线，一定要有；`warm` 暖色的线；`dot` 暖色的实心。warm 和 dot 至少有一个，只点一处，点在这东西最有意思的地方（电话的声波、时钟的轴心）。
- 粗细和颜色由系统定：主线粗 2.35，深壁纸上是暖白配杏色，浅壁纸上是墨黑配橙色。写了颜色也没用。
- 所有的点都在 4 到 34 之间，长的一边 22 到 30 格，摆在正中间。转角用圆角，两条线之间至少空 2 格，一共 3 到 6 笔。
- 画一样具体的东西的轮廓，不要写字，不要外面套圆圈或方框。

**拟物**：就是 `icon.png`，512×512，背景透明的 PNG。
- 画一样真的东西，从正面看：一杯水、一盘磁带、一本书。有材质、有厚度，光从正上方来，底下有一点影子。
- 要么是东西自己的形状，长的一边占满画面；要么是白色圆底，东西放在中间。不要彩色方块、渐变底加白色剪影，那是别的系统的样子。
- 先写成 SVG（从 `icons/disc.svg` 或 `icons/body.svg` 改起，样板是 `icons/water.svg`、`icons/player.svg`），再用 `sdk/icon.html` 存成 icon.png。你能运行程序的话，自己转成 PNG 也行。
- 两种图标画的是同一样东西，让人认得出是同一个 App。

做好以后打开 `sdk/icon.html`，把它放在自带的图标中间看，缩到 38 格还认得出来才算好。别的 App 和公司的标志、别的系统的图标都不能拿来用。

【运行环境】
这不是浏览器：没有 window、document、DOM、CSS、fetch、localStorage、npm，也没有 Node 的模块。只有标准 JavaScript 加一个全局对象 `nb`。
也没有 setTimeout、setInterval 和 Intl。toLocaleString 不分语言，日期固定是“01/02/2027, 03:04:05 PM”这种，所以日期和数字要自己拼；localeCompare 不按拼音排。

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
- nb.card([零件])　nb.row([零件])（一排最多 4 个，只能放 text、big、note、button、image）
- nb.image({ src, height })
- nb.bars([{ label, value }])（柱状图）

页面：nb.open(页面名, 参数)、nb.back()、nb.refresh()。要用参数时，页面函数的第一个参数就是它。

字太长会被截掉：标题 30 个字，按钮 30，大字 60，标签 40，列表一项 80、小字 120，toast 40，灵动岛 20，提醒 60。柱状图最多 31 根，标签 6 个字。

系统功能（带 await 的是异步，会失败，必须处理失败）：
- await nb.store.get(名字, 默认值)、await nb.store.set(名字, 值)：存资料，只能存能转成 JSON 的，合计不超过 5 MB
- nb.toast(一句短话)：0.7 秒里只显示一句，多的不显示
- nb.vibrate()
- nb.island.show({ icon, text })、nb.island.timer({ text, seconds })、nb.island.hide()：App 自己的页面开着时不显示，回到桌面才看得到
- await nb.remind.add({ id, at: 毫秒时间, text, repeat: "none" 或 "day" 或 "week" })、await nb.remind.remove(id)：到点由系统出声并在灵动岛提醒，App 没开也会提醒，但不会运行 App 的代码。最多 50 条，时间不能是过去的，也不能超过一年
- await nb.net.get(网址, { headers })、await nb.net.post(网址, { headers, body })：返回 { status, text }，10 秒超时，同时最多 4 个，回来的最多 4 MB。网址里的中文要先用 encodeURIComponent 转
- await nb.camera.take()：返回图片路径，用户不拍就返回 null。图片存在这个 App 自己的文件夹里，重启后还在；await nb.camera.remove(路径) 删除
- await nb.files.pick({ kind: "audio" 或 "image" 或 "any", many: true })：系统弹出选文件的页面，返回 [{ path, name, size }]，用户不选就返回 []。选过的以后还能读，path 可以存起来
- await nb.audio.info(path)：返回 { title, artist, album, seconds, cover }，没有的是空字串，album 现在总是空的，cover 可以直接给 nb.image 或列表的 image 用
- await nb.audio.play(path, { at: 从第几秒开始 })、nb.audio.pause()、nb.audio.resume()、nb.audio.stop()、nb.audio.seek(秒)。能放 mp3、flac、wav、m4a；文件坏了或格式不认得会失败
- nb.audio.state()：返回 { path, playing, at, seconds }，at 是放到第几秒
- nb.audio.onChange((原因) => { ... })：原因是 "play"、"pause"、"end"（这首放完）、"call"（来电话停了）、"error"
- nb.audio.onKey((键) => { ... })：灵动岛或耳机上按了 "next" 或 "prev"；播放和暂停由系统处理
- nb.every(秒数, () => { ... })：页面开着时定时执行，最快 1 秒一次；离开页面就停。返回一个函数，调用它就停止
- await nb.location.city()：返回 { name, lat, lon }，只精确到城市
- nb.onSay((原话) => { ... })：用户说了 app.json 里 say 的句子时调用
- nb.onClose(() => { ... })：App 要被关掉时调用，最多给 0.5 秒

【规矩】
1. 省内存：目标不超过 20 MB，超过 48 MB 会被关掉。长列表一次最多给 200 项。不要一次读进很多图片。
2. 要流畅：主线程里一次计算不超过 8 毫秒，多的分几次做。一次算 2 秒以上，系统会把 App 关掉。不要写动画，动画和滑动由系统负责。
3. 用完就走：用户把 App 关掉就是真的退出，没有后台。只有一个例外：正在放声音时离开页面，App 会留着继续放，系统自动在灵动岛显示歌名，暂停久了或被划掉就退出。到点要提醒就用 nb.remind，不要用计时器一直等。数据一变就马上存。
4. 灵动岛只放正在进行的事，比如计时、播放、进度。结束了马上 hide()。不能拿来发广告或通知。
5. 简单：一页只做一件事，层数不超过 3 层。不要关闭按钮和返回按钮，从屏幕侧边往里滑是返回，从底部往上滑是回桌面。
6. 颜色、字体、圆角都由系统决定，不要自己指定，深色和浅色由系统换。
7. 尽量让主要功能一句话就能完成，写进 say。
8. 隐私：不收集用户资料，不放广告和统计代码。代码里不能写密钥或密码。不能打电话、发短信、读短信和通讯录。
9. 图标要给两种，照“图标”那一章。图标、图片、文字必须是自己的，或者有许可可以用的，写明来源。
10. 界面默认简体中文。文字集中放在一个对象里，方便以后翻译。

【安全，会逐条审】
- 不收集用不到的资料；发到网上的每一样都要在 Pull Request 里写明。
- 只写真正用到的权限和网站。
- 代码不混淆、不压缩，不放大段编码过的文字。
- 网上取回来的内容只当资料显示，不能当程序执行。
- 不写死密码、密钥；不冒充别人，不做假的系统提示。
- 代码里没有看不见的字、改变文字方向的字。
- 一个 Pull Request 只改自己那一个 `apps/应用编号/`；更新要加大 version。
- 完整规矩在 `GUIDE.md`，交之前把最后那张表逐条对照，没试过的老实写没试过。

【搬过来：已经有做好的 App】
1. 先把原来的 App 拆成两部分：**逻辑**（列表、播放顺序、计算、文字）能留就留，改写成 JavaScript；**界面和系统调用**全部重写。
2. 照这张表换：

| 原来用的 | 这里用 |
|---|---|
| 安卓 MediaPlayer、ExoPlayer，苹果 AVPlayer，网页 `<audio>` | `nb.audio` |
| MediaStore、文件选择器、`<input type=file>` | `nb.files.pick` |
| SharedPreferences、UserDefaults、localStorage、SQLite | `nb.store`（只存 JSON，大表要精简） |
| 通知栏的播放控制 | 不用做，系统放在灵动岛 |
| 前台服务、后台任务 | 不用做；定时的事用 `nb.remind` |
| Activity、Fragment、ViewController、路由 | `nb.page` 和 `nb.open` |
| RecyclerView、UITableView、`<ul>` | `nb.list` |
| 自己画的界面、动画、皮肤、频谱 | 搬不了，用系统零件代替 |
| 第三方库、.so、jar、npm 包 | 搬不了，找出真正用到的那一点自己写 |

3. 先给用户一张表：每个功能是“照搬”“改一改”还是“搬不了”，搬不了的说明原因和替代办法，等他同意再写。
4. 音乐播放器照 `apps/com.example.player/` 的样板改。均衡器、歌词滚动、扫描全部文件夹、在线听歌的账号登录现在都没有接口，需要的话开 Issue。
5. App 里不要自带没有版权许可的歌，歌由用户自己选。

【在电脑上试】
用户不需要有这个手机。仓库里有现成的模拟手机和检查程序，不用自己写，只要装了 Node.js 18 以上：
- `node tools/check.js 应用编号`，要全部通过。它用手机上那份接口程序打开 App、把按钮点一遍，出错会说是 main.js 第几行
- `node tools/serve.js`，然后用浏览器打开它印出来的网址，后面加 `#应用编号` 直接打开那个 App。改了文件会自动重开
- 没有 Node.js，就请用户双击 `sdk/phone.html`，按“选应用文件夹”。除了上网，别的都能试
你能自己操作浏览器的话，就自己点一遍：页面上的零件是普通的网页元素，手机画面在 `#phone` 里，出错的记录在 `#log` 里。

【做的顺序】
1. 先告诉我：这个 App 哪些功能能做、哪些现在做不了、哪些要改，等我同意再写。
2. 写代码，在模拟手机里把每个功能都试一遍，包括没有资料、没有网络、拒绝权限、拍照取消这几种情况，再跑检查程序。
3. 开一个 Pull Request，按模板写清楚：做什么用、每一页的截图、用了哪些权限和为什么、还缺哪些系统接口、哪些没有试过。只在模拟手机里试过的，就写“只在模拟手机里试过”，不要说在手机上试过。
4. 只改自己的 `apps/应用编号/`，不要改仓库里别的文件。接口不够用就开 Issue，不要自己编。
