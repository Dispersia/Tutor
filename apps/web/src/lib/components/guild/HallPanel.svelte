<script lang="ts">
  import { ACCENT, accentStyle } from '#lib/theme'
  import DesignSelect from '#lib/components/DesignSelect.svelte'
  import {
    addGuildMapRoom,
    buildGuildMapFloor,
    cycleGuildMapEdge,
    placeGuildFurniture,
    relabelGuildRoom,
    removeGuildFurniture,
    removeGuildRoom,
    updateGuildFurniture,
    type GuildView,
  } from '#lib/guild'
  import HallMap from './HallMap.svelte'

  interface Props {
    data: GuildView
    onRefresh: () => Promise<void>
  }

  let { data, onRefresh }: Props = $props()

  let selectedRoomId = $state<string | null>(null)
  let paletteItem = $state<string | null>(null)
  let selectedPieceId = $state<string | null>(null)
  let paletteOpen = $state(false)
  let newType = $state('')
  let newRotation = $state(0)
  let newFlipped = $state(false)
  let newSwatch = $state(data.catalog.swatches[0] ?? '#c98a5e')
  let busy = $state(false)
  let error = $state('')

  const map = $derived(data.map)
  const furnitureMap = $derived(new Map(data.catalog.furniture.map((f) => [f.itemId, f])))
  const selectedRoom = $derived(map.rooms.find((r) => r.id === selectedRoomId) ?? null)
  const selectedPiece = $derived(map.furniture.find((p) => p.id === selectedPieceId) ?? null)
  const availableTypes = $derived(
    data.catalog.roomTypes.filter((t) => !map.rooms.some((r) => r.typeId === t.id)),
  )
  const activeCount = $derived(map.rooms.filter((r) => r.active).length)
  const newTypeOptions = $derived(
    availableTypes.map((t) => ({ value: t.id, label: `${t.icon} ${t.name}` })),
  )
  const labelOptions = $derived(
    selectedRoom
      ? data.catalog.roomTypes
          .filter((t) => t.id === selectedRoom.typeId || !map.rooms.some((r) => r.typeId === t.id))
          .map((t) => ({ value: t.id, label: `${t.icon} ${t.name}` }))
      : [],
  )

  $effect(() => {
    if (!availableTypes.length) return
    if (!availableTypes.some((t) => t.id === newType)) newType = availableTypes[0]!.id
  })

  async function act<T>(fn: () => Promise<T>): Promise<T | undefined> {
    if (busy) return undefined
    busy = true
    error = ''
    try {
      const res = await fn()
      await onRefresh()
      return res
    } catch (e) {
      error = (e as Error).message
      return undefined
    } finally {
      busy = false
    }
  }

  function roomAt(x: number, y: number) {
    return map.rooms.find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h)
  }

  function selectRoom(roomId: string) {
    selectedRoomId = roomId
    paletteItem = null
    selectedPieceId = null
  }

  function onCellClick(x: number, y: number) {
    if (paletteItem) {
      void placeFurnitureAt(x, y)
      return
    }
    if (roomAt(x, y)) {
      void act(() => buildGuildMapFloor(x, y))
      return
    }
    if (newType && availableTypes.some((t) => t.id === newType)) void placeRoomAt(x, y)
  }

  function onEdgeClick(edge: { orientation: 'h' | 'v'; x: number; y: number }) {
    if (paletteItem) return
    void act(() => cycleGuildMapEdge(edge.orientation, edge.x, edge.y))
  }

  async function placeRoomAt(x: number, y: number) {
    const typeId = newType
    const res = await act(() => addGuildMapRoom({ typeId, x, y, w: 3, h: 3 }))
    if (!res) return
    const room = res.hall.map.rooms.find((r) => r.typeId === typeId)
    if (room) selectRoom(room.id)
  }

  async function placeFurnitureAt(x: number, y: number) {
    if (!paletteItem) return
    await act(() =>
      placeGuildFurniture({
        itemId: paletteItem!,
        x,
        y,
        rotation: newRotation,
        flipped: newFlipped,
        swatch: newSwatch,
      }),
    )
  }

  function togglePalette(itemId: string) {
    paletteItem = paletteItem === itemId ? null : itemId
    selectedPieceId = null
  }

  function selectFurniture(id: string) {
    selectedPieceId = id
    paletteItem = null
    paletteOpen = true
  }

  function rotate() {
    if (selectedPiece) {
      void act(() =>
        updateGuildFurniture({
          id: selectedPiece.id,
          rotation: (selectedPiece.rotation + 90) % 360,
        }),
      )
      return
    }
    newRotation = (newRotation + 90) % 360
  }

  function flip() {
    if (selectedPiece) {
      void act(() =>
        updateGuildFurniture({ id: selectedPiece.id, flipped: !selectedPiece.flipped }),
      )
      return
    }
    newFlipped = !newFlipped
  }

  function swatch(color: string) {
    if (selectedPiece) {
      void act(() => updateGuildFurniture({ id: selectedPiece.id, swatch: color }))
      return
    }
    newSwatch = color
  }

  function removeSelected() {
    if (!selectedPiece) return
    const id = selectedPiece.id
    void act(async () => {
      await removeGuildFurniture(id)
      selectedPieceId = null
    })
  }

  function relabel(typeId: string) {
    if (!selectedRoom) return
    void act(() => relabelGuildRoom(selectedRoom.id, typeId))
  }

  function deleteRoom() {
    if (!selectedRoom) return
    const id = selectedRoom.id
    void act(async () => {
      await removeGuildRoom(id)
      selectedRoomId = null
    })
  }

  function roomStatus(room: GuildView['map']['rooms'][number]): string {
    if (room.active) return room.job
    const needs: string[] = []
    if (room.floors.placed < room.floors.total) {
      needs.push(`${room.floors.total - room.floors.placed} floor`)
    }
    if (room.edges.placed < room.edges.total) {
      needs.push(`${room.edges.total - room.edges.placed} wall/door`)
    }
    if (!room.doorLinked) needs.push('door link')
    return `Needs ${needs.join(' · ')}`
  }
</script>

<section class="panel mt-4 p-4" style={accentStyle(ACCENT.gold)} aria-label="Guild map">
  <div class="guild-hud">
    <div class="guild-crest" aria-hidden="true">🏰</div>
    <div class="guild-hud__title">
      <strong>Guild Hall</strong>
      <span>{map.rooms.length} room{map.rooms.length === 1 ? '' : 's'} · {activeCount} active</span>
    </div>
    <div class="guild-resources">
      <span class="guild-resource">🏅 <b>{data.fame.total}</b> fame</span>
      <span class="guild-resource">🛋️ <b>{data.comfort.total}</b> comfort</span>
      <span class="guild-resource">🪵 <b>{data.planks}</b> planks</span>
    </div>
  </div>

  {#if error}
    <p class="banner mb-3" style={accentStyle(ACCENT.ember)} role="alert">{error}</p>
  {/if}

  <div class="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
    <div class="min-w-0">
      <HallMap
        {data}
        {selectedRoomId}
        {selectedPieceId}
        {onCellClick}
        {onEdgeClick}
        onSelectRoom={selectRoom}
        onSelectFurniture={selectFurniture}
      />
    </div>

    <aside class="space-y-3">
      {#if selectedRoom}
        <div class="guild-box">
          <div class="flex items-start justify-between gap-2">
            <h3>{selectedRoom.icon} {selectedRoom.name}</h3>
            <span class="guild-badge {selectedRoom.active ? 'is-active' : 'is-inactive'}">
              {selectedRoom.active ? 'Active' : 'Inactive'}
            </span>
          </div>
          <p class="text-[11px] text-ink-400">{roomStatus(selectedRoom)}</p>
          <p class="mt-1 text-[10px] text-ink-500">
            floors {selectedRoom.floors.placed}/{selectedRoom.floors.total} · walls/doors {selectedRoom
              .edges.placed}/{selectedRoom.edges.total}
          </p>
          <div class="mt-2">
            <DesignSelect
              value={selectedRoom.typeId}
              options={labelOptions}
              onChange={relabel}
              disabled={busy}
              ariaLabel="Room label"
            />
          </div>
          {#if selectedRoom.typeId !== 'great_hall'}
            <button
              type="button"
              class="btn btn-ghost mt-2 w-full py-1.5 text-[11px] text-ember-300"
              disabled={busy}
              onclick={deleteRoom}
            >
              Remove room · refund materials
            </button>
          {/if}
        </div>
      {:else}
        <div class="guild-box text-[11px] text-ink-400">
          Click a room label to select the whole room and change its label.
        </div>
      {/if}

      {#if availableTypes.length}
        <div class="guild-box">
          <h3>＋ New room</h3>
          <DesignSelect
            value={newType}
            options={newTypeOptions}
            onChange={(value) => (newType = value)}
            disabled={busy}
            ariaLabel="New room label"
          />
          <p class="mt-1.5 text-[10px] text-ink-500">
            Click an empty spot on the map to add a 3×3 outline here.
          </p>
        </div>
      {/if}

      <div class="guild-box">
        <button
          type="button"
          class="flex w-full items-center justify-between text-left font-display text-sm text-ink-100"
          aria-expanded={paletteOpen}
          onclick={() => (paletteOpen = !paletteOpen)}
        >
          <span>🪑 Furniture</span>
          <span class="text-ink-400">{paletteOpen ? '▾' : '▸'}</span>
        </button>
        {#if paletteOpen}
          <div class="guild-palette mt-2">
            {#each data.catalog.furniture as f (f.id)}
              {@const owned = data.inventory[f.itemId] ?? 0}
              {@const placed = map.furnitureCounts[f.itemId] ?? 0}
              <button
                type="button"
                class="guild-palette__item"
                disabled={owned <= 0}
                aria-pressed={paletteItem === f.itemId}
                onclick={() => togglePalette(f.itemId)}
                title="{f.name} · +{f.comfort} comfort"
              >
                <span aria-hidden="true">{f.icon}</span>
                <span class="min-w-0 flex-1 truncate">{f.name}</span>
                <span class="text-[10px] text-ink-400">{placed}/{owned}</span>
              </button>
            {/each}
          </div>
          {#if selectedPiece || paletteItem}
            <div class="mt-2 flex flex-wrap items-center gap-1.5">
              <button type="button" class="btn btn-ghost px-2 py-1 text-[11px]" onclick={rotate}>
                Rotate
              </button>
              <button type="button" class="btn btn-ghost px-2 py-1 text-[11px]" onclick={flip}>
                Flip
              </button>
              {#each data.catalog.swatches as color (color)}
                <button
                  type="button"
                  class="h-5 w-5 rounded-full border {(selectedPiece
                    ? selectedPiece.swatch
                    : newSwatch) === color
                    ? 'border-ink-100'
                    : 'border-ink-600'}"
                  style="background: {color};"
                  aria-label="Swatch {color}"
                  onclick={() => swatch(color)}
                ></button>
              {/each}
              {#if selectedPiece}
                <button
                  type="button"
                  class="btn btn-ghost px-2 py-1 text-[11px] text-ember-300"
                  onclick={removeSelected}>Remove</button
                >
              {/if}
            </div>
          {/if}
          {#if paletteItem}
            <p class="mt-1 text-[10px] text-ink-500">
              Tap a floor cell inside a room to place {furnitureMap.get(paletteItem)?.name}.
            </p>
          {/if}
        {/if}
      </div>
    </aside>
  </div>

  {#if data.trophies.length}
    <div class="mt-3 flex flex-wrap gap-1.5 border-t border-ink-700 pt-2">
      <span class="text-[11px] text-ink-500">Trophies</span>
      {#each data.trophies as t (t.item)}
        <span class="chip" style={accentStyle(ACCENT.gold)}>{t.icon} {t.name}</span>
      {/each}
    </div>
  {/if}
</section>
