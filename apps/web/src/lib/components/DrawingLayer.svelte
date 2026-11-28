<script lang="ts">
  import { untrack } from 'svelte'
  import { drawing } from '#lib/drawing.svelte'
  import { ACCENT } from '#lib/theme'
  import Icon from '#lib/components/Icon.svelte'

  const INK = 'oklch(0.96 0.015 285)'
  const WIDTH = 2.5
  const PAD = 28
  const DRAG = 8

  type Point = { x: number; y: number }
  type Box = { x: number; y: number; w: number; h: number; s: number }

  let canvas: HTMLCanvasElement | null = $state(null)
  let taskbar: HTMLDivElement | null = $state(null)
  let strokes: Point[][] = []
  let current: Point[] | null = null
  let ctx: CanvasRenderingContext2D | null = null
  let compare = $state(false)
  let free = $state(false)
  let box = $state<Box | null>(null)
  let pos = $state<Point>({ x: 0, y: 0 })
  let vw = $state(0)
  let vh = $state(0)
  let barH = $state(56)
  let drag: { id: number; x: number; y: number; moved: boolean } | null = null
  let winDrag: { id: number; px: number; py: number; ox: number; oy: number } | null = null
  let swallow = false

  const geo = $derived.by(() => {
    const b = box
    if (!compare || !b) return null
    const ww = b.w * b.s
    const wh = b.h * b.s
    const wx = free ? clamp(pos.x, 8, Math.max(8, vw - ww - 8)) : Math.max(8, (vw - ww) / 2)
    const wy = free ? clamp(pos.y, 8, Math.max(8, vh - wh - 8)) : Math.max(8, vh - wh - barH - 20)
    return { ww, wh, wx, wy }
  })

  const panelStyle = $derived(
    geo ? `left:${geo.wx}px; top:${geo.wy}px; width:${geo.ww}px; height:${geo.wh}px;` : 'inset:0;',
  )

  const canvasStyle = $derived.by(() => {
    const base = `width:${vw}px; height:${vh}px; touch-action:none; -webkit-user-select:none;`
    const b = box
    if (!compare || !b) return `${base} left:0; top:0;`
    return `${base} left:${-b.x * b.s}px; top:${-b.y * b.s}px; transform:scale(${b.s}); transform-origin:0 0;`
  })

  function clamp(v: number, lo: number, hi: number): number {
    return Math.min(hi, Math.max(lo, v))
  }

  function centerPos(px: number, py: number): Point {
    const b = box
    if (!b) return { x: px, y: py }
    return { x: px - (b.w * b.s) / 2, y: py - (b.h * b.s) / 2 }
  }

  function bbox(): { minX: number; minY: number; maxX: number; maxY: number } | null {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const stroke of strokes) {
      for (const p of stroke) {
        minX = Math.min(minX, p.x)
        minY = Math.min(minY, p.y)
        maxX = Math.max(maxX, p.x)
        maxY = Math.max(maxY, p.y)
      }
    }
    return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null
  }

  function makeBox(): Box {
    const b = bbox()
    if (!b) {
      const w = 260
      const h = 200
      return { x: vw / 2 - w / 2, y: vh / 2 - h / 2, w, h, s: 1 }
    }
    const w = b.maxX - b.minX + PAD * 2
    const h = b.maxY - b.minY + PAD * 2
    const s = Math.min(1.6, (vw * 0.6) / w, (vh * 0.35) / h)
    return { x: b.minX - PAD, y: b.minY - PAD, w, h, s }
  }

  function enterCompare(isFree: boolean, px = 0, py = 0) {
    box = makeBox()
    compare = true
    free = isFree
    if (isFree) pos = centerPos(px, py)
  }

  function resize() {
    const el = canvas
    if (!el) return
    vw = window.innerWidth
    vh = window.innerHeight
    const dpr = window.devicePixelRatio || 1
    el.width = Math.max(1, Math.floor(vw * dpr))
    el.height = Math.max(1, Math.floor(vh * dpr))
    const c = el.getContext('2d')
    if (!c) return
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx = c
    if (compare) box = makeBox()
    redraw()
  }

  function setup(c: CanvasRenderingContext2D) {
    c.strokeStyle = INK
    c.fillStyle = INK
    c.lineWidth = WIDTH
    c.lineCap = 'round'
    c.lineJoin = 'round'
  }

  function redraw() {
    const c = ctx
    if (!c) return
    c.clearRect(0, 0, vw, vh)
    setup(c)
    for (const stroke of strokes) paint(stroke)
  }

  function paint(stroke: Point[]) {
    const c = ctx
    const first = stroke[0]
    if (!c || !first) return
    if (stroke.length === 1) {
      c.beginPath()
      c.arc(first.x, first.y, WIDTH / 2, 0, Math.PI * 2)
      c.fill()
      return
    }
    c.beginPath()
    c.moveTo(first.x, first.y)
    for (let i = 1; i < stroke.length; i++) c.lineTo(stroke[i]!.x, stroke[i]!.y)
    c.stroke()
  }

  function begin(x: number, y: number) {
    if (compare || !ctx) return
    current = [{ x, y }]
    strokes.push(current)
    paint(current)
  }

  function extend(x: number, y: number) {
    const c = ctx
    const prev = current?.[current.length - 1]
    if (!c || !current || !prev) return
    current.push({ x, y })
    setup(c)
    c.beginPath()
    c.moveTo(prev.x, prev.y)
    c.lineTo(x, y)
    c.stroke()
  }

  function withinToolbar(target: EventTarget | null): boolean {
    return target instanceof Node && !!taskbar?.contains(target)
  }

  function startWindowDrag(id: number, x: number, y: number) {
    if (!geo) return
    winDrag = { id, px: x, py: y, ox: geo.wx, oy: geo.wy }
    pos = { x: geo.wx, y: geo.wy }
    free = true
  }

  function moveWindowDrag(id: number, x: number, y: number) {
    if (!winDrag || winDrag.id !== id) return
    pos = { x: winDrag.ox + (x - winDrag.px), y: winDrag.oy + (y - winDrag.py) }
  }

  function endWindowDrag(id: number) {
    if (winDrag && winDrag.id === id) winDrag = null
  }

  function touchId(touch: Touch): number {
    return -(touch.identifier + 1)
  }

  function capture(e: PointerEvent) {
    try {
      canvas?.setPointerCapture(e.pointerId)
    } catch {}
  }

  function release(e: PointerEvent) {
    if (canvas?.hasPointerCapture(e.pointerId)) {
      try {
        canvas.releasePointerCapture(e.pointerId)
      } catch {}
    }
  }

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === 'touch') return
    capture(e)
    if (compare) {
      startWindowDrag(e.pointerId, e.clientX, e.clientY)
      return
    }
    begin(e.clientX, e.clientY)
  }

  function onPointerMove(e: PointerEvent) {
    if (e.pointerType === 'touch') return
    if (compare) {
      moveWindowDrag(e.pointerId, e.clientX, e.clientY)
      return
    }
    if (!current) return
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e]
    for (const ev of events) extend(ev.clientX, ev.clientY)
  }

  function onPointerUp(e: PointerEvent) {
    if (e.pointerType === 'touch') return
    release(e)
    if (compare) {
      endWindowDrag(e.pointerId)
      return
    }
    current = null
  }

  function onTouchStart(e: TouchEvent) {
    if (withinToolbar(e.target)) return
    const t = e.changedTouches[0]
    e.preventDefault()
    if (!t) return
    if (compare) startWindowDrag(touchId(t), t.clientX, t.clientY)
    else begin(t.clientX, t.clientY)
  }

  function onTouchMove(e: TouchEvent) {
    const t = e.changedTouches[0]
    if (!t) return
    e.preventDefault()
    if (compare) moveWindowDrag(touchId(t), t.clientX, t.clientY)
    else if (current) extend(t.clientX, t.clientY)
  }

  function onTouchEnd(e: TouchEvent) {
    const t = e.changedTouches[0]
    if (t) endWindowDrag(touchId(t))
    if (!withinToolbar(e.target)) e.preventDefault()
    current = null
  }

  function onTrack(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > DRAG) {
      drag.moved = true
      enterCompare(true, e.clientX, e.clientY)
    } else if (drag.moved) {
      pos = centerPos(e.clientX, e.clientY)
    }
  }

  function onCompareDown(e: PointerEvent) {
    swallow = false
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {}
  }

  function onCompareUp(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return
    swallow = drag.moved
    drag = null
  }

  function onCompareClick() {
    if (swallow) {
      swallow = false
      return
    }
    if (compare) {
      compare = false
      free = false
      winDrag = null
      return
    }
    enterCompare(false)
  }

  function clearAll() {
    strokes = []
    current = null
    compare = false
    free = false
    box = null
    redraw()
  }

  function activate() {
    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('orientationchange', resize)
    window.addEventListener('pointermove', onTrack)
    window.addEventListener('touchstart', onTouchStart, { capture: true, passive: false })
    window.addEventListener('touchmove', onTouchMove, { capture: true, passive: false })
    window.addEventListener('touchend', onTouchEnd, { capture: true, passive: false })
    window.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: false })
  }

  function deactivate() {
    window.removeEventListener('resize', resize)
    window.removeEventListener('orientationchange', resize)
    window.removeEventListener('pointermove', onTrack)
    window.removeEventListener('touchstart', onTouchStart, { capture: true })
    window.removeEventListener('touchmove', onTouchMove, { capture: true })
    window.removeEventListener('touchend', onTouchEnd, { capture: true })
    window.removeEventListener('touchcancel', onTouchEnd, { capture: true })
    strokes = []
    current = null
    ctx = null
    compare = false
    free = false
    box = null
    drag = null
    winDrag = null
  }

  $effect(() => {
    if (!drawing.active || !canvas) return
    untrack(activate)
    return () => untrack(deactivate)
  })

  $effect(() => {
    if (taskbar) barH = taskbar.offsetHeight
  })
</script>

{#if drawing.active}
  <div
    class="fixed z-[70] bg-ink-950 {compare
      ? 'overflow-hidden rounded-[14px] shadow-2xl ring-1 ring-ink-600'
      : ''}"
    style={panelStyle}
    role="dialog"
    aria-label="Drawing canvas"
  >
    <canvas
      bind:this={canvas}
      style={canvasStyle}
      class="absolute touch-none select-none {compare ? '' : 'cursor-crosshair'}"
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={onPointerUp}
      onpointercancel={onPointerUp}
    ></canvas>
  </div>

  <div class="taskbar" bind:this={taskbar}>
    <button type="button" class="btn btn-ghost px-3 py-2 text-xs" onclick={clearAll}>
      <Icon name="eraser" size={16} cls="text-ink-300" />
      Clear
    </button>
    <button
      type="button"
      class="btn touch-none px-3 py-2 text-xs {compare ? 'btn-accent' : 'btn-ghost'}"
      style="--accent: {ACCENT.azure}"
      aria-pressed={compare}
      onpointerdown={onCompareDown}
      onpointerup={onCompareUp}
      onpointercancel={onCompareUp}
      onclick={onCompareClick}
    >
      <Icon name="compare" size={16} />
      Compare
    </button>
    <button
      type="button"
      class="btn btn-ghost px-3 py-2 text-xs text-ember-300"
      onclick={() => drawing.toggleActive()}
    >
      <Icon name="x" size={16} cls="text-ember-400" />
      Close
    </button>
  </div>
{/if}

<style>
  .taskbar {
    position: fixed;
    z-index: 80;
    left: 50%;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 0.75rem);
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.4rem;
    border-radius: 16px;
    border: 1px solid color-mix(in oklab, var(--color-ink-700) 80%, transparent);
    background: color-mix(in oklab, var(--color-ink-850) 92%, transparent);
    box-shadow: 0 8px 24px -10px oklch(0.08 0.006 280 / 0.8);
  }
</style>
