# 酷玩空间

[在线游玩](https://hoangcongson50-gif.github.io/kuwankj/) · [部署记录](https://github.com/hoangcongson50-gif/kuwankj/actions)

用于展示和分享 AI 游戏的静态网站，配套一个只监听本机的 Node.js 管理后台。需要 Node.js 24 和 Git。

## 在本机使用

双击「启动酷玩空间.cmd」，或在项目目录运行 `npm ci` 和 `npm start`。打开 [首页](http://127.0.0.1:4173/)，点击右上角宇航员进入 [游戏管理](http://127.0.0.1:4173/admin/)。本机地址仅供自己预览，对外分享请打开部署后的公开网址。

### 首页设置

从后台左上角打开「首页设置」。在「轮播精选」和「推荐游戏」分别选择游戏，点击添加，再选择名次或点箭头移动。移到已有位置会自动顺延，其余项目也会连续编号。同款游戏可以同时出现在两个栏目，每个栏目只能添加一次。两份名单都可以清空，空栏将隐藏。下架游戏保留位置，重新上架后恢复展示。

关闭弹窗或按 Esc 会保留当前页面的排序草稿。点编辑页的「保存到本机」可一起保存当前游戏和首页设置，刷新本机首页即可预览。也可以直接点「一键发布」，后台会先保存，再把当前游戏和首页设置的改动合并为一次提交。只改首页时只会推送 `homepage.json`。新游戏可随首页一起发布，若名单还有其他未发布的新游戏，请先将它们移出名单。编辑或重新导入同一 ID 的游戏不会改动首页位置。旧版 `game.json` 里的 `featured` 已由两份独立名单接替。

「推荐」页展示全部推荐名单。首页的最新游戏显示前六款，「最新」页显示全部游戏，按发布日期倒序排列，同一天按游戏 ID 升序排列。调整两份名单都不会改变最新顺序。

### 从 Arena 等 AI 导入 ZIP

1. 点击「复制给 AI 的上架提示词」。让 AI 在源码根目录新建 `coolplay/`，只写入介绍和素材。游戏 ID 直接填入 `coolplay/game.json` 的 id 字段。点 Arena 右上角的 **Download** 下载整个项目，无需让 AI 编译、压缩或推送。
2. 如果希望玩家下载完整的原始 ZIP，请先勾选「提供源码下载」。默认关闭。拖入 ZIP 后，后台在本机编译前端并打开游戏信息。点击「查看详情」试玩，再按需修改和保存。没有上架资料的常规 Vite 源码也可导入，后台会从网页标题和 ZIP 文件名预填信息，发布前请换掉临时封面并补充说明。
3. 检查发布范围和已保存的变更，确认可以公开后点「一键发布」。后台通过本机 Git 推送当前游戏目录及首页设置的改动，其他游戏不会随同提交。等 GitHub Pages 显示已部署，再点「打开官网」分享。

#### 源码项目

```text
index.html
package.json
src/
public/                 可选
coolplay/
├── game.json
├── cover.webp
├── icon.webp           可选
├── banner.webp         可选
└── screenshots/        可选
    └── 01.webp
```

例如 `coolplay/game.json` 可以这样写。素材路径相对于该文件，文件名大小写必须一致。日期留空时使用导入日期。

```json
{
  "id": "cloud-garden",
  "title": "云上花园",
  "tags": ["2D", "小游戏"],
  "description": "点击花盆播种，用雨滴浇花。",
  "cover": "cover.webp",
  "screenshots": ["screenshots/01.webp"]
}
```

本机 Node.js 24 的独立进程用 WebAssembly 读取虚拟项目，生成 `play/`。编译过程使用本站锁定的依赖版本，不安装来包依赖、不执行项目脚本或配置文件。进程限制文件权限，120 秒超时，编译失败不会替换旧游戏。该机制不提供虚拟机级隔离。试玩时浏览器会执行游戏代码，请只导入可信来源。

- 支持标准 HTML、JS、TS、React JSX/TSX、常用 Tailwind 4 类名、`@/` 指向 src 的别名、相对导入的图片及 public 静态文件。支持的库包括 React、React DOM、Three.js、postprocessing、Matter.js、Howler、Zustand、Lucide React、clsx 和 tailwind-merge。静态资源尽量用相对路径或模块导入。
- 内置 Fontsource 的 Lilita One 和 Nunito，支持直接导入 `@fontsource/lilita-one` 或指定字重，如 `@fontsource/nunito/600.css`。编译时将字体文件和许可文本一起放入 `play/`。其他字体请随项目提供字体文件并在 CSS 中使用相对路径。
- 需要自定义 Vite 插件、服务器、特殊环境变量或其他依赖的游戏请使用预编译包或在线链接。请实际试玩确认画面、资源和交互正常。
- 勾选源码下载时，发布会将完整原包作为 `project.zip` 写入公开仓库，包含开发文件和素材。请先检查其中没有私人信息或密钥。可以在表单中移除 ZIP 并保存，再发布。运行所需的网页和资源始终会公开。

#### 已构建游戏包

旧的 `coolplay/<游戏ID>/game.json` 配合 `play/` 仍可导入，直接使用已生成的网页。

每个包只放一款游戏。也支持以下布局，示例中的 `game.json` 字段见下方。游戏 ID 优先使用配置内的 id，其次是所在目录名或 ZIP 文件名。

```text
aerial-etude.zip
└── aerial-etude/          也可用 games/aerial-etude/ 或直接使用 ZIP 根目录
    ├── game.json
    ├── cover.webp
    ├── icon.webp          可选
    ├── shot1.webp         可选，需在 screenshots 中列出
    └── play/
        ├── index.html
        └── assets/
```

- 压缩包最大 100 MiB，解压后最多 250 MiB、5000 条目，每个文件小于 100 MiB。只导入 game.json、其中引用的文件和站内游戏的 play 目录。请使用 UTF-8 路径和相对链接。
- ID 重复时可以换 ID 另存，或确认替换。替换前会将旧版本存入项目根目录下的 `.coolplay-backups/`，该目录不提交到仓库。
- 「项目文件」里的 ZIP 供玩家下载。只有 HTML、没有 game.json 的游戏可解压后用下方手动流程添加。
- 发布时自动同步其他游戏的无冲突更新。遇到同款游戏远程冲突或网站程序更新时会暂停，避免覆盖。若提交后网络中断，请恢复网络后选中原游戏点击「重试推送」。无法查询部署结果时，可在 [Actions](https://github.com/hoangcongson50-gif/kuwankj/actions) 查看。

### 手动录入

1. 点击「新增游戏」或选择已有游戏。ID 用小写英文、数字和连字符，例如 `cloud-garden`。它决定游戏的固定链接，保存后不再修改。
2. 填写名称、分类、介绍和封面。标签里的「小游戏」「3D」「2D」「恐怖」「像素」对应首页导航。填写游戏名称后即可在「首页设置」加入推荐或轮播。
3. 选择在线链接，或上传单个 HTML、完整构建目录。目录顶层要有 `index.html`，资源使用相对路径。替换目录会覆盖旧的站内游戏文件。每次请求上限为 100 MiB，较大的游戏建议使用外链。
4. 项目下载可选。上传 ZIP 可以分享独立的工程文件，勾选自动打包可以分享可运行的网页文件。自选 ZIP 优先。未提供下载时，详情页隐藏项目文件一行。
5. 点击「保存到本机」，查看详情并试玩。保存会直接写入本项目的 `games/`。勾选「暂时下架」并保存后，游戏会从后续网站构建中移除。

请只放入自己信任且愿意公开的游戏和资源。下架、切换为外链、移除素材不保证删除仓库中的旧文件或历史。公开仓库的文件可能被任何人看到。请在推送前检查文件，避免发布密钥、个人资料或未获授权的内容。

## 首次发布到 GitHub Pages

1. 在 GitHub 创建一个空仓库。按仓库可用性选择可使用 Pages 的仓库类型。
2. 在仓库 Settings → Pages → Build and deployment 中，将 Source 设为 GitHub Actions。若空仓库尚不能设置，在首次推送后设置，再从 Actions 运行 Publish Coolplay。
3. 在本项目目录打开 PowerShell。首次发布、当前尚未配置远程仓库时，替换下面的仓库地址并执行。若已有远程仓库，请先用 `git remote -v` 核对。

```powershell
npm ci
npm test
npm run build
git add .github .gitignore .gitattributes README.md package.json package-lock.json site admin games scripts tests *.cmd
git status
git commit -m "上线酷玩空间"
git branch -M main
git remote add origin https://github.com/你的用户名/你的仓库名.git
git push -u origin main
```

4. 进入 Actions 查看部署结果，在成功的 deploy 任务中打开站点地址。将公开页面的详情链接发给朋友。若首次构建早于 Pages 设置，可重新运行工作流。

[GitHub Pages 自定义工作流文档](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## 后续更新

- **手动上架**　用后台保存并试玩。完成首次部署后，双击「发布游戏更新.cmd」，查看文件清单，输入 YES 提交并推送所有 games 目录的改动。脚本使用本机 Git 身份，需要已登录 GitHub。工作区有其他改动或尚未推送的提交时，改用 Git 手动检查与发布。
- **AI 上架**　让 AI 使用同一份仓库，按下方说明添加一款游戏。每个项目独占一个目录，不用手改首页。先同步最新版本，避免同时编辑同一款游戏。
- **自动部署**　推送到 main 或 master 后，工作流会运行测试并构建 dist，仅发布前台与已上架内容。生产站点没有写入接口。本机保存后，已经打开的首页需要刷新。

### 可交给 AI 的任务

> 请阅读酷玩空间的 README，在 games 下给本次游戏建立独立英文 ID 目录，添加 game.json、封面、图标、截图和可运行的网页文件。根据游戏实际内容填写介绍与创作提示词。使用相对路径，不提交密钥和开发依赖。确保站内游戏能从 play/index.html 直接运行，或填写已部署的在线链接。检查手机和桌面端，执行 npm test、npm run build，通过后只提交本次游戏的改动，并推送到已经配置的发布分支。

### 游戏数据示例

`games/cloud-garden/game.json` 与封面、图标、截图、play 文件夹放在同一个目录中。以下是站内游戏的示例。

```json
{
  "title": "云上花园",
  "subtitle": "Cloud Garden",
  "summary": "在云层里种下第一颗种子。",
  "description": "点击花盆播种，收集雨滴，种出三种花。",
  "tags": ["像素", "模拟经营", "2D", "小游戏"],
  "date": "2026-12-14",
  "cover": "cover.webp",
  "icon": "icon.webp",
  "screenshots": ["garden.webp"],
  "prompt": "制作一款用雨滴浇花的像素小游戏。",
  "entry": "play/index.html",
  "bundle": true
}
```

- 使用外部游戏时，删除 entry 和 bundle，添加 `"url": "https://example.org/game/"`。外链在新窗口打开。
- cover 建议 2:1。icon、screenshots、prompt 和 subtitle 可省略。可添加 banner 指向约 2.26:1 的横幅配图，主体放右边。图片支持 PNG、JPEG、WebP、GIF 和 AVIF。
- 手动分享 ZIP 时填写 `"project": "project.zip"`，移除 bundle。没有 ZIP 且不需要自动打包时，两项都省略。隐藏游戏使用 `"hidden": true`。
- 站内游戏默认在受限 iframe 内运行。需要浏览器本地存储或其他受限功能时可使用「独立窗口」。需要服务器逻辑的游戏请单独部署后填外链。
- `npm run test:preview` 使用本机 Edge 模拟在仓库子目录下访问构建产物。也可以通过 BROWSER_CHANNEL 选择已安装的 Chrome。

## 当前示例

首批四款游戏的视觉素材取自提供的两张原型，部分截图取自小尺寸缩略图。内置程序是用于体验上架、游玩与分享流程的轻量演示，分别是信标记忆、三车道竞速、种花和灯光解谜。详情中的概念图与创作提示词保留原型设定。可在后台逐个替换为正式作品或暂时下架。
