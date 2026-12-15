export function homepageEditor(request, games, onSaved) {
  const $ = (selector) => document.querySelector(selector)
  const modal = $('#arrange'),
    state = $('#home-state'),
    select = $('#home-select')
  const save = $('#save-home'),
    publish = $('#publish-home')
  let saved,
    draft,
    key = 'carousel',
    plan,
    busy = false
  const changed = () => draft && JSON.stringify(saved) !== JSON.stringify(draft)
  const placement = (id) =>
    [
      ['carousel', '轮播'],
      ['recommended', '推荐'],
    ]
      .flatMap(([k, label]) => {
        const rank = saved[k].indexOf(id) + 1
        return rank ? [label + ' #' + rank] : []
      })
      .join('  ·  ')

  async function load() {
    saved = await request('/api/homepage')
    $('#manage-home small').textContent =
      '轮播 ' + saved.carousel.length + '  ·  推荐 ' + saved.recommended.length
  }
  function note(text, error = false) {
    state.className = error ? 'error' : ''
    state.textContent = text
  }
  function controls() {
    save.disabled = !changed()
    publish.disabled = !!changed() || !plan?.changes.length
    publish.textContent = plan?.retry ? '重试推送' : '发布首页'
    if (changed()) note('顺序有修改，请先保存到本机。')
    else if (plan)
      note(
        plan.retry
          ? '上次推送未完成，请重试。'
          : plan.changes.length
            ? '已保存，等待发布。仅提交首页设置。'
            : '本机没有待发布的首页改动。',
      )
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
    const byId = new Map(games().map((g) => [g.id, g]))
    const candidates = games().filter((g) => !g.hidden && !ids.includes(g.id))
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
      if (g) img.src = '/games/' + id + '/' + ((key === 'carousel' && g.banner) || g.cover)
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
    controls()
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
  async function run(task) {
    if (busy) return
    busy = true
    modal.inert = true
    try {
      await task()
    } catch (e) {
      note(e.message, true)
    } finally {
      busy = false
      modal.inert = false
    }
  }
  async function refresh() {
    plan = null
    controls()
    note('正在检查首页发布状态…')
    plan = await request('/api/release?id=@homepage')
    controls()
  }
  function open() {
    modal.showModal()
    run(async () => {
      note('正在读取首页设置…')
      await load()
      onSaved()
      draft = structuredClone(saved)
      draw()
      await refresh()
    })
  }
  $('#manage-home').onclick = () => {
    key = 'carousel'
    open()
  }
  $('#placement').onclick = () => {
    key = 'recommended'
    open()
  }
  $('#exit-home').onclick = () => (modal.requestClose ? modal.requestClose() : close())
  function close() {
    if (!busy && (!changed() || confirm('放弃未保存的首页调整？'))) {
      draft = null
      modal.close()
    }
  }
  modal.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  save.onclick = () =>
    run(async () => {
      saved = await request('/api/homepage', JSON.stringify({ previous: saved, settings: draft }))
      onSaved()
      $('#manage-home small').textContent =
        '轮播 ' + saved.carousel.length + '  ·  推荐 ' + saved.recommended.length
      await refresh()
    })
  publish.onclick = () =>
    run(async () => {
      if (!plan || changed() || !plan.changes.length) return
      note('正在构建并推送首页设置…')
      let record
      try {
        record = await request('/api/publish', JSON.stringify({ id: '@homepage', stamp: plan.stamp }))
      } finally {
        await refresh()
      }
      note('首页设置已推送，等待 GitHub Pages 部署。')
      if (record.repo) {
        const link = document.createElement('a')
        link.href = 'https://github.com/' + record.repo + '/actions'
        link.target = '_blank'
        link.rel = 'noopener'
        link.textContent = '查看进度 ↗'
        state.append(link)
      }
    })
  return { load, placement, pending: () => busy || changed() }
}
