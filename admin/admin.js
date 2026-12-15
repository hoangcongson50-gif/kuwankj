import { homepageEditor } from './homepage.js'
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
  savedFields = '',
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
    info.textContent = g.hidden ? '已下架' : home.placement(g.id) || (g.url ? '在线链接' : '站内游戏')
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
  $('#bundle').hidden = !local
  const zip = field('project').files.length || (current.project && !field('remove-project').checked)
  field('bundle').disabled = !local || !!zip
  $('#downloads small').textContent = zip
    ? '项目 ZIP'
    : local && field('bundle').checked
      ? '网页包'
      : '未开启'
  const count = $('#single').files.length + $('#directory').files.length
  $('#pending').hidden = !count
  $('#pending span').textContent =
    '已选择 ' + count + ' 个文件，保存后将' + (current.entry ? '替换当前游戏。' : '作为游戏本体。')
}
function edit(g = {}) {
  if (dirty && !confirm('放弃当前游戏未保存的修改？其他游戏的首页排序会保留。')) return
  dirty = false
  previews.forEach((url) => URL.revokeObjectURL(url))
  previews = []
  home.discardNew()
  current = g
  form.reset()
  $('output').textContent = ''
  $('#title').textContent = g.id ? '编辑游戏' : '新增游戏'
  $('#preview').hidden = !g.id || !!g.hidden
  $('#preview').href = '/#/game/' + g.id
  updatePlacement()
  for (const key of ['title', 'subtitle', 'summary', 'description', 'id', 'prompt', 'url'])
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
  $('#existing').hidden = !g.entry
  $('#file-count').textContent = '完整目录 · ' + (g.playCount ? g.playCount + ' 个文件' : '已保存')
  $('#try-game').hidden = !!g.hidden
  $('#try-game').href = '/#/play/' + g.id
  $('#replace').open = !g.entry
  $('#replace summary').textContent = g.entry ? '手动替换游戏文件（可选）' : '上传游戏文件'
  $('#downloads').open = false
  Object.keys(media).forEach(pictures)
  list()
  mode()
  savedFields = snapshot()
  if (innerWidth <= 820) form.scrollIntoView()
  else window.scrollTo(0, 0)
  return refreshRelease()
}
async function load() {
  const res = await fetch('/api/games')
  if (!res.ok) throw Error(await res.text())
  games = await res.json()
  await home.load()
}
function updatePlacement() {
  const position = home.placement(current.id || '@new')
  $('#placement').textContent = (position || '暂未加入') + '　调整 ›'
}
function candidates() {
  const title = field('title').value.trim()
  const hidden = field('hidden').checked
  if (current.id)
    return games.map((g) => (g.id === current.id ? { ...g, title: title || g.title, hidden } : g))
  if (!title && !home.placement('@new')) return games
  return [{ id: '@new', title: title || '新增游戏', hidden }, ...games]
}
const home = homepageEditor(request, candidates, () => {
  list()
  updatePlacement()
  showPlan()
})
$('#create').onclick = () => edit()
$('#filter').oninput = list
$('#single').onchange = () => ($('#directory').value = '')
$('#directory').onchange = () => ($('#single').value = '')
function snapshot() {
  return JSON.stringify(
    Array.from(form.querySelectorAll('input, textarea'), (el) =>
      el.type === 'file'
        ? el.files.length
        : ['radio', 'checkbox'].includes(el.type)
          ? el.checked
          : el.value,
    ),
  )
}
function changes() {
  mode()
  dirty = snapshot() !== savedFields
  showPlan()
}
form.onchange = changes
form.oninput = changes
$('#pending button').onclick = () => {
  $('#single').value = $('#directory').value = ''
  $('#replace').open = !current.entry
  changes()
}
window.onbeforeunload = (e) => {
  if (dirty || busy || home.pending()) e.preventDefault()
}
function status(text, error = false) {
  $('output').textContent = text
  $('output').className = error ? 'error' : ''
}
form.onsubmit = (e) => {
  e.preventDefault()
  submitChanges(false)
}

async function saveChanges() {
  const id = current.id || field('id').value.trim()
  const homepage = home.payload(id)
  if (dirty) {
    const data = new FormData(form)
    if (homepage) data.set('homepage', homepage)
    if (field('mode').value === 'local') {
      const files = [...$('#single').files, ...$('#directory').files]
      const paths = files.map((file) =>
        file.webkitRelativePath ? file.webkitRelativePath.split('/').slice(1).join('/') : 'index.html',
      )
      data.set('paths', JSON.stringify(paths))
      for (const file of files) data.append('pages', file)
    }
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'X-Editor': 'coolplay' },
      body: data,
    })
    if (!res.ok) throw Error(await res.text())
  } else if (homepage) {
    await request('/api/homepage', homepage)
  }
  dirty = false
  home.accept()
  await load()
  await edit(games.find((g) => g.id === id))
}

async function submitChanges(publish) {
  if (busy) return
  const pending = dirty || home.pending()
  if (plan?.retry && pending) {
    status('上次提交尚未推送。请先还原本页的新修改，再点「重试推送」。', true)
    return
  }
  if ((dirty || (!current.id && !pending && !publish)) && !form.reportValidity()) return
  if (
    dirty &&
    current.entry &&
    field('mode').value === 'local' &&
    !$('#pending').hidden &&
    !confirm('要用所选文件替换《' + current.title + '》当前的游戏目录吗？原目录中的所有文件将被替换。')
  )
    return
  if (publish && !plan) return
  const submit = $('footer button')
  submit.disabled = true
  setBusy(true)
  let pushing = false
  try {
    if (pending) {
      status('正在保存…')
      await saveChanges()
      status('已保存到本机')
    }
    if (!publish) {
      if (!pending) status('本机已是最新，无需重复保存')
      return
    }
    if (!plan?.changes.length) return
    const { id, stamp, paths } = plan
    pushing = true
    message.className = ''
    message.textContent = '正在构建并推送' + scopeText(paths) + '…'
    publishButton.disabled = true
    const record = await request('/api/publish', JSON.stringify({ id, stamp }))
    localStorage.setItem('release-' + id, JSON.stringify({ ...record, time: Date.now() }))
    await load()
    await edit(games.find((g) => g.id === id))
  } catch (e) {
    if (pushing) await refreshRelease()
    status(e.message, true)
    message.className = 'error'
    message.textContent = e.message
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
  const prompt = `请在当前 Arena 游戏项目的根目录新建 coolplay/，只准备「酷玩空间」上架信息和图片。保留原有源码、index.html 和预览功能。我会自己点 Download 下载完整项目，后台会编译。无需另建游戏 ID 目录、编译网页、打包 ZIP 或推送 GitHub。

请把以下内容实际写入文件树：
1. coolplay/cover.webp 为必需的横版封面，建议 2:1。另请制作方形 icon.webp、横幅 banner.webp，并把 2～4 张真实游玩截图放进 coolplay/screenshots/。
2. coolplay/game.json 参考下方格式。id 用小写英文、数字和连字符，更新时保持不变。请填写真实的游戏介绍和操作方法，保留原始创作提示词。图片路径相对 coolplay/，删除未提供的可选字段，不要编造截图或提示词。

{"id":"my-game","title":"游戏名称","subtitle":"English Title","summary":"一句话介绍","description":"玩法和操作说明","tags":["2D","小游戏"],"date":"${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)}","cover":"cover.webp","icon":"icon.webp","banner":"banner.webp","screenshots":["screenshots/01.webp","screenshots/02.webp"],"prompt":"创作提示词"}

请用 JSON.stringify 或等效工具生成 UTF-8 格式的 game.json，确保正文中的英文双引号和换行符已转义，并重新读取文件验证 JSON 能解析。请核对文件名及大小写，完成后列出生成的文件和缺少的素材即可。`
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
  const start = performance.now()
  note.textContent = '正在检查游戏包…'
  let timer
  setBusy(true)
  try {
    if (!/\.zip$/i.test(file.name) || file.size > 100 * 1024 * 1024)
      throw Error('请选择 100 MiB 以内的 ZIP 文件。')
    const params = new URLSearchParams({
      filename: file.name,
      shareSource: $('#share-source').checked ? '1' : '0',
    })
    let result
    while (true) {
      timer = setInterval(
        () =>
          (note.textContent =
            '正在处理游戏包，源码会自动编译… ' + Math.floor((performance.now() - start) / 1000) + ' 秒'),
        1000,
      )
      result = await request('/api/import?' + params, file)
      clearInterval(timer)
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
      (result.compiled ? '编译用时 ' + (result.compileMs / 1000).toFixed(2) + ' 秒。' : '') +
      (result.repairedQuotes ? '已修正上架文案中未转义的双引号，原 ZIP 保持不变。' : '') +
      (result.fallback ? '未找到上架资料，已使用临时封面。请补充介绍、分类和图片。' : '') +
      (result.shared ? '已保留原始源码 ZIP。' : '') +
      (result.skipped ? '已跳过 ' + result.skipped + ' 个未引用的文件。' : '') +
      (result.replaced ? '旧版已保存到 .coolplay-backups。' : '')
    status(result.compiled ? '编译完成，请查看详情并试玩' : '已导入，可先查看详情并试玩')
  } catch (e) {
    note.className = 'error'
    note.textContent = '导入失败 · ' + e.message
  } finally {
    clearInterval(timer)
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

function scopeText(paths) {
  const parts = []
  if (dirty || paths.some((p) => p.startsWith('games/')))
    parts.push('《' + (field('title').value.trim() || current.title || '新增游戏') + '》')
  if (home.pending() || paths.includes('homepage.json')) parts.push('首页设置')
  return parts.join('和')
}
function showPlan() {
  const count = plan?.changes.length || 0
  const pending = dirty || home.pending()
  const scope = scopeText(plan?.paths || [])
  const ready = !!plan && (pending || !!count)
  const gameChanged = dirty || plan?.paths.some((p) => p.startsWith('games/'))
  $('#source-notice').hidden =
    !gameChanged ||
    !(field('project').files.length || (current.project && !field('remove-project').checked))
  publishButton.disabled = !ready
  publishButton.textContent = plan?.retry ? '重试推送' : '一键发布'
  $('#release').classList.toggle('ready', ready)
  $('#release-title').textContent = !plan
    ? message.classList.contains('error')
      ? '暂时无法发布'
      : '检查发布状态…'
    : !ready
      ? '本机没有待发布的改动'
      : plan.retry
        ? '上次提交等待推送'
        : (pending ? '未保存，发布时自动保存' : '已保存，等待发布') +
          (gameChanged && field('hidden').checked ? ' · 将从网站下架' : '')
  $('#release-target').textContent = plan
    ? (plan.repo || 'origin') + ' · ' + plan.branch + (scope ? ' / ' + scope : '')
    : ''
  $('#changes').hidden = !count
  $('#changes summary').textContent = '查看已保存的 ' + count + ' 项变更'
  $('#changes pre').textContent = plan?.changes.join('\n') || ''
  if (pending) {
    clearTimeout(pollTimer)
    if (plan) message.textContent = ''
    status('有未保存的修改')
  } else if ($('output').textContent === '有未保存的修改') status('')
}
async function refreshRelease() {
  const seq = ++generation
  clearTimeout(pollTimer)
  plan = null
  $('#changes').open = false
  message.textContent = ''
  message.className = ''
  $('#release').hidden = false
  showPlan()
  try {
    const result = await request('/api/release?id=' + encodeURIComponent(current.id || '@homepage'))
    if (seq !== generation) return
    plan = result
    showPlan()
    const record = JSON.parse(localStorage.getItem('release-' + plan.id) || 'null')
    if (
      !dirty &&
      !home.pending() &&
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
      if (seq !== generation || dirty || home.pending()) return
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
        'https://' +
          owner +
          '.github.io/' +
          name +
          '/' +
          (current.hidden || id === '@homepage' || record.paths?.[0] === 'homepage.json'
            ? ''
            : '#/game/' + id),
        '打开官网 ↗',
      )
    }
    link(runs + '/runs/' + Number(record.run), '查看记录 ↗')
  } catch {
    if (seq !== generation || dirty || home.pending()) return
    message.textContent = '已推送，暂时无法确认部署结果。'
    link(runs, '查看部署记录 ↗')
  }
}
publishButton.onclick = () => submitChanges(true)
try {
  await load()
  edit(games[0])
} catch (e) {
  status(e.message, true)
}
