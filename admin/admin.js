const $ = (s) => document.querySelector(s)
const form = $('form'),
  field = (k) => form.elements.namedItem(k)
const media = {
  cover: '封面（建议 2:1）',
  icon: '游戏图标（正方形）',
  banner: '推荐横幅右侧配图（可选）',
  screenshots: '更多截图（可多选，整组替换）',
}
let games = [],
  current = {},
  previews = [],
  dirty = false
for (const [key, name] of Object.entries(media)) {
  $('#media').insertAdjacentHTML(
    'beforeend',
    `<div><label>${name}<input type="file" name="${key}" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" ${key === 'screenshots' ? 'multiple' : ''}></label>
  <div class="pics" id="pics-${key}"></div>
  <label ${key === 'cover' ? 'hidden' : ''}><input type="checkbox" name="remove-${key}">移除原素材</label></div>`,
  )
  field(key).onchange = () => pictures(key)
}
function pictures(key) {
  const box = $('#pics-' + key)
  box.replaceChildren()
  const original = [current[key] || []].flat()
  field('remove-' + key).parentElement.hidden = !original.length || key === 'cover'
  const chosen = Array.from(field(key).files)
  const urls = chosen.length
    ? chosen.map((f) => {
        const url = URL.createObjectURL(f)
        previews.push(url)
        return url
      })
    : original.map((file) => '/games/' + current.id + '/' + file)
  for (const src of urls) {
    const img = new Image()
    img.src = src
    box.append(img)
  }
}
function list() {
  $('#list').replaceChildren()
  for (const g of games.filter((g) =>
    (g.title + g.id).toLowerCase().includes($('#filter').value.toLowerCase()),
  )) {
    const button = document.createElement('button')
    const img = new Image()
    img.src = '/games/' + g.id + '/' + (g.icon || g.cover)
    const title = document.createElement('span')
    title.textContent = g.title
    const info = document.createElement('small')
    info.textContent = g.hidden ? '已下架' : g.url ? '在线链接' : '站内游戏'
    title.append(info)
    button.append(img, title)
    if (current.id === g.id) button.className = 'current'
    button.onclick = () => edit(g)
    $('#list').append(button)
  }
}
function mode() {
  const local = field('mode').value === 'local'
  $('#local').hidden = !local
  $('#url').hidden = local
  field('url').required = !local
  field('url').disabled = local
}
function edit(g = {}) {
  if (dirty && !confirm('放弃未保存的修改？')) return
  dirty = false
  previews.forEach((url) => URL.revokeObjectURL(url))
  previews = []
  current = g
  refreshRelease()
  form.reset()
  $('output').textContent = ''
  $('#title').textContent = g.id ? '编辑游戏' : '新增游戏'
  $('#preview').hidden = !g.id || !!g.hidden
  $('#preview').href = '/#/game/' + g.id
  for (const key of ['title', 'subtitle', 'summary', 'description', 'id', 'prompt', 'url', 'featured'])
    field(key).value = g[key] || ''
  field('tags').value = g.tags?.join('、') || ''
  const today = new Date()
  field('date').value =
    g.date?.slice(0, 10) ||
    new Date(today - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  field('id').readOnly = !!g.id
  field('editing').value = g.id || ''
  field('hidden').checked = !!g.hidden
  field('mode').value = g.entry ? 'local' : 'url'
  field('cover').required = !g.cover
  field('bundle').checked = !!g.bundle
  $('#project').hidden = !g.project
  $('#existing').textContent = g.entry ? '当前入口　' + g.entry + '，重新上传会替换整个游戏目录。' : ''
  Object.keys(media).forEach(pictures)
  list()
  mode()
  if (innerWidth <= 820) form.scrollIntoView()
  else window.scrollTo(0, 0)
}
async function load() {
  const res = await fetch('/api/games')
  if (!res.ok) throw Error(await res.text())
  games = await res.json()
}
$('#create').onclick = () => edit()
$('#filter').oninput = list
$('#single').onchange = () => ($('#directory').value = '')
$('#directory').onchange = () => ($('#single').value = '')
form.onchange = mode
form.oninput = () => {
  dirty = true
  showPlan()
}
window.onbeforeunload = (e) => {
  if (dirty || busy) e.preventDefault()
}
function status(text, error = false) {
  $('output').textContent = text
  $('output').className = error ? 'error' : ''
}
form.onsubmit = async (e) => {
  e.preventDefault()
  const submit = $('footer button')
  submit.disabled = true
  setBusy(true)
  try {
    const data = new FormData(form)
    if (field('mode').value === 'local') {
      const files = [...$('#single').files, ...$('#directory').files]
      const paths = files.map((file) =>
        file.webkitRelativePath ? file.webkitRelativePath.split('/').slice(1).join('/') : 'index.html',
      )
      data.set('paths', JSON.stringify(paths))
      for (const file of files) data.append('pages', file)
    }
    status('正在保存…')
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'X-Editor': 'coolplay' },
      body: data,
    })
    const id = await res.text()
    if (!res.ok) throw Error(id)
    dirty = false
    await load()
    edit(games.find((g) => g.id === id))
    status('已保存到本机')
  } catch (e) {
    status(e.message, true)
  } finally {
    submit.disabled = false
    setBusy(false)
  }
}

let busy = false,
  plan = null,
  generation = 0,
  pollTimer
const zone = $('#dropzone')
const publishButton = $('#publish')
const message = $('#deploy')
$('#copy-instructions').onclick = async () => {
  const prompt = `请直接在当前 Arena 项目中为这款游戏准备「酷玩空间」上架文件。我会自己点击右上角 Download 下载整个项目。无需创建 ZIP、提供下载链接或推送 GitHub。

保留原有源码和预览功能。在项目根目录新建 coolplay/<游戏ID>/，ID 用小写英文和连字符，例如 aerial-etude。请把以下文件实际写入项目文件树，确保下载时能一起带走。

1. play/index.html 和全部运行资源。若使用 React、Vite 或 TypeScript，请将编译后的静态网页输出到 play/，资源使用相对路径。网页须可在子目录独立运行，无需开发服务器。
2. 横版封面 cover.webp（建议 2:1）、方形图标 icon.webp 和 2～4 张真实游玩截图。无法截图时请说明，勿虚构图片或引用不存在的文件。
3. game.json。按实际游戏填写下方示例，保留原始创作提示词，删除缺少素材的可选字段，文件路径相对于 game.json。

{"title":"游戏名称","subtitle":"English Title","summary":"一句话介绍","description":"玩法和操作说明","tags":["2D","小游戏"],"date":"${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}","cover":"cover.webp","icon":"icon.webp","screenshots":["shot1.webp","shot2.webp"],"prompt":"创作提示词","entry":"play/index.html","bundle":true}

请检查 play/index.html 能在不带 allow-same-origin 的 iframe 中启动，存储不可用时仍能游玩。完成后告诉我生成的目录、测试结果和未完成项即可。`
  try {
    await navigator.clipboard.writeText(prompt)
    $('#copy-instructions').textContent = '已复制，可粘贴给 AI'
    setTimeout(() => ($('#copy-instructions').textContent = '复制给 AI 的上架提示词'), 2500)
  } catch {
    window.prompt('请手动复制上架提示词', prompt)
  }
}
function setBusy(value) {
  busy = value
  $('main').inert = value
}
async function request(url, body) {
  const response = await fetch(
    url,
    body === undefined ? {} : { method: 'POST', headers: { 'X-Editor': 'coolplay' }, body },
  )
  if (!response.ok) throw Error(await response.text())
  return response.json()
}
function askForId(result) {
  const modal = $('#resolve'),
    input = $('#new-id')
  input.value = result.id
  $('#resolve p').textContent = result.id
    ? '“' + result.id + '” 已存在。保留 ID 会备份并替换整款游戏，修改 ID 可另存为新游戏。'
    : '请为《' + result.title + '》设置一个英文 ID，用于游戏网址。'
  input.oninput = () => {
    $('#agree').disabled = !/^[a-z0-9][a-z0-9-]{0,59}$/.test(input.value)
    $('#agree').textContent = input.value === result.id && result.id ? '备份并替换' : '导入新游戏'
  }
  input.oninput()
  return new Promise((resolve) => {
    modal.onclose = () => resolve(modal.returnValue === 'ok' ? input.value : null)
    modal.returnValue = ''
    $('#cancel').onclick = () => modal.close()
    $('#agree').onclick = () => modal.close('ok')
    modal.showModal()
    input.select()
  })
}
async function importZip(file) {
  if (busy || !file) return
  if (dirty && !confirm('导入会关闭当前编辑。要放弃未保存的修改吗？')) return
  const note = $('#import-status')
  note.className = ''
  note.textContent = '正在检查游戏包…'
  setBusy(true)
  try {
    if (!/\.zip$/i.test(file.name) || file.size > 100 * 1024 * 1024)
      throw Error('请选择 100 MiB 以内的 ZIP 文件。')
    const params = new URLSearchParams({ filename: file.name })
    let result
    while (true) {
      result = await request('/api/import?' + params, file)
      if (!result.ask) break
      const id = await askForId(result)
      if (!id) {
        note.textContent = '已取消导入'
        return
      }
      params.set('id', id)
      params.set('replace', id === result.id ? id : '')
    }
    dirty = false
    $('#filter').value = ''
    await load()
    const game = games.find((g) => g.id === result.id)
    edit(game)
    note.textContent =
      '《' +
      game.title +
      '》已导入本机，共 ' +
      result.count +
      ' 个文件。' +
      (result.skipped ? '已跳过 ' + result.skipped + ' 个未引用的文件。' : '') +
      (result.replaced ? '旧版已保存到 .coolplay-backups。' : '')
    status('已导入，可先查看详情并试玩')
  } catch (e) {
    note.className = 'error'
    note.textContent = '导入失败 · ' + e.message
  } finally {
    setBusy(false)
  }
}
zone.onclick = () => $('#package').click()
$('#package').onchange = (e) => {
  importZip(e.target.files[0])
  e.target.value = ''
}
zone.ondragover = (e) => {
  e.preventDefault()
  zone.classList.add('drag')
}
zone.ondragleave = () => zone.classList.remove('drag')
zone.ondrop = (e) => {
  e.preventDefault()
  zone.classList.remove('drag')
  if (e.dataTransfer.files.length !== 1) {
    $('#import-status').textContent = '请一次导入一个游戏包。'
    return
  }
  importZip(e.dataTransfer.files[0])
}

function showPlan() {
  const count = plan?.changes.length || 0
  publishButton.disabled = dirty || !count
  publishButton.textContent = plan?.retry ? '重试推送' : '一键发布'
  $('#release').classList.toggle('ready', !!count && !dirty)
  $('#release-title').textContent = dirty
    ? '修改后请先保存到本机'
    : !plan
      ? '检查发布状态…'
      : !count
        ? '本机没有待发布的改动'
        : plan.retry
          ? '上次提交等待推送'
          : current.hidden
            ? '将从网站下架'
            : '已保存，等待发布'
  $('#release-target').textContent = plan
    ? (plan.repo || 'origin') + ' · ' + plan.branch + '  /  ' + plan.id
    : ''
  $('#changes').hidden = !count
  $('#changes summary').textContent = '查看本次发布的 ' + count + ' 项变更'
  $('#changes pre').textContent = plan?.changes.join('\n') || ''
}
async function refreshRelease() {
  const seq = ++generation
  clearTimeout(pollTimer)
  plan = null
  $('#changes').open = false
  $('#release').hidden = !current.id
  message.textContent = ''
  message.className = ''
  showPlan()
  if (!current.id) return
  try {
    const result = await request('/api/release?id=' + encodeURIComponent(current.id))
    if (seq !== generation) return
    plan = result
    showPlan()
    const record = JSON.parse(localStorage.getItem('release-' + plan.id) || 'null')
    if (
      !plan.changes.length &&
      record &&
      record.repo === plan.repo &&
      /^[a-f0-9]{40}$/.test(record.sha)
    ) {
      if (record.repo) watchDeployment(record, seq)
      else message.textContent = '已推送 ' + record.sha.slice(0, 7)
    }
  } catch (e) {
    if (seq === generation) {
      $('#release-title').textContent = '暂时无法发布'
      message.className = 'error'
      message.textContent = e.message
    }
  }
}
function link(href, text) {
  const a = document.createElement('a')
  a.href = href
  a.target = '_blank'
  a.rel = 'noopener'
  a.textContent = text
  message.append(a)
}
async function watchDeployment(record, seq) {
  const { repo, sha, id } = record
  const runs = 'https://github.com/' + repo + '/actions'
  message.textContent = '已推送 ' + sha.slice(0, 7) + '，等待 GitHub Pages 部署…'
  link(runs, '部署记录 ↗')
  try {
    if (!record.conclusion) {
      const resp = await fetch(
        'https://api.github.com/repos/' +
          repo +
          '/actions/workflows/pages.yml/runs?head_sha=' +
          sha +
          '&event=push&per_page=1',
        { cache: 'no-store', signal: AbortSignal.timeout(12000) },
      )
      if (!resp.ok) throw Error()
      const run = (await resp.json()).workflow_runs[0]
      if (seq !== generation) return
      if (!run?.conclusion) {
        if (Date.now() - record.time > 300000) throw Error()
        pollTimer = setTimeout(() => watchDeployment(record, seq), 10000)
        return
      }
      record.conclusion = run.conclusion
      record.run = run.id
      localStorage.setItem('release-' + id, JSON.stringify(record))
    }
    const success = record.conclusion === 'success'
    message.className = success ? '' : 'error'
    message.textContent = success ? 'GitHub Pages 已部署' : '代码已推送，部署未成功'
    if (success) {
      const [owner, name] = repo.split('/')
      link(
        'https://' + owner + '.github.io/' + name + '/' + (current.hidden ? '' : '#/game/' + id),
        '打开官网 ↗',
      )
    }
    link(runs + '/runs/' + Number(record.run), '查看记录 ↗')
  } catch {
    if (seq !== generation) return
    message.textContent = '已推送，暂时无法确认部署结果。'
    link(runs, '查看部署记录 ↗')
  }
}
publishButton.onclick = async () => {
  if (!plan || dirty || busy || !plan.changes.length) return
  setBusy(true)
  const { id, stamp } = plan
  message.className = ''
  message.textContent = '正在同步、构建并推送《' + current.title + '》…'
  publishButton.disabled = true
  try {
    const record = await request('/api/publish', JSON.stringify({ id, stamp }))
    localStorage.setItem('release-' + id, JSON.stringify({ ...record, time: Date.now() }))
    await load()
    edit(games.find((g) => g.id === id))
  } catch (e) {
    await refreshRelease()
    message.className = 'error'
    message.textContent = e.message
  } finally {
    setBusy(false)
  }
}
try {
  await load()
  edit(games[0])
} catch (e) {
  status(e.message, true)
}
