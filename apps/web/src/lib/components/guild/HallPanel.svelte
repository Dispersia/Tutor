<script lang="ts">
  import { ACCENT, accentStyle } from '#lib/theme'
  import {
    addGuildMapRoom,
    buildGuildMapEdge,
    buildGuildMapFloor,
    placeGuildFurniture,
    relabelGuildRoom,
    removeGuildFurniture,
    removeGuildRoom,
    updateGuildFurniture,
    type GuildView,
  } from '#lib/guild'
  import { roomAtCell, type MapEdgeRef, type MapSelection } from '#lib/guildMap'
  import FurniturePalette from './FurniturePalette.svelte'
  import HallMap from './HallMap.svelte'
  import MapSelectionPanel from './MapSelectionPanel.svelte'

  interface Props {
    data: GuildView
    onRefresh: () => Promise<void>
  }

  let { data, onRefresh }: Props = $props()

  let selection = $state<MapSelection | null>(null)
  let paletteItem = $state<string | null>(null)
  let paletteOpen = $state(false)
  let newType = $state('')
  let newRotation = $state(0)
  let newFlipped = $state(false)
  let newSwatch = $state(data.catalog.swatches[0] ?? '#c98a5e')
  let busy = $state(false)
  let error = $state('')

  const map = $derived(data.map)
  const furnitureMap = $derived(new Map(data.catalog.furniture.map((f) => [f.itemId, f])))
  const availableTypes = $derived(
    data.catalog.roomTypes.filter((t) => !map.rooms.some((r) => r.typeId === t.id)),
  )
  const selectedRoom = $derived.by(() => {
    const current = selection
    if (!current) return undefined
    if (current.kind === 'room') return map.rooms.find((r) => r.id === current.roomId)
    if (current.kind === 'cell') return map.rooms.find((r) => r.id === current.roomId)
    return undefined
  })
  const selectedPiece = $derived.by(() => {
    const current = selection
    if (!current || current.kind !== 'furniture') return null
    return map.furniture.find((p) => p.id === current.id) ?? null
  })
  const activeCount = $derived(map.rooms.filter((r) => r.active).length)
  const newTypeOptions = $derived([
    { value: '', label: '🏚️ Unlabeled room' },
    ...availableTypes.map((t) => ({ value: t.id, label: `${t.icon} ${t.name}` })),
  ])
  const labelOptions = $derived(
    selectedRoom
      ? [
          ...(selectedRoom.typeId === '' ? [{ value: '', label: '🏚️ Unlabeled room' }] : []),
          ...data.catalog.roomTypes
            .filter(
              (t) => t.id === selectedRoom.typeId || !map.rooms.some((r) => r.typeId === t.id),
            )
            .map((t) => ({ value: t.id, label: `${t.icon} ${t.name}` })),
        ]
      : [],
  )

  $effect(() => {
    if (newType !== '' && !availableTypes.some((t) => t.id === newType)) newType = ''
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

  function selectCell(x: number, y: number) {
    if (paletteItem) {
      void placeFurnitureAt(x, y)
      return
    }
    const room = roomAtCell(map.rooms, x, y)
    selection = room ? { kind: 'cell', x, y, roomId: room.id } : { kind: 'empty', x, y }
  }

  function selectEdge(edge: MapEdgeRef) {
    selection = { kind: 'edge', orientation: edge.orientation, x: edge.x, y: edge.y }
  }

  function selectRoom(roomId: string) {
    selection = { kind: 'room', roomId }
    paletteItem = null
  }

  function selectFurniture(id: string) {
    selection = { kind: 'furniture', id }
    paletteItem = null
    paletteOpen = true
  }

  function buildRoom() {
    if (selection?.kind !== 'empty') return
    const { x, y } = selection
    const typeId = newType
    void act(async () => {
      const res = await addGuildMapRoom({ typeId, x, y, w: 3, h: 3 })
      const room = res.hall.map.rooms[res.hall.map.rooms.length - 1]
      if (room) selection = { kind: 'room', roomId: room.id }
    })
  }

  function toggleSelectedFloor() {
    if (selection?.kind !== 'cell') return
    const { x, y } = selection
    void act(() => buildGuildMapFloor(x, y))
  }

  function edgeAction(kind: 'wall' | 'door' | 'erase') {
    if (selection?.kind !== 'edge') return
    const { orientation, x, y } = selection
    void act(() => buildGuildMapEdge(orientation, x, y, kind))
  }

  function relabel(typeId: string) {
    if (!selectedRoom || !typeId) return
    void act(() => relabelGuildRoom(selectedRoom.id, typeId))
  }

  function deleteRoom() {
    if (!selectedRoom) return
    const id = selectedRoom.id
    void act(async () => {
      await removeGuildRoom(id)
      selection = null
    })
  }

  function togglePalette(itemId: string) {
    paletteItem = paletteItem === itemId ? null : itemId
    selection = null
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

  function rotatePiece() {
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

  function flipPiece() {
    if (selectedPiece) {
      void act(() =>
        updateGuildFurniture({ id: selectedPiece.id, flipped: !selectedPiece.flipped }),
      )
      return
    }
    newFlipped = !newFlipped
  }

  function swatchPiece(color: string) {
    if (selectedPiece) {
      void act(() => updateGuildFurniture({ id: selectedPiece.id, swatch: color }))
      return
    }
    newSwatch = color
  }

  function removePiece() {
    if (!selectedPiece) return
    const id = selectedPiece.id
    void act(async () => {
      await removeGuildFurniture(id)
      selection = null
    })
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

  <div class="mt-3 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_250px]">
    <div class="min-w-0">
      <HallMap
        {data}
        {selection}
        onSelectCell={selectCell}
        onSelectEdge={selectEdge}
        onSelectRoom={selectRoom}
        onSelectFurniture={selectFurniture}
      />
    </div>

    <aside class="space-y-3">
      {#if paletteItem}
        {@const f = furnitureMap.get(paletteItem)}
        <div class="guild-box">
          <h3>Placing {f?.icon} {f?.name}</h3>
          <p class="text-[11px] text-ink-400">Tap a floor cell inside a room.</p>
          <div class="mt-2 flex flex-wrap items-center gap-1.5">
            <button type="button" class="btn btn-ghost px-2 py-1 text-[11px]" onclick={rotatePiece}>
              Rotate
            </button>
            <button type="button" class="btn btn-ghost px-2 py-1 text-[11px]" onclick={flipPiece}>
              Flip
            </button>
            {#each data.catalog.swatches as color (color)}
              <button
                type="button"
                class="h-5 w-5 rounded-full border {newSwatch === color
                  ? 'border-ink-100'
                  : 'border-ink-600'}"
                style="background: {color};"
                aria-label="Swatch {color}"
                onclick={() => swatchPiece(color)}
              ></button>
            {/each}
          </div>
          <button
            type="button"
            class="btn btn-ghost mt-2 w-full py-1.5 text-[11px]"
            onclick={() => (paletteItem = null)}
          >
            Cancel placement
          </button>
        </div>
      {:else}
        <MapSelectionPanel
          {data}
          {selection}
          {selectedRoom}
          {selectedPiece}
          {newType}
          {newTypeOptions}
          {labelOptions}
          {busy}
          onNewType={(value) => (newType = value)}
          onBuildRoom={buildRoom}
          onToggleFloor={toggleSelectedFloor}
          onEdgeAction={edgeAction}
          onRelabel={relabel}
          onDeleteRoom={deleteRoom}
          onSelectRoom={selectRoom}
          onRotate={rotatePiece}
          onFlip={flipPiece}
          onSwatch={swatchPiece}
          onRemovePiece={removePiece}
        />
      {/if}

      <FurniturePalette
        {data}
        {paletteItem}
        {paletteOpen}
        onToggleOpen={() => (paletteOpen = !paletteOpen)}
        onPick={togglePalette}
      />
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
