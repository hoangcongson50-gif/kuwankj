export function homepageEditor(request, games, onChange) {
  const $ = (selector) => document.querySelector(selector)
  const modal = $('#arrange'),
    state = $('#home-state'),
    select = $('#home-select')
  let saved,
    draft,
    key = 'carousel'
  const pending = () => JSON.stringify(saved) !== JSON.stringify(draft)
  function payload(id) {
    if (!pending()) return null
    const settings = structuredClone(draft)
    for (const ids of Object.values(settings)) {
      const pos = ids.indexOf('@new')
      if (pos >= 0) {
        if (!id) throw Error('请填写新增游戏信息，或先将新增游戏从首页移除。')
        ids[pos] = id
      }
    }
    return JSON.stringify({ previous: saved, settings })
  }
  function discardNew() {
    if (!draft) return
    for (const ids of Object.values(draft)) {
      const pos = ids.indexOf('@new')
      if (pos >= 0) ids.splice(pos, 1)
    }
    summary()
  }
  const placement = (id) =>
    [
      ['carousel', '轮播'],
      ['recommended', '推荐'],
    ]
      .flatMap(([k, label]) => {
        const rank = draft[k].indexOf(id) + 1
        return rank ? [label + ' #' + rank] : []
      })
      .join('  ·  ')

  async function load() {
    if (pending()) return
    saved = await request('/api/homepage')
    draft = structuredClone(saved)
    summary()
  }
  function summary() {
    $('#manage-home').classList.toggle('pending', pending())
    $('#manage-home small').textContent =
      '轮播 ' +
      draft.carousel.length +
      '  ·  推荐 ' +
      draft.recommended.length +
      (pending() ? ' · 未保存' : '')
  }
  function accept() {
    saved = structuredClone(draft)
    summary()
  }
  function move(index, target) {
    const ids = draft[key]
    const [id] = ids.splice(index, 1)
    if (target !== null) ids.splice(target, 0, id)
    draw()
    const row = $('#order').children[target ?? Math.min(index, ids.length - 1)]
    row?.querySelector('select').focus({ preventScroll: true })
    row?.scrollIntoView({ block: 'nearest' })
  }
  function draw() {
    const ids = draft[key]
    for (const tab of document.querySelectorAll('#home-tabs button')) {
      tab.setAttribute('aria-pressed', tab.dataset.key === key)
      tab.querySelector('span').textContent = draft[tab.dataset.key].length
    }
    $('#home-note').textContent =
      (key === 'carousel'
        ? '首页顶部的精选轮播，第一款最先展示。'
        : '轮播下方的推荐区和「推荐」页共用这份名单。') + '选择名次或点击箭头移动，其他游戏自动顺延。'
    const all = games()
    const byId = new Map(all.map((g) => [g.id, g]))
    const candidates = all.filter((g) => !g.hidden && !ids.includes(g.id))
    select.replaceChildren(new Option(candidates.length ? '选择要加入的游戏' : '已添加所有可选游戏', ''))
    for (const g of candidates) select.add(new Option(g.title, g.id))
    select.disabled = !candidates.length
    $('#insert-home').disabled = true
    const order = $('#order')
    const rows = ids.map((id, i) => {
      const g = byId.get(id)
      const row = document.createElement('li')
      const rank = document.createElement('select')
      rank.setAttribute('aria-label', (g?.title || id) + ' 的位置')
      for (let n = 1; n <= ids.length; n++) rank.add(new Option('#' + n, n))
      rank.selectedIndex = i
      rank.onchange = () => move(i, rank.selectedIndex)
      const name = document.createElement('span')
      name.textContent = (g?.title || id) + (!g ? '（缺失）' : g.hidden ? '（已下架）' : '')
      const img = new Image()
      if (g?.cover) img.src = '/games/' + id + '/' + ((key === 'carousel' && g.banner) || g.cover)
      else img.src = '/logo.svg'
      img.alt = ''
      row.append(rank, img, name)
      for (const [symbol, label, target] of [
        ['↑', '上移', i - 1],
        ['↓', '下移', i + 1],
        ['×', '移除', null],
      ]) {
        const button = document.createElement('button')
        button.textContent = symbol
        button.title = label
        button.setAttribute('aria-label', label + (g?.title || id))
        button.disabled = target === -1 || target === ids.length
        button.onclick = () => move(i, target)
        row.append(button)
      }
      return row
    })
    order.replaceChildren(...rows)
    if (!ids.length) order.textContent = '尚未添加游戏，保存后首页将隐藏此栏。'
    state.textContent = pending() ? '已调整，关闭后保留未保存的修改。' : ''
  }
  select.onchange = () => ($('#insert-home').disabled = !select.value)
  $('#insert-home').onclick = () => {
    if (!select.value || draft[key].includes(select.value)) return
    draft[key].push(select.value)
    draw()
    $('#order').lastElementChild.scrollIntoView({ block: 'nearest' })
  }
  for (const tab of document.querySelectorAll('#home-tabs button'))
    tab.onclick = () => {
      key = tab.dataset.key
      draw()
    }
  function open(tab) {
    if (!draft) return
    key = tab
    draw()
    modal.showModal()
  }
  $('#manage-home').onclick = () => open('carousel')
  $('#placement').onclick = () => open('recommended')
  $('#exit-home').onclick = () => modal.close()
  modal.onclose = () => {
    summary()
    onChange()
  }
  return { load, placement, pending, payload, accept, discardNew }
}
