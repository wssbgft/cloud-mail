/**
 * 页面进入动画编排。
 * 每次进入页面（含首次加载、路由切换）把页面内元素分成三类并逐条播放：
 *   - 文字元素：全部文字，一批批从下方滑出
 *   - 界面元素（非文字）：除左边栏外的全部界面，从右侧飞入
 *   - 类按钮（含按钮）：先从点扩大成按钮形状，按钮内部文字再从下方飞入
 *
 * 关键约束：两类元素不能互为祖先/后代，否则父级 transform 会带着子元素一起
 * 位移，文字的「从下滑出」会被界面块的「从右飞入」带成斜向飞入。
 * 因此界面块只取不含可见文字的装饰/布局容器，文字只取文本叶子且不嵌套。
 *
 * 用 class + CSS 变量 --pe-delay 控制，不改动 DOM 结构，不影响 keep-alive 缓存。
 */
const TEXT_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'a', 'li', 'label',
  'strong', 'em', 'small', 'td', 'th', 'button', 'blockquote', 'code', 'pre'
])
const SKIP_TAGS = new Set([
  'svg', 'path', 'script', 'style', 'br', 'hr', 'img', 'canvas',
  'input', 'textarea', 'select', 'option', 'video', 'audio'
])
// 安全上限（防止极端页面卡死），实际页数远小于此
const MAX_TEXT = 600
const MAX_UI = 160
// 文字：每 5 条一批，批间 100ms、批内 25ms，最多 14 批；
// 逐条感明显，同时保证「全部文字」在 ~1.6s 内全部起步
const TEXT_START = 120
const TEXT_BATCH = 5
const TEXT_BATCH_STEP = 100
const TEXT_IN_BATCH_STEP = 25
const MAX_TEXT_BATCH = 14
// 界面：整体一起从右飞入，只做轻微错峰，最多 12 档
const UI_STEP = 40
const MAX_UI_DELAY_STEPS = 12
// 类按钮（含按钮）：先从一个点扩大成按钮形状，然后按钮里的文字从下方飞入
const BTN_SELECTOR = [
  'button',
  '[role="button"]',
  '.el-button',
  '[class*="-button"]',
  '.icon-item',
  'svg.icon',
  'a.dl-btn',
  '.back-btn'
].join(',')
const MAX_BTN = 60
const BTN_START = 90
const BTN_STEP = 50
const MAX_BTN_DELAY_STEPS = 10
// 按钮文字晚于按钮本身开始：等按钮基本扩成形状后再从下方飞入，逐条错峰
const BTN_TEXT_DELAY = 600
const BTN_TEXT_STEP = 60

function isBtnLike(el) {
  if (el.nodeType !== 1 || typeof el.matches !== 'function') return false
  // 「统一发送邮件」等交互后才出现的按钮由自身过渡动画控制，不参与入场编排
  if (el.classList.contains('batch-send-btn') || el.closest('.batch-send-enter-active, .batch-send-leave-active')) return false
  return el.matches(BTN_SELECTOR)
}

const inAside = el => !!el.closest('aside, .aside, .el-aside')

// ---- 按钮预置起始态 ----
// 首屏数据加载等待期间（闸门关闭），按钮在 DOM 插入的同一微任务里就先以
// 「一个点」的形态隐身（.pe-arm）。这样按钮不会先以完整形态显示一帧、
// 数据就绪后再缩小再放大；真正开播时只做「点 → 按钮」的扩大。
const ARM_CLASS = 'pe-arm'
let armSafetyTimer

function armBtn(el) {
  if (!(el instanceof Element)) return
  if (el.classList.contains(ARM_CLASS) || el.classList.contains('pe-btn')) return
  if (el.closest && el.closest('.pe-btn, .pe-btn-wrap')) return
  if (inAside(el)) return
  if (el.querySelector && el.querySelector(BTN_SELECTOR)) return // 只要最内层按钮
  const cs = getComputedStyle(el)
  if (cs.display === 'none' || cs.visibility === 'hidden') return
  if (cs.position === 'fixed' || cs.position === 'sticky') return
  el.classList.add(ARM_CLASS)
  if (!armSafetyTimer) {
    // 极端情况下（页面一直没进播放流程）也不能让按钮永远隐身
    armSafetyTimer = setTimeout(() => {
      armSafetyTimer = null
      releaseArms()
    }, 22000)
  }
}

function armButtonsIn(node) {
  if (!(node instanceof Element)) return
  if (isBtnLike(node)) armBtn(node)
  if (node.querySelectorAll) node.querySelectorAll(BTN_SELECTOR).forEach(armBtn)
}

/** 释放预置态；传 keep 集合时保留集合内的（即将播放的按钮，由 applyBtn 原子切换） */
function releaseArms(keep) {
  document.querySelectorAll('.' + ARM_CLASS).forEach(el => {
    if (keep && keep.has(el)) return
    el.classList.remove(ARM_CLASS)
  })
}

function releaseAllArms() {
  releaseArms()
  clearTimeout(armSafetyTimer)
  armSafetyTimer = null
}

/** 按钮内的文字从下方飞入：纯文本节点临时包一层 span 承载 transform，元素文字叶子直接加类 */
function dressBtnText(btn, baseDelay) {
  let k = 0
  const dress = el => {
    el.classList.add('pe-btn-text')
    el.style.setProperty('--pe-delay', `${baseDelay + k * BTN_TEXT_STEP}ms`)
    k++
  }
  // 直接文本节点（如 <button>确定</button>）
  for (const n of [...btn.childNodes]) {
    if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim()) {
      const span = document.createElement('span')
      span.className = 'pe-btn-wrap'
      n.parentNode.insertBefore(span, n)
      span.appendChild(n)
      dress(span)
    }
  }
  // 元素子级里的文字叶子（如 <button><svg/><span>下载客户端</span></button>）
  for (const child of btn.querySelectorAll('*')) {
    if (!(child instanceof HTMLElement)) continue
    if (child.closest('.pe-btn-wrap')) continue
    if (child.children.length === 0 && (child.textContent || '').trim()) dress(child)
  }
}

function applyBtn(btn, delay) {
  // 去掉预置态与加动画类必须同步完成：一帧之内从「点」切入动画起点，不会闪完整按钮
  btn.classList.remove(ARM_CLASS)
  btn.classList.add('pe-btn')
  btn.style.setProperty('--pe-delay', `${delay}ms`)
  dressBtnText(btn, delay + BTN_TEXT_DELAY)
}

function unwrapBtnText() {
  document.querySelectorAll('.pe-btn-wrap').forEach(span => {
    const parent = span.parentNode
    if (!parent) return
    while (span.firstChild) parent.insertBefore(span.firstChild, span)
    parent.removeChild(span)
  })
}

let clearTimer
let lastPlay = 0
let lastPath = ''
let bootObserver
let bootTimer
let freshTimer

// 编排范围覆盖整个布局（含头部、内容区、页面），左边栏内部另作排除
const rootOf = () => document.querySelector('.layout')
  || document.querySelector('.page-view')
  || document.querySelector('#app > *')

function visible(el, st) {
  // 预置态下按钮被我们缩成一个点且 opacity 0，判定可见性时要按原始布局尺寸来
  const armed = el.classList && el.classList.contains(ARM_CLASS)
  if (st.display === 'none' || st.visibility === 'hidden' || (!armed && st.opacity === '0')) return false
  // fixed / sticky 元素做 transform 会改变定位基准，跳过以免破坏布局
  if (st.position === 'fixed' || st.position === 'sticky') return false
  if (armed) return el.offsetWidth >= 2 && el.offsetHeight >= 2
  const r = el.getBoundingClientRect()
  return r.width >= 2 && r.height >= 2
}

/** 元素祖先链上已选入某集合的数量（只向上看 6 层，避免 O(n²)） */
function ancestorCount(el, set, root) {
  let n = 0
  let p = el.parentElement
  let d = 0
  while (p && p !== root && d < 6) {
    if (set.has(p)) n++
    p = p.parentElement
    d++
  }
  return n
}

function textDelay(i) {
  return TEXT_START
    + Math.min(Math.floor(i / TEXT_BATCH), MAX_TEXT_BATCH) * TEXT_BATCH_STEP
    + (i % TEXT_BATCH) * TEXT_IN_BATCH_STEP
}

let runId = 0

// ---- 首屏内容加载闸门 ----
// 收件箱列表等数据是异步拉的：若不等数据渲染进 DOM 就编排，动画会先播在骨架/壳子上，
// 列表回来时动画已结束（或被替换掉），用户看到的就是「刚进去文字动画被卡掉」。
// 内容组件开始拉取首屏数据时 beginContentLoad()，渲染完成时 endContentLoad()；
// 编排在闸门关闭期间一律不启动，等闸门打开再播。
let pendingLoads = 0
const idleWaiters = new Set()

export function beginContentLoad() {
  pendingLoads++
}

export function endContentLoad() {
  pendingLoads = Math.max(0, pendingLoads - 1)
  if (pendingLoads !== 0) return
  const waiters = [...idleWaiters]
  idleWaiters.clear()
  waiters.forEach(fn => fn())
}

function clear(keepArms) {
  runId++
  document.querySelectorAll('.pe-text,.pe-ui,.pe-btn,.pe-btn-text').forEach(el => {
    el.classList.remove('pe-text', 'pe-ui', 'pe-btn', 'pe-btn-text')
    el.style.removeProperty('--pe-delay')
    el.style.removeProperty('--pe-x')
  })
  if (!keepArms) releaseAllArms()
  unwrapBtnText()
  document.body.classList.remove('pe-active')
}

export function playPageEnter() {
  const root = rootOf() || document.getElementById('app')
  // 页面内容还没渲染出来时绝不「空播」：否则节流状态与 pe-active 被置位、
  // clearTimer 启动，等真正内容出现后反而不会再编排（首次进入没动画的根因）
  if (!root || textLen(root) < 12) return

  // 同一路径短时间内重复调用会重播闪烁；换页时不受此限制
  const now = Date.now()
  const path = location.pathname
  if (now - lastPlay < 400 && lastPath === path) return
  lastPlay = now
  lastPath = path

  // 保留按钮预置态直到扫描完成：避免清除旧类期间按钮以完整形态闪一帧
  clear(true)
  clearTimeout(clearTimer)

  // 首次编排时同步放一道主题色扫光，给出明确的「刚进入」视觉信号；
  // 只做一次，不干扰后续切页由 main/index.vue 管理的 page-switching
  if (!sweptOnce) {
    sweptOnce = true
    document.body.classList.add('page-switching')
    setTimeout(() => document.body.classList.remove('page-switching'), 900)
  }

  document.body.classList.add('pe-active')

  const texts = []
  const uis = []
  const btns = []
  const textSet = new Set()
  const uiSet = new Set()
  const btnSet = new Set()

  // 预筛（减少逐元素样式/布局读取，刷新瞬间的长任务主要来自这里）：
  //  - 左边栏子树：按钮与界面块跳过（文字保持原有行为）
  //  - 类按钮一次查出，只保留最内层；记下按钮的祖先容器，包着按钮的界面块不整体飞
  const asideNodes = new Set(root.querySelectorAll('aside, aside *, .aside, .aside *, .el-aside, .el-aside *'))
  const btnMatches = []
  for (const b of root.querySelectorAll(BTN_SELECTOR)) {
    if (!asideNodes.has(b)) btnMatches.push(b)
  }
  const btnAncestors = new Set()
  for (const b of btnMatches) {
    let p = b.parentElement
    let d = 0
    while (p && p !== root && d < 12) {
      btnAncestors.add(p)
      p = p.parentElement
      d++
    }
  }
  const btnAll = new Set()
  for (const b of btnMatches) if (!btnAncestors.has(b)) btnAll.add(b)

  for (const el of root.querySelectorAll('*')) {
    const isBtn = btnAll.has(el)
    if (!isBtn) {
      if (!(el instanceof HTMLElement)) continue
      if (SKIP_TAGS.has(el.tagName.toLowerCase())) continue
    }

    // 先用文本/结构粗分类：带文字的普通容器（既非文字叶子也非空界面块）
    // 直接跳过，不再对它调用 getComputedStyle / getBoundingClientRect
    const kids = el.children.length
    const ownText = (el.textContent || '').trim()
    let kind = 0 // 1 = 文字，2 = 界面块
    if (!isBtn) {
      const tag = el.tagName.toLowerCase()
      const leafText = kids === 0 && ownText.length > 0
      const tagText = TEXT_TAGS.has(tag) && kids <= 2 && ownText.length > 0 && ownText.length <= 40
      if (leafText || tagText) kind = 1
      else if (ownText.length === 0) kind = 2
      if (!kind) continue
    }

    let depth = 0
    if (isBtn) {
      // 类按钮单独成组：先扩成按钮形状再让内部文字飞入，不再按普通文字/界面块处理
      if (btns.length >= MAX_BTN) continue
      if (ancestorCount(el, btnSet, root) > 0 || ancestorCount(el, textSet, root) > 0
        || ancestorCount(el, uiSet, root) > 0) continue
    } else if (kind === 1) {
      // 文字之间不嵌套、文字不在界面块/按钮内，避免 transform 叠加把方向带偏
      if (texts.length >= MAX_TEXT) continue
      if (ancestorCount(el, textSet, root) > 0 || ancestorCount(el, uiSet, root) > 0
        || ancestorCount(el, btnSet, root) > 0) continue
    } else {
      // 左边栏及其后代不参与界面飞入（左边栏保持静止）
      if (uis.length >= MAX_UI || asideNodes.has(el)) continue
      // 不含已选文字块/按钮；界面块最多嵌套 3 层，避免位移叠加过远
      if (btnAncestors.has(el)) continue
      depth = ancestorCount(el, uiSet, root)
      if (ancestorCount(el, textSet, root) > 0 || ancestorCount(el, btnSet, root) > 0 || depth >= 3) continue
    }

    // 只有真正可能入选的元素才解析样式与尺寸
    const cs = getComputedStyle(el)
    if (!isBtn && cs.display === 'inline') continue // inline 元素 transform 无效
    if (!visible(el, cs)) continue

    if (isBtn) {
      btns.push({ el })
      btnSet.add(el)
    } else if (kind === 1) {
      texts.push(el)
      textSet.add(el)
    } else {
      uis.push({ el, depth })
      uiSet.add(el)
    }
  }

  // 没被选中播放的预置按钮立即恢复显示；选中的保持「点」态，由 applyBtn 原子切入动画
  releaseArms(btnSet)

  // 写入 class / 内联变量：元素多时分帧切片，避免一次长任务阻塞主线程
  const id = ++runId
  const jobs = []
  // 文字先写入：分帧切片时第一帧就是文字，保证「一开始进入」文字先滑出
  texts.forEach((el, i) => jobs.push(() => {
    el.classList.add('pe-text')
    el.style.setProperty('--pe-delay', `${textDelay(i)}ms`)
  }))
  // 类按钮：先扩大成按钮形状，再把内部文字从下方送进来
  btns.forEach(({ el }, i) => jobs.push(() => {
    applyBtn(el, BTN_START + Math.min(i, MAX_BTN_DELAY_STEPS) * BTN_STEP)
  }))
  uis.forEach(({ el, depth }, i) => jobs.push(() => {
    el.classList.add('pe-ui')
    el.style.setProperty('--pe-delay', `${Math.min(i, MAX_UI_DELAY_STEPS) * UI_STEP}ms`)
    // 外层 220px，逐层递减，叠加后总位移可控且层次分明
    el.style.setProperty('--pe-x', `${[220, 100, 55][depth] || 220}px`)
  }))
  const write = k => {
    if (id !== runId) return // 期间已切页 / 被 clear，停止写入
    const end = Math.min(k + 60, jobs.length)
    for (; k < end; k++) jobs[k]()
    if (k < jobs.length) setTimeout(() => write(k), 0)
  }
  write(0)

  const lastText = texts.length ? textDelay(texts.length - 1) : 0
  const lastUi = uis.length ? Math.min(uis.length - 1, MAX_UI_DELAY_STEPS) * UI_STEP : 0
  const lastBtn = btns.length
    ? BTN_START + Math.min(btns.length - 1, MAX_BTN_DELAY_STEPS) * BTN_STEP + BTN_TEXT_DELAY + BTN_TEXT_STEP
    : 0
  clearTimer = setTimeout(clear, Math.max(lastText, lastUi, lastBtn) + 1000)
}

/**
 * 内容是否真正渲染出来了。
 * 用整体文本长度，不依赖 DOM 扫描顺序/元素上限：真实页面（已登录、有邮件数据）
 * 元素上千，前几百个常是布局骨架，若用「前 240 个元素里凑够 N 个文字叶子」
 * 判就绪会误判成未就绪，导致首次进入永远不编排 → 刚进去没动画。
 */
function textLen(root) {
  return root ? (root.textContent || '').trim().length : 0
}

/** 编排启动后，异步数据才到达的新文字/新界面块也补上入场（不重播已有元素、不闪烁） */
function watchNewNodes(root) {
  bootObserver?.disconnect()
  clearTimeout(bootTimer)
  clearTimeout(freshTimer)
  const seen = new WeakSet()
  const pending = new Set()

  // 只检查 MutationRecord 里新增的节点及其子树，不再每次全量扫描 .layout，
  // 避免切页时 DOM 频繁变化引发反复全量遍历（卡顿主因之一）。
  bootObserver = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'childList') {
        for (const n of r.addedNodes) {
          if (n.nodeType === 1) {
            pending.add(n)
            // 同一微任务里先给新按钮置「点」态（早于浏览器绘制），补播时再扩大
            armButtonsIn(n)
          }
        }
      } else if (r.type === 'characterData' && r.target.parentElement) {
        pending.add(r.target.parentElement)
      }
    }
    if (!pending.size) return
    clearTimeout(freshTimer)
    freshTimer = setTimeout(() => {
      const freshText = []
      const freshUI = []
      const freshBtn = []
      // 已按按钮处理（含内部文字）的节点子树，避免再被文字/界面块重复挑中
      const skip = new WeakSet()
      const skipped = el => {
        let p = el
        while (p && p !== root) {
          if (skip.has(p)) return true
          p = p.parentElement
        }
        return false
      }
      const markSubtree = el => {
        skip.add(el)
        if (el.querySelectorAll) for (const c of el.querySelectorAll('*')) skip.add(c)
      }
      const check = el => {
        if (seen.has(el) || skipped(el) || !(el instanceof HTMLElement || el instanceof SVGElement)) return
        seen.add(el)
        const btnLike = isBtnLike(el)
        if (!btnLike && !(el instanceof HTMLElement)) return
        const cs = getComputedStyle(el)
        if (!visible(el, cs)) return
        if (btnLike) {
          if (freshBtn.length < MAX_BTN && !inAside(el)
            && !(el.querySelector && el.querySelector(BTN_SELECTOR))
            && !el.closest('.pe-text,.pe-ui,.pe-btn')) {
            freshBtn.push(el)
            markSubtree(el)
          }
          return
        }
        if (cs.display === 'inline') return
        if (el.closest('.pe-text,.pe-ui,.pe-btn')) return
        const ownText = (el.textContent || '').trim()
        if (el.children.length === 0 && ownText) {
          if (freshText.length < MAX_TEXT) freshText.push(el)
        } else if (ownText.length === 0 && !inAside(el)) {
          // 数据到达后 Vue 重建的界面块也要从右飞入，否则首屏「界面直接冒出来」
          if (freshUI.length < MAX_UI && !(el.querySelector && el.querySelector(BTN_SELECTOR))) freshUI.push(el)
        }
      }
      for (const node of pending) {
        check(node)
        if (node.querySelectorAll) {
          for (const child of node.querySelectorAll('*')) check(child)
        }
      }
      pending.clear()
      // 未被选中补播的预置按钮立刻恢复，不能一直隐身
      releaseArms(new Set(freshBtn))
      if (!freshText.length && !freshUI.length && !freshBtn.length) return
      freshText.forEach((el, i) => {
        el.classList.add('pe-text')
        el.style.setProperty('--pe-delay', `${textDelay(i)}ms`)
      })
      freshBtn.forEach((el, i) => applyBtn(el, BTN_START + Math.min(i, MAX_BTN_DELAY_STEPS) * BTN_STEP))
      // 界面块不能包住刚补播的文字/按钮，否则父级 transform 会把它们一起横向拖走
      freshUI.filter(el => !el.querySelector('.pe-text,.pe-btn')).forEach((el, i) => {
        el.classList.add('pe-ui')
        el.style.setProperty('--pe-delay', `${Math.min(i, MAX_UI_DELAY_STEPS) * UI_STEP}ms`)
        el.style.setProperty('--pe-x', '100px')
      })
      document.body.classList.add('pe-active')
      clearTimeout(clearTimer)
      const lastText = freshText.length ? textDelay(freshText.length - 1) : 0
      clearTimer = setTimeout(clear, Math.max(lastText, freshUI.length * UI_STEP) + 900)
    }, 150)
  })
  bootObserver.observe(root, { childList: true, subtree: true, characterData: true })
  bootTimer = setTimeout(() => { bootObserver?.disconnect(); pending.clear() }, 4000)
}

let readyObserver
let idleTimer
let verifyTimer
let fallbackTimer
let sweptOnce = false

/**
 * 等页面内容真正渲染后再编排。
 * 等待条件：
 *   1) 布局骨架出现且文本足够（MutationObserver，不靠固定短超时）
 *   2) 页面首屏接口请求全部落定（axios 拦截器 / email-scroll 显式闸门）
 * 条件满足后再延迟一小会儿复核请求计数，确认没有「刚刚发出还没登记」的请求，
 * 才真正开播，保证「先加载好页面内容，再飞入」。
 */
export function playPageEnterWhenReady() {
  readyObserver?.disconnect()
  clearTimeout(idleTimer)
  clearTimeout(verifyTimer)
  clearTimeout(fallbackTimer)
  idleWaiters.clear()
  let done = false

  let attemptTimer = 0
  let lastAttempt = 0
  const stop = () => {
    done = true
    readyObserver?.disconnect()
    clearTimeout(idleTimer)
    clearTimeout(verifyTimer)
    clearTimeout(fallbackTimer)
    clearTimeout(attemptTimer)
    attemptTimer = 0
    idleWaiters.clear()
  }

  const start = () => {
    if (done) return
    stop()
    playPageEnter()
    const r = rootOf()
    if (r) watchNewNodes(r)
  }

  // 请求登记是异步的（axios 请求拦截器走 Promise 链，晚于同一帧的 DOM 变化回调），
  // 所以条件表面满足后要等一小会儿复核，避免刚好漏掉 onMounted 里刚发出的首屏请求。
  const armVerify = () => {
    if (done || verifyTimer) return
    verifyTimer = setTimeout(() => {
      verifyTimer = null
      if (done) return
      const root = rootOf()
      if (!root || textLen(root) < 20) return
      if (pendingLoads > 0) {
        idleWaiters.add(onIdle)
        return
      }
      start()
    }, 40)
  }

  const onIdle = () => {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => {
      if (done) return
      if (pendingLoads > 0) {
        // 链式请求（先 A 后 B）会再次占用：继续等下一轮空闲
        idleWaiters.add(onIdle)
        return
      }
      armVerify()
    }, 60)
  }

  const attempt = () => {
    if (done) return false
    // 数据还在加载（闸门关闭）：直接返回，不再做 DOM 读取与文本统计，
    // 避免加载期间每次 DOM 变动都全量读 textContent 造成卡顿
    if (pendingLoads > 0) return false
    const root = rootOf()
    if (!root || textLen(root) < 20) return false
    armVerify()
    return true
  }

  // 加载期间 DOM 变动很频繁：对 attempt 做 80ms 节流（前沿 + 末尾补一次），
  // 不再每个 MutationObserver 回调都做一次根查询 + 全量文本统计
  const scheduleAttempt = () => {
    if (done) return
    const now = performance.now()
    if (now - lastAttempt >= 80) {
      lastAttempt = now
      attempt()
      return
    }
    if (attemptTimer) return
    attemptTimer = setTimeout(() => {
      attemptTimer = 0
      if (done) return
      lastAttempt = performance.now()
      attempt()
    }, 80)
  }

  // 首次进入：页面上可能已有按钮先于观察器渲染出来，先统一置为「点」态。
  // 路由切换时不能这么做——旧页面正在离场过渡，隐藏它的按钮会闪。
  if (!sweptOnce) armButtonsIn(document.body || document.documentElement)

  const readyMutations = records => {
    for (const r of records) {
      if (r.type === 'childList') {
        for (const n of r.addedNodes) {
          if (n.nodeType === 1) armButtonsIn(n)
        }
      }
    }
    scheduleAttempt()
  }
  readyObserver = new MutationObserver(readyMutations)
  // 也监听 characterData：Vue 可能先建好空骨架、再填充文本，
  // 只观察 childList 会漏掉这种情形，导致编排一直等到兜底才播
  readyObserver.observe(document.body || document.documentElement,
    { childList: true, subtree: true, characterData: true })

  if (pendingLoads > 0) idleWaiters.add(onIdle)

  // 兜底：请求异常悬挂时也不能让页面永远没有动画；累计等待过久后强制放行
  let waited = 0
  const fallback = () => {
    if (done) return
    if (pendingLoads > 0) {
      waited += 1500
      if (waited >= 15000) {
        pendingLoads = 0
        idleWaiters.clear()
        armVerify()
        return
      }
    }
    fallbackTimer = setTimeout(fallback, 1500)
  }
  fallbackTimer = setTimeout(fallback, 5000)

  scheduleAttempt()
}
