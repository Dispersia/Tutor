<script lang="ts">
  import type { GuildView } from '#lib/guild'
  import {
    cellStyle,
    clampCell,
    edgeBoxStyle,
    edgeIsActive,
    edgeKey,
    edgeLineStyle,
    pieceStyle,
    roomBounds,
    roomMissingText,
    roomOutlineStyle,
    type MapEdgeRef,
    type MapSelection,
  } from '#lib/guildMap'

  interface Props {
    data: GuildView
    selection: MapSelection | null
    onSelectCell: (x: number, y: number) => void
    onSelectEdge: (edge: MapEdgeRef) => void
    onSelectRoom: (roomId: string) => void
    onSelectFurniture: (id: string) => void
  }

  let { data, selection, onSelectCell, onSelectEdge, onSelectRoom, onSelectFurniture }: Props =
    $props()

  const map = $derived(data.map)
  const furnitureMap = $derived(new Map(data.catalog.furniture.map((f) => [f.itemId, f])))
  const perimeter = $derived(perimeterEdges(map.rooms))
  const selectedRoomId = $derived(selection?.kind === 'room' ? selection.roomId : null)
  const selectedPieceId = $derived(selection?.kind === 'furniture' ? selection.id : null)
  const selectedEdgeKey = $derived(selection?.kind === 'edge' ? edgeKey(selection) : null)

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

  function recenter() {
    if (!vw || !vh || !map.rooms.length) return
    const b = roomBounds(map.rooms)
    const spanX = Math.max(2, b.maxX - b.minX)
    const spanY = Math.max(2, b.maxY - b.minY)
    cell = clampCell(Math.round(Math.min((vw - 48) / spanX, (vh - 48) / spanY)))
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
    } else if (pointers.size === 2) setupPinch()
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
    onSelectCell(Math.floor((p.x - panX) / cell), Math.floor((p.y - panY) / cell))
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

  function perimeterEdges(rooms: GuildView['map']['rooms']): MapEdgeRef[] {
    const out: MapEdgeRef[] = []
    const seen = new Set<string>()
    const add = (orientation: 'h' | 'v', x: number, y: number) => {
      const key = edgeKey({ orientation, x, y })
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

  function clickEdge(e: MouseEvent, edge: MapEdgeRef) {
    e.stopPropagation()
    onSelectEdge(edge)
  }

  function clickFurniture(e: MouseEvent, id: string) {
    e.stopPropagation()
    onSelectFurniture(id)
  }

  function clickRoomLabel(e: MouseEvent, roomId: string) {
    e.stopPropagation()
    onSelectRoom(roomId)
  }

  function roomActive(room: GuildView['map']['rooms'][number]): boolean {
    return room.active
  }

  function furnitureDimmed(p: GuildView['map']['furniture'][number]): boolean {
    const room = map.rooms.find((r) => r.id === p.roomId)
    return Boolean(room && !room.active)
  }

  function edgeDimmed(edge: MapEdgeRef): boolean {
    const kind = edgeKind(edge.orientation, edge.x, edge.y)
    return Boolean(kind && !edgeIsActive(map.rooms, edge))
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
            style="left:{x * cell}px;top:{y * cell}px;{cellStyle(
              room,
              map.floors[`${x},${y}`],
              cell,
            )}"
          ></div>
        {/each}
      {/each}
      <div
        class="pointer-events-none absolute z-10 rounded-sm border"
        style={roomOutlineStyle(room, cell, selectedRoomId === room.id)}
      >
        <button
          type="button"
          class="pointer-events-auto absolute top-0.5 left-0.5 max-w-[calc(100%-4px)] rounded bg-ink-950/85 px-1 py-0.5 text-left text-[10px] leading-tight font-semibold {roomActive(
            room,
          )
            ? 'text-jade-200'
            : 'text-ink-400'}"
          onclick={(e) => clickRoomLabel(e, room.id)}
        >
          <span class="block truncate">{room.icon} {room.name} {roomActive(room) ? '●' : '○'}</span>
          {#if !roomActive(room)}
            <span
              class="block text-[8px] leading-tight font-medium text-ember-300/70"
              title={roomMissingText(room)}
            >
              {roomMissingText(room)}
            </span>
          {/if}
        </button>
      </div>
    {/each}

    {#if selection && (selection.kind === 'cell' || selection.kind === 'empty')}
      <div
        class="pointer-events-none absolute z-20 border-2 border-seal-300"
        style="left:{selection.x * cell}px;top:{selection.y *
          cell}px;width:{cell}px;height:{cell}px;"
      ></div>
    {/if}

    {#each map.furniture as p (p.id)}
      {@const f = furnitureMap.get(p.itemId)}
      {#if f}
        <div
          class="pointer-events-none absolute z-30 p-0.5"
          style="{pieceStyle(p, cell, furnitureMap)}{furnitureDimmed(p)
            ? 'filter:grayscale(1);opacity:0.45;'
            : ''}"
        >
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

    {#each perimeter as edge (edgeKey(edge))}
      {@const kind = edgeKind(edge.orientation, edge.x, edge.y)}
      <button
        type="button"
        class="absolute z-20 flex items-center justify-center {edgeDimmed(edge)
          ? 'opacity-50'
          : ''}"
        style={edgeBoxStyle(edge, cell)}
        aria-label="Edge {edge.orientation} {edge.x},{edge.y} {kind ?? 'empty'}"
        aria-pressed={selectedEdgeKey === edgeKey(edge)}
        onclick={(e) => clickEdge(e, edge)}
      >
        <span class="pointer-events-none absolute rounded-full" style={edgeLineStyle(edge, kind)}
        ></span>
        {#if selectedEdgeKey === edgeKey(edge)}
          <span class="pointer-events-none absolute inset-0 rounded bg-seal-400/20"></span>
        {/if}
        {#if kind === 'door'}
          <span class="relative z-10 text-[9px] leading-none" aria-hidden="true">🚪</span>
        {/if}
      </button>
    {/each}
  </div>

  <div
    class="pointer-events-none absolute top-2 left-2 z-40 rounded-md border border-ink-700 bg-ink-950/85 px-1.5 py-0.5 text-[10px] text-ink-400"
  >
    {map.rooms.length} room{map.rooms.length === 1 ? '' : 's'} · {map.rooms.filter((r) => r.active)
      .length} active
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

<p class="mt-1 text-[10px] text-ink-500">
  Drag to pan · scroll or pinch to zoom · click a cell, wall edge or room label to pick what to do
  next.
</p>
