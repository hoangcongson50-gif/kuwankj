# 酷玩空间

[在线游玩](https://hoangcongson50-gif.github.io/kuwankj/) · [部署记录](https://github.com/hoangcongson50-gif/kuwankj/actions)

用于展示和分享 AI 游戏的静态网站，配套一个只监听本机的 Node.js 管理后台。需要 Node.js 24 和 Git。

## 在本机使用

双击「启动酷玩空间.cmd」，或在项目目录运行 `npm ci` 和 `npm start`。打开 [首页](http://127.0.0.1:4173/)，点击右上角宇航员进入 [游戏管理](http://127.0.0.1:4173/admin/)。本机地址仅供自己预览，对外分享请打开部署后的公开网址。

1. 点击「新增游戏」或选择已有游戏。ID 用小写英文、数字和连字符，例如 `cloud-garden`。它决定游戏的固定链接，保存后不再修改。
2. 填写名称、分类、介绍和封面。标签里的「小游戏」「3D」「2D」「恐怖」「像素」对应首页导航。最新游戏按发布日期排序，首页展示前三个。推荐顺序从 1 开始，未设置推荐时会展示最新的一款。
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
  "featured": 1,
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
