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
form.oninput = () => (dirty = true)
window.onbeforeunload = (e) => {
  if (dirty) e.preventDefault()
}
function status(text, error = false) {
  $('output').textContent = text
  $('output').className = error ? 'error' : ''
}
form.onsubmit = async (e) => {
  e.preventDefault()
  const submit = $('footer button')
  submit.disabled = true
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
  }
}
try {
  await load()
  edit(games[0])
} catch (e) {
  status(e.message, true)
}
