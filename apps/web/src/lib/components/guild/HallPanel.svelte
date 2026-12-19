<script lang="ts">
  import { ACCENT, accentStyle } from '#lib/theme'
  import {
    buildGuildRoom,
    saveGuildLayout,
    upgradeGuildRoom,
    type GuildPlacement,
    type GuildView,
    type RoomViewDTO,
  } from '#lib/guild'
  import RoomDesigner from './RoomDesigner.svelte'

  interface Props {
    data: GuildView
    onRefresh: () => Promise<void>
  }

  let { data, onRefresh }: Props = $props()

  let draft = $state<Record<string, GuildPlacement[]>>({})
  let lastSig = ''
  let dirty = $state(false)
  let selectedRoomId = $state('')
  let paletteItem = $state<string | null>(null)
  let selectedPieceId = $state<string | null>(null)
  let undoStack = $state<GuildPlacement[][]>([])
  let redoStack = $state<GuildPlacement[][]>([])
  let busy = $state(false)
  let error = $state('')

  const furnitureMap = $derived(new Map(data.catalog.furniture.map((f) => [f.itemId, f])))
  const selectedRoom = $derived(
    data.rooms.find((r) => r.id === selectedRoomId) ?? data.rooms[0] ?? null,
  )
  const greatHallTier = $derived(data.rooms.find((r) => r.id === 'great_hall')?.tier ?? 1)
  const roomPlacements = $derived(selectedRoom ? (draft[selectedRoom.id] ?? []) : [])
  const selectedPiece = $derived(
    selectedPieceId ? (roomPlacements.find((p) => p.id === selectedPieceId) ?? null) : null,
  )
  const placedCounts = $derived.by(() => {
    const counts = new Map<string, number>()
    for (const list of Object.values(draft)) {
      for (const p of list) counts.set(p.itemId, (counts.get(p.itemId) ?? 0) + 1)
    }
    return counts
  })

  $effect(() => {
    const sig = data.rooms
      .map((r) => `${r.id}:${r.built}:${r.tier}:${JSON.stringify(r.placements)}`)
      .join('|')
    if (sig === lastSig) return
    lastSig = sig
    draft = Object.fromEntries(data.rooms.map((r) => [r.id, r.placements.map((p) => ({ ...p }))]))
    dirty = false
    undoStack = []
    redoStack = []
    if (!data.rooms.some((r) => r.id === selectedRoomId && r.built)) {
      selectedRoomId = data.rooms.find((r) => r.built)?.id ?? data.rooms[0]?.id ?? ''
    }
  })

  function footprintOf(itemId: string, rotation: number): { w: number; h: number } {
    const f = furnitureMap.get(itemId)
    if (!f) return { w: 1, h: 1 }
    return rotation === 90 || rotation === 270 ? { w: f.h, h: f.w } : { w: f.w, h: f.h }
  }

  function cellsOf(p: GuildPlacement): { x: number; y: number }[] {
    const { w, h } = footprintOf(p.itemId, p.rotation)
    const cells: { x: number; y: number }[] = []
    for (let dy = 0; dy < h; dy++)
      for (let dx = 0; dx < w; dx++) cells.push({ x: p.x + dx, y: p.y + dy })
    return cells
  }

  function overlaps(room: RoomViewDTO, list: GuildPlacement[], candidate: GuildPlacement): boolean {
    const occupied = new Set<string>()
    for (const p of list) {
      if (p.id === candidate.id) continue
      for (const c of cellsOf(p)) occupied.add(`${c.x},${c.y}`)
    }
    const { w, h } = footprintOf(candidate.itemId, candidate.rotation)
    if (candidate.x < 0 || candidate.y < 0) return true
    if (candidate.x + w > room.width || candidate.y + h > room.height) return true
    return cellsOf(candidate).some((c) => occupied.has(`${c.x},${c.y}`))
  }

  function snapshot() {
    if (!selectedRoom) return
    undoStack = [...undoStack.slice(-19), (draft[selectedRoom.id] ?? []).map((p) => ({ ...p }))]
    redoStack = []
    dirty = true
  }

  function setRoomList(list: GuildPlacement[]) {
    if (!selectedRoom) return
    draft = { ...draft, [selectedRoom.id]: list }
  }

  function moveSelected(x: number, y: number) {
    if (!selectedRoom || !selectedPiece) return
    const list = draft[selectedRoom.id] ?? []
    const candidate = { ...selectedPiece, x, y }
    if (overlaps(selectedRoom, list, candidate)) return
    snapshot()
    setRoomList(list.map((p) => (p.id === selectedPiece.id ? candidate : p)))
  }

  function newPlacement(itemId: string, x: number, y: number): GuildPlacement {
    const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
    const swatch = data.catalog.swatches[0] ?? '#c98a5e'
    return { id, itemId, x, y, rotation: 0, flipped: false, swatch }
  }

  function hasSpare(itemId: string): boolean {
    return (placedCounts.get(itemId) ?? 0) < (data.inventory[itemId] ?? 0)
  }

  function placeNew(x: number, y: number) {
    if (!selectedRoom || !paletteItem) return
    if (!hasSpare(paletteItem)) {
      error = `no spare ${furnitureMap.get(paletteItem)?.name ?? paletteItem} — craft one first`
      return
    }
    const list = draft[selectedRoom.id] ?? []
    const candidate = newPlacement(paletteItem, x, y)
    if (overlaps(selectedRoom, list, candidate)) return
    snapshot()
    setRoomList([...list, candidate])
    selectedPieceId = candidate.id
    paletteItem = null
    error = ''
  }

  function placeAt(x: number, y: number) {
    if (selectedPiece) moveSelected(x, y)
    else placeNew(x, y)
  }

  function selectPiece(p: GuildPlacement) {
    selectedPieceId = p.id
    paletteItem = null
  }

  function mutateSelected(patch: Partial<GuildPlacement>) {
    if (!selectedRoom || !selectedPiece) return
    const list = draft[selectedRoom.id] ?? []
    let candidate = { ...selectedPiece, ...patch }
    const fp = footprintOf(candidate.itemId, candidate.rotation)
    if (candidate.x + fp.w > selectedRoom.width)
      candidate = { ...candidate, x: Math.max(0, selectedRoom.width - fp.w) }
    if (candidate.y + fp.h > selectedRoom.height)
      candidate = { ...candidate, y: Math.max(0, selectedRoom.height - fp.h) }
    if (overlaps(selectedRoom, list, candidate)) return
    snapshot()
    setRoomList(list.map((p) => (p.id === candidate.id ? candidate : p)))
  }

  function rotateSelected() {
    if (selectedPiece) mutateSelected({ rotation: (selectedPiece.rotation + 90) % 360 })
  }

  function flipSelected() {
    if (selectedPiece) mutateSelected({ flipped: !selectedPiece.flipped })
  }

  function swatchSelected(color: string) {
    if (selectedPiece) mutateSelected({ swatch: color })
  }

  function removeSelected() {
    if (!selectedRoom || !selectedPiece) return
    snapshot()
    setRoomList((draft[selectedRoom.id] ?? []).filter((p) => p.id !== selectedPiece.id))
    selectedPieceId = null
  }

  function undo() {
    if (!selectedRoom || !undoStack.length) return
    const prev = undoStack[undoStack.length - 1]!
    undoStack = undoStack.slice(0, -1)
    redoStack = [...redoStack, (draft[selectedRoom.id] ?? []).map((p) => ({ ...p }))]
    setRoomList(prev)
    selectedPieceId = null
  }

  function redo() {
    if (!selectedRoom || !redoStack.length) return
    const next = redoStack[redoStack.length - 1]!
    redoStack = redoStack.slice(0, -1)
    undoStack = [...undoStack, (draft[selectedRoom.id] ?? []).map((p) => ({ ...p }))]
    setRoomList(next)
    selectedPieceId = null
  }

  function discard() {
    draft = Object.fromEntries(data.rooms.map((r) => [r.id, r.placements.map((p) => ({ ...p }))]))
    dirty = false
    selectedPieceId = null
    undoStack = []
    redoStack = []
    error = ''
  }

  async function save() {
    if (!selectedRoom || busy) return
    busy = true
    error = ''
    try {
      await saveGuildLayout(selectedRoom.id, draft[selectedRoom.id] ?? [])
      lastSig = ''
      dirty = false
      await onRefresh()
    } catch (e) {
      error = (e as Error).message
    } finally {
      busy = false
    }
  }

  async function build(roomId: string) {
    busy = true
    error = ''
    try {
      await buildGuildRoom(roomId)
      lastSig = ''
      await onRefresh()
    } catch (e) {
      error = (e as Error).message
    } finally {
      busy = false
    }
  }

  async function upgrade(roomId: string) {
    busy = true
    error = ''
    try {
      await upgradeGuildRoom(roomId)
      lastSig = ''
      await onRefresh()
    } catch (e) {
      error = (e as Error).message
    } finally {
      busy = false
    }
  }
</script>

<section class="panel mt-4 p-4" style={accentStyle(ACCENT.gold)} aria-label="Guild hall">
  <div class="flex flex-wrap items-baseline justify-between gap-2">
    <h2 class="eyebrow" style="color: var(--accent)">Guild hall</h2>
    <span class="text-xs text-ink-400">
      🏅 {data.fame.total} fame · 🛋️ {data.comfort.total} comfort · ✨ score {data.hallScore}
    </span>
  </div>
  <p class="sub mt-1 text-xs">
    Comfort {data.comfort.base} + theme {data.comfort.themeBonus}. Comfort adds fame and boosts
    quest yields.
  </p>

  <div class="mt-3 grid grid-cols-3 gap-2">
    {#each data.rooms as room (room.id)}
      <button
        type="button"
        onclick={() => {
          selectedRoomId = room.id
          selectedPieceId = null
          paletteItem = null
          undoStack = []
          redoStack = []
          error = ''
        }}
        class="rounded-xl border p-2 text-left transition-colors {selectedRoomId === room.id
          ? 'border-seal-400/60 bg-seal-400/10'
          : 'border-ink-700 bg-ink-900/40 hover:border-ink-600'}"
      >
        <div class="flex items-center gap-1.5 text-xs text-ink-200">
          <span aria-hidden="true">{room.icon}</span>
          <span class="display truncate">{room.name}</span>
        </div>
        <div class="mt-0.5 text-[10px] text-ink-400">
          {#if room.built}
            T{room.tier} · {room.placements.length} pieces · {room.comfort.total} comfort
          {:else if room.requiresHallTier > greatHallTier}
            needs Great Hall T{room.requiresHallTier}
          {:else}
            not built
          {/if}
        </div>
      </button>
    {/each}
  </div>

  {#if error}
    <p class="mt-2 text-xs text-ember-300" role="alert">{error}</p>
  {/if}

  {#if selectedRoom}
    {@const room = selectedRoom}
    {#if !room.built}
      <div class="mt-3 rounded-xl border border-ink-700 bg-ink-900/40 p-3">
        <p class="text-sm text-ink-200">{room.icon} {room.name}</p>
        <p class="mt-1 text-xs text-ink-400">{room.description}</p>
        {#if room.requiresHallTier > greatHallTier}
          <p class="mt-2 text-xs text-ember-300">
            Needs Great Hall tier {room.requiresHallTier} (currently tier {greatHallTier}).
          </p>
        {/if}
        {#if room.shellItem}
          <p class="mt-2 text-xs text-ink-300">
            Needs 1 × {room.shellItem.replaceAll('_', ' ')} (you have {data.shellStock[
              room.shellItem
            ] ?? 0}). Craft it with Carpentry.
          </p>
        {/if}
        <button
          type="button"
          class="btn btn-primary mt-2 w-full py-2 text-xs"
          disabled={busy ||
            room.requiresHallTier > greatHallTier ||
            !room.shellItem ||
            (data.shellStock[room.shellItem] ?? 0) < 1}
          onclick={() => build(room.id)}
        >
          {busy ? 'Building…' : `Build ${room.name}`}
        </button>
      </div>
    {:else}
      {#if room.tierUpShell && room.tier < room.maxTier}
        <div
          class="mt-2 flex items-center justify-between gap-2 rounded-xl border border-ink-700 bg-ink-900/40 p-2 text-xs"
        >
          <span class="text-ink-400">
            Upgrade to tier {room.tier + 1}: needs 1 × {room.tierUpShell.replaceAll('_', ' ')} ({data
              .shellStock[room.tierUpShell] ?? 0} held)
          </span>
          <button
            type="button"
            class="btn btn-ghost shrink-0 px-2 py-1 text-[11px]"
            disabled={busy || (data.shellStock[room.tierUpShell] ?? 0) < 1}
            onclick={() => upgrade(room.id)}
          >
            Expand
          </button>
        </div>
      {/if}

      {#if selectedPiece}
        <div class="mt-2 flex gap-1.5">
          <button
            type="button"
            class="btn btn-ghost px-2 py-1 text-[11px]"
            disabled={!undoStack.length}
            onclick={undo}>Undo</button
          >
          <button
            type="button"
            class="btn btn-ghost px-2 py-1 text-[11px]"
            disabled={!redoStack.length}
            onclick={redo}>Redo</button
          >
        </div>
      {/if}

      <RoomDesigner
        {room}
        placements={roomPlacements}
        furniture={data.catalog.furniture}
        inventory={data.inventory}
        swatches={data.catalog.swatches}
        {placedCounts}
        {paletteItem}
        {selectedPieceId}
        {dirty}
        {busy}
        onPlace={placeAt}
        onSelectPiece={selectPiece}
        onPalette={(id) => {
          paletteItem = id
          selectedPieceId = null
        }}
        onRotate={rotateSelected}
        onFlip={flipSelected}
        onSwatch={swatchSelected}
        onRemove={removeSelected}
        onSave={save}
        onDiscard={discard}
      />
    {/if}
  {/if}

  {#if data.trophies.length}
    <div class="mt-4 border-t border-ink-700 pt-3">
      <p class="eyebrow text-ink-400">Trophy case</p>
      <div class="mt-1.5 flex flex-wrap gap-1.5">
        {#each data.trophies as t (t.item)}
          <span class="chip" style={accentStyle(ACCENT.gold)}>{t.icon} {t.name}</span>
        {/each}
      </div>
    </div>
  {/if}
</section>
