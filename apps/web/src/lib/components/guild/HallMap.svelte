<script lang="ts">
  import type { GuildView } from '#lib/guild'

  interface EdgeRef {
    orientation: 'h' | 'v'
    x: number
    y: number
  }

  interface Props {
    data: GuildView
    selectedRoomId: string | null
    paletteItem: string | null
    placingRoom: boolean
    selectedPieceId: string | null
    onCellClick: (x: number, y: number) => void
    onEdgeClick: (edge: EdgeRef) => void
    onSelectFurniture: (id: string) => void
  }

  let {
    data,
    selectedRoomId,
    paletteItem,
    placingRoom,
    selectedPieceId,
    onCellClick,
    onEdgeClick,
    onSelectFurniture,
  }: Props = $props()

  const MIN_CELL = 18
  const MAX_CELL = 72
  const map = $derived(data.map)
  const furnitureMap = $derived(new Map(data.catalog.furniture.map((f) => [f.itemId, f])))
  const perimeter = $derived(perimeterEdges(map.rooms))

  let cell = $state(36)
  let panX = $state(0)
  let panY = $state(0)
  let vw = $state(0)
  let vh = $state(0)
  let viewportEl = $state<HTMLDivElement | null>(null)
  let centered = $state(false)
  let dragging = $state(false)
  const pointers = new Map<number, { x: number; y: number }>()
  let dragStart: { x: number; y: number; panX: number; panY: number } | null = null
  let pinch: { distance: number; midX: number; midY: number } | null = null
  let suppressClick = false

  $effect(() => {
    if (centered || !vw || !vh || !map.rooms.length) return
    centered = true
    recenter()
  })

  $effect(() => {
    const el = viewportEl
    if (!el) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  })

  function clampCell(value: number): number {
    return Math.min(MAX_CELL, Math.max(MIN_CELL, value))
  }

  function roomBounds(rooms: GuildView['map']['rooms']) {
    const minX = Math.min(...rooms.map((r) => r.x))
    const minY = Math.min(...rooms.map((r) => r.y))
    const maxX = Math.max(...rooms.map((r) => r.x + r.w))
    const maxY = Math.max(...rooms.map((r) => r.y + r.h))
    return { minX, minY, maxX, maxY }
  }

  function recenter() {
    if (!vw || !vh || !map.rooms.length) return
    const b = roomBounds(map.rooms)
    const spanX = Math.max(2, b.maxX - b.minX)
    const spanY = Math.max(2, b.maxY - b.minY)
    const fit = Math.min((vw - 48) / spanX, (vh - 48) / spanY)
    cell = clampCell(Math.round(fit))
    panX = vw / 2 - ((b.minX + b.maxX) / 2) * cell
    panY = vh / 2 - ((b.minY + b.maxY) / 2) * cell
  }

  function zoomAt(px: number, py: number, factor: number) {
    const next = clampCell(cell * factor)
    if (next === cell) return
    const wx = (px - panX) / cell
    const wy = (py - panY) / cell
    cell = Math.round(next * 2) / 2
    panX = px - wx * cell
    panY = py - wy * cell
  }

  function zoomBy(factor: number) {
    zoomAt(vw / 2, vh / 2, factor)
  }

  function isButtonTarget(e: Event): boolean {
    return e.target instanceof Element && Boolean(e.target.closest('button'))
  }

  function localPoint(e: { clientX: number; clientY: number }) {
    const r = viewportEl?.getBoundingClientRect() ?? { left: 0, top: 0 }
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  function onPointerDown(e: PointerEvent) {
    if (isButtonTarget(e) || !viewportEl) return
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return
    viewportEl.setPointerCapture(e.pointerId)
    const p = localPoint(e)
    pointers.set(e.pointerId, p)
    if (pointers.size === 1) {
      dragStart = { x: p.x, y: p.y, panX, panY }
      pinch = null
      suppressClick = false
      dragging = false
    } else if (pointers.size === 2) {
      setupPinch()
    }
  }

  function setupPinch() {
    const pts = [...pointers.values()]
    if (pts.length < 2) return
    const a = pts[0]!
    const b = pts[1]!
    pinch = {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    }
    dragStart = null
  }

  function movePan(p: { x: number; y: number }) {
    if (!dragStart) return
    if (Math.hypot(p.x - dragStart.x, p.y - dragStart.y) <= 4) return
    dragging = true
    suppressClick = true
    panX = dragStart.panX + (p.x - dragStart.x)
    panY = dragStart.panY + (p.y - dragStart.y)
  }

  function movePinch() {
    const pts = [...pointers.values()]
    if (pts.length < 2) return
    const a = pts[0]!
    const b = pts[1]!
    const distance = Math.hypot(a.x - b.x, a.y - b.y)
    const midX = (a.x + b.x) / 2
    const midY = (a.y + b.y) / 2
    if (pinch && pinch.distance > 0) {
      zoomAt(midX, midY, distance / pinch.distance)
      panX += midX - pinch.midX
      panY += midY - pinch.midY
    }
    pinch = { distance, midX, midY }
    suppressClick = true
    dragging = true
  }

  function onPointerMove(e: PointerEvent) {
    if (!pointers.has(e.pointerId)) return
    const p = localPoint(e)
    pointers.set(e.pointerId, p)
    if (pointers.size >= 2) movePinch()
    else movePan(p)
  }

  function onPointerUp(e: PointerEvent) {
    pointers.delete(e.pointerId)
    if (viewportEl?.hasPointerCapture(e.pointerId)) viewportEl.releasePointerCapture(e.pointerId)
    if (pointers.size === 1) {
      const p = [...pointers.values()][0]!
      dragStart = { x: p.x, y: p.y, panX, panY }
      pinch = null
      return
    }
    if (pointers.size === 0) {
      dragStart = null
      pinch = null
      dragging = false
      setTimeout(() => (suppressClick = false), 0)
    }
  }

  function onViewportClick(e: MouseEvent) {
    if (suppressClick || isButtonTarget(e)) return
    suppressClick = false
    const p = localPoint(e)
    onCellClick(Math.floor((p.x - panX) / cell), Math.floor((p.y - panY) / cell))
  }

  function addRoomEdges(
    room: GuildView['map']['rooms'][number],
    add: (orientation: 'h' | 'v', x: number, y: number) => void,
  ) {
    for (let x = room.x; x < room.x + room.w; x++) {
      add('h', x, room.y)
      add('h', x, room.y + room.h)
    }
    for (let y = room.y; y < room.y + room.h; y++) {
      add('v', room.x, y)
      add('v', room.x + room.w, y)
    }
  }

  function perimeterEdges(rooms: GuildView['map']['rooms']): EdgeRef[] {
    const out: EdgeRef[] = []
    const seen = new Set<string>()
    const add = (orientation: 'h' | 'v', x: number, y: number) => {
      const key = `${orientation}:${x}:${y}`
      if (seen.has(key)) return
      seen.add(key)
      out.push({ orientation, x, y })
    }
    for (const room of rooms) addRoomEdges(room, add)
    return out
  }

  function edgeKind(orientation: 'h' | 'v', x: number, y: number) {
    return map.edges[`${orientation}:${x}:${y}`]
  }

  function cellBackground(room: GuildView['map']['rooms'][number], x: number, y: number): string {
    const floor = map.floors[`${x},${y}`]
    if (floor) return `background: color-mix(in oklab, ${floor} 38%, var(--color-ink-900));`
    return `background: color-mix(in oklab, ${room.color} 7%, transparent);`
  }

  function edgeBoxStyle(edge: EdgeRef): string {
    if (edge.orientation === 'h') {
      return `left:${edge.x * cell}px;top:${edge.y * cell}px;width:${cell}px;height:16px;transform:translateY(-50%);`
    }
    return `left:${edge.x * cell}px;top:${edge.y * cell}px;width:16px;height:${cell}px;transform:translateX(-50%);`
  }

  function edgeLineStyle(edge: EdgeRef): string {
    const base =
      edge.orientation === 'h'
        ? 'left:0;right:0;top:50%;height:5px;transform:translateY(-50%);'
        : 'top:0;bottom:0;left:50%;width:5px;transform:translateX(-50%);'
    const kind = edgeKind(edge.orientation, edge.x, edge.y)
    if (kind === 'wall') return base + 'background:var(--color-ink-500);'
    if (kind === 'door') return base + 'background:var(--color-brass-400);'
    return base + 'border:2px dashed color-mix(in oklab, var(--color-ink-500) 55%, transparent);'
  }

  function footprintOf(itemId: string, rotation: number): { w: number; h: number } {
    const f = furnitureMap.get(itemId)
    if (!f) return { w: 1, h: 1 }
    return rotation === 90 || rotation === 270 ? { w: f.h, h: f.w } : { w: f.w, h: f.h }
  }

  function pieceStyle(p: GuildView['map']['furniture'][number]): string {
    const fp = footprintOf(p.itemId, p.rotation)
    return `left:${p.x * cell}px;top:${p.y * cell}px;width:${fp.w * cell}px;height:${fp.h * cell}px;`
  }

  function clickEdge(e: MouseEvent, edge: EdgeRef) {
    e.stopPropagation()
    onEdgeClick(edge)
  }

  function clickFurniture(e: MouseEvent, id: string) {
    e.stopPropagation()
    onSelectFurniture(id)
  }

  function roomOutlineStyle(room: GuildView['map']['rooms'][number]): string {
    const selected = selectedRoomId === room.id
    const border = selected
      ? 'var(--color-seal-400)'
      : `color-mix(in oklab, ${room.color} 45%, var(--color-ink-700))`
    return `left:${room.x * cell}px;top:${room.y * cell}px;width:${room.w * cell}px;height:${room.h * cell}px;border-color:${border};`
  }
</script>

<div
  bind:this={viewportEl}
  bind:clientWidth={vw}
  bind:clientHeight={vh}
  class="guild-map-viewport {dragging ? 'is-dragging' : ''}"
  role="application"
  aria-label="Guild map"
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onpointercancel={onPointerUp}
  onclick={onViewportClick}
>
  <div
    class="guild-map-canvas pointer-events-none absolute inset-0"
    style="background-size:{cell}px {cell}px;background-position:{panX}px {panY}px;"
  ></div>

  <div class="absolute top-0 left-0" style="transform:translate({panX}px,{panY}px);">
    {#each map.rooms as room (room.id)}
      {#each Array(room.h) as _, dy (dy)}
        {#each Array(room.w) as _, dx (dx)}
          {@const x = room.x + dx}
          {@const y = room.y + dy}
          <div
            class="pointer-events-none absolute border border-ink-800/50"
            style="left:{x * cell}px;top:{y *
              cell}px;width:{cell}px;height:{cell}px;{cellBackground(room, x, y)}"
          ></div>
        {/each}
      {/each}
      <div
        class="pointer-events-none absolute z-10 rounded-sm border"
        style={roomOutlineStyle(room)}
      >
        <span
          class="absolute top-0.5 left-0.5 max-w-[calc(100%-4px)] truncate rounded bg-ink-950/80 px-1 text-[10px] font-semibold {room.active
            ? 'text-jade-200'
            : 'text-ink-300'}"
        >
          {room.icon}
          {room.name}
          {room.active ? '●' : '○'}
        </span>
      </div>
    {/each}

    {#each map.furniture as p (p.id)}
      {@const f = furnitureMap.get(p.itemId)}
      {#if f}
        <div class="pointer-events-none absolute z-30 p-0.5" style={pieceStyle(p)}>
          <button
            type="button"
            onclick={(e) => clickFurniture(e, p.id)}
            aria-label={`${f.name} at ${p.x},${p.y}`}
            class="pointer-events-auto flex h-full w-full items-center justify-center overflow-hidden rounded-md border text-xs {selectedPieceId ===
            p.id
              ? 'border-seal-200 shadow-[0_0_0_2px_color-mix(in_oklab,var(--color-seal-400)_55%,transparent)]'
              : 'border-ink-500/50'}"
            style="background: color-mix(in oklab, {p.swatch} 30%, var(--color-ink-900));"
          >
            <span
              class="leading-none"
              style="font-size:{Math.max(
                10,
                cell * 0.5,
              )}px;transform:rotate({p.rotation}deg) scaleX({p.flipped ? -1 : 1});"
              aria-hidden="true">{f.icon}</span
            >
          </button>
        </div>
      {/if}
    {/each}

    {#each perimeter as edge (`${edge.orientation}:${edge.x}:${edge.y}`)}
      {@const kind = edgeKind(edge.orientation, edge.x, edge.y)}
      <button
        type="button"
        class="absolute z-20 flex items-center justify-center {placingRoom || paletteItem
          ? 'pointer-events-none'
          : ''}"
        style={edgeBoxStyle(edge)}
        aria-label="Edge {edge.orientation} {edge.x},{edge.y} {kind ?? 'empty'}"
        onclick={(e) => clickEdge(e, edge)}
      >
        <span class="pointer-events-none absolute rounded-full" style={edgeLineStyle(edge)}></span>
        {#if kind === 'door'}
          <span class="relative z-10 text-[9px] leading-none" aria-hidden="true">🚪</span>
        {/if}
      </button>
    {/each}
  </div>

  <div class="absolute top-2 right-2 z-40 flex flex-col gap-1">
    <button
      type="button"
      class="guild-tool !min-h-8 !px-2 !py-1 text-xs"
      aria-label="Zoom in"
      onclick={() => zoomBy(1.25)}>+</button
    >
    <button
      type="button"
      class="guild-tool !min-h-8 !px-2 !py-1 text-xs"
      aria-label="Zoom out"
      onclick={() => zoomBy(0.8)}>−</button
    >
    <button
      type="button"
      class="guild-tool !min-h-8 !px-2 !py-1 text-[10px]"
      aria-label="Recenter map"
      onclick={recenter}>⌖</button
    >
  </div>
</div>

{#if placingRoom}
  <p class="mt-1 text-[11px] text-seal-300">
    Click the map to place the room's top-left corner — pan and zoom freely.
  </p>
{:else}
  <p class="mt-1 text-[11px] text-ink-500">
    Drag to pan · scroll or pinch to zoom · select a room to label it.
  </p>
{/if}
