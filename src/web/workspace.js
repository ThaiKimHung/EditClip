'use strict';
(() => {
  const byId = id => document.getElementById(id)
  const studio = !!byId('sources')
  const sidebar = document.querySelector('.ws-side')
  if (!studio) sidebar.insertBefore(document.querySelector('.ws-back'), byId('editJump'))

  function jump(id) {
    const target = byId(id)
    target.scrollIntoView({block:'center'})
    target.focus({preventScroll:true})
  }
  byId('mediaJump').onclick = () => jump(filters.hidden ? 'add' : 'wsSearch')
  byId('subtitleJump').onclick = () => {
    if (!studio) { byId('aiTab').click(); jump('speech') }
    else if (byId('review').hidden) jump('subs')
    else { byId('cutTab').click(); jump('cutTab') }
  }
  if (studio) {
    byId('presetJump').onclick = () => jump('preset')
    byId('aiJump').onclick = () => {
      if (byId('review').hidden) window.scrollTo(0,0)
      else byId('review').scrollIntoView()
    }
  } else byId('editJump').onclick = () => byId('editTab').click()

  const overview = document.createElement('dialog')
  overview.className = 'ws-overview'
  overview.setAttribute('aria-labelledby','wsTitle')
  overview.innerHTML = '<form method="dialog"><button aria-label="Đóng">✕</button></form><small>TỔNG QUAN</small><h2 id="wsTitle"></h2><div class="ws-summary"></div><p>Phím cách để phát hoặc dừng, ← và → để tua 5 giây, F để bật hoặc thoát toàn màn hình.</p><button class="primary">Tiếp tục làm việc</button>'
  document.body.append(overview)
  overview.querySelector('.primary').onclick = () => overview.close()
  byId('overview').onclick = () => {
    const data = studio ? project : d
    byId('wsTitle').textContent = data.name || 'Dự án mới'
    const summary = overview.querySelector('.ws-summary')
    summary.replaceChildren()
    for (const [label,count] of [['Tệp tư liệu',data.assets.length],['Cảnh AI',data.studio?.items?.length || 0],['Đoạn trên timeline',data.clips.length]]) {
      const item = document.createElement('div')
      const number = document.createElement('strong')
      number.textContent = count
      item.append(number,label)
      summary.append(item)
    }
    overview.showModal()
  }

  const list = byId(studio ? 'sources' : 'library')
  const filters = document.createElement('div')
  filters.className = 'ws-filters'
  filters.innerHTML = '<input type="search" aria-label="Tìm tư liệu" id="wsSearch" placeholder="Tìm tên tệp…"><select aria-label="Lọc tư liệu"><option value="">Tất cả</option></select><small hidden>Không tìm thấy tệp phù hợp.</small>'
  list.before(filters)
  const query = byId('wsSearch'), kind = filters.querySelector('select')
  const categories = studio ? ['Đang chọn','Bỏ chọn','B-roll'] : ['Video','Âm thanh']
  categories.forEach(label => kind.add(new Option(label,label)))
  const lists = studio ? [list,byId('rolls')] : [list]
  const normalize = text => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d')
  function filter() {
    const search = normalize(query.value.trim())
    let total = 0, matches = 0
    for (const container of lists) {
      for (const row of container.children) {
        const roll = container.id === 'rolls'
        const name = roll ? row.querySelector('img').title + ' ' + row.querySelector('input').value : row.textContent
        const category = roll ? 2 : studio ? +!row.querySelector('input').checked : +!row.querySelector('img')
        row.hidden = !!((kind.value && kind.value !== categories[category]) || !normalize(name).includes(search))
        total++
        if (!row.hidden) matches++
      }
    }
    filters.hidden = !total
    filters.querySelector('small').hidden = matches > 0
  }
  query.oninput = kind.onchange = filter
  const observer = new MutationObserver(filter)
  for (const container of lists) observer.observe(container,{childList:true})
  filter()

  // Intercept external files only. Reordering clips uses the editor's own drag handlers.
  const dropZone = studio ? byId('sources').closest('section') : list.closest('aside')
  const rollZone = byId('rolls')?.closest('details')
  function clearDrop() {
    dropZone.classList.remove('ws-drop')
    rollZone?.classList.remove('ws-drop')
  }
  for (const eventName of ['dragover','dragleave','drop']) {
    window.addEventListener(eventName,event => {
      if (!event.dataTransfer.types.includes('Files')) return
      if (byId('layersWindow')?.open) return
      event.stopImmediatePropagation()
      event.preventDefault()
      clearDrop()
      if (busy || eventName === 'dragleave' || document.querySelector('dialog[open]')) return
      const roll = rollZone?.contains(event.target)
      if (eventName === 'dragover') {
        ;(roll ? rollZone : dropZone).classList.add('ws-drop')
        return
      }
      const files = [...event.dataTransfer.files]
      if (!files.length) return
      query.value = kind.value = ''
      filter()
      ingest(files,!!roll).then(() => { if (roll) editInfo() })
    },true)
  }
  if (rollZone) byId('addRoll').title = 'Kéo tệp vào mục này để thêm B-roll'

  const player = studio ? byId('wsPlayer') : document.querySelector('.viewer')
  const button = document.createElement('button')
  button.id = 'wsFull'
  button.textContent = '⛶'
  button.title = 'Toàn màn hình (F)'
  button.setAttribute('aria-label',button.title)
  byId('seek').parentElement.append(button)
  byId('play').title = 'Phát / Dừng (Phím cách)'
  function sizePlayer() {
    const full = document.fullscreenElement === player
    button.setAttribute('aria-pressed',String(full))
    if (studio) {
      const [a,b] = byId('ratio').value.split(':').map(Number)
      player.style.setProperty('--ws-ratio',a/b)
    }
  }
  sizePlayer()
  document.addEventListener('fullscreenchange',sizePlayer)
  if (studio) new MutationObserver(sizePlayer).observe(byId('screen'),{attributes:true,attributeFilter:['style']})
  button.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await player.requestFullscreen()
    } catch {
      const message = 'Trình duyệt không cho phép toàn màn hình.'
      if (studio) notice(message)
      else status(message)
    }
  }
  byId('screen').ondblclick = () => button.click()
  document.addEventListener('keydown',event => {
    // A control that used the key for itself, such as a point of a speed curve, has the last word.
    if (event.defaultPrevented || busy || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        document.querySelector('dialog[open]') || event.target.closest('input,select,textarea,[contenteditable]') ||
        (studio ? byId('review').hidden : !cur())) return
    if (event.key === ' ' && event.target.closest('button,a,summary')) return
    const seek = byId('seek')
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      seek.valueAsNumber += event.key === 'ArrowLeft' ? -5 : 5
      seek.dispatchEvent(new Event('input'))
    } else if (event.key.toLowerCase() === 'f' || event.key === ' ') {
      if (!event.repeat) (event.key === ' ' ? byId('play') : button).click()
    } else return
    event.preventDefault()
  })
})()

