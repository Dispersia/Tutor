<script lang="ts">
  import { ACCENT, accentStyle } from '#lib/theme'
  import {
    addGuildMapRoom,
    buildGuildMapEdge,
    buildGuildMapFloor,
    placeGuildFurniture,
    removeGuildFurniture,
    updateGuildFurniture,
    type GuildView,
  } from '#lib/guild'
  import HallMap from './HallMap.svelte'

  interface Props {
    data: GuildView
    onRefresh: () => Promise<void>
  }

  type Tool = 'floor' | 'wall' | 'door' | 'erase'

  let { data, onRefresh }: Props = $props()

  let tool = $state<Tool>('floor')
  let paletteItem = $state<string | null>(null)
  let selectedPieceId = $state<string | null>(null)
  let placingType = $state<string | null>(null)
  let newType = $state('')
  let newW = $state(3)
  let newH = $state(3)
  let newRotation = $state(0)
  let newFlipped = $state(false)
  let newSwatch = $state(data.catalog.swatches[0] ?? '#c98a5e')
  let busy = $state(false)
  let error = $state('')

  const map = $derived(data.map)
  const furnitureMap = $derived(new Map(data.catalog.furniture.map((f) => [f.itemId, f])))
  const selectedPiece = $derived(map.furniture.find((p) => p.id === selectedPieceId) ?? null)
  const availableTypes = $derived(
    data.catalog.roomTypes.filter((t) => !map.rooms.some((r) => r.typeId === t.id)),
  )
  const placingRoom = $derived(placingType !== null)
  const activeTypes = $derived(new Set(map.rooms.filter((r) => r.active).map((r) => r.typeId)))

  $effect(() => {
    if (!availableTypes.length) return
    if (!availableTypes.some((t) => t.id === newType)) newType = availableTypes[0]!.id
  })

  async function act(fn: () => Promise<unknown>) {
    if (busy) return
    busy = true
    error = ''
    try {
      await fn()
      await onRefresh()
    } catch (e) {
      error = (e as Error).message
    } finally {
      busy = false
    }
  }

  function selectTool(next: Tool) {
    tool = next
    paletteItem = null
    placingType = null
  }

  function startPlace() {
    if (!newType) return
    placingType = newType
    paletteItem = null
    selectedPieceId = null
    error = ''
  }

  function onCellClick(x: number, y: number) {
    if (placingType) {
      void placeRoomAt(x, y)
      return
    }
    if (paletteItem) {
      void placeFurnitureAt(x, y)
      return
    }
    if (tool === 'floor') void act(() => buildGuildMapFloor(x, y))
  }

  function onEdgeClick(edge: { orientation: 'h' | 'v'; x: number; y: number }) {
    if (placingType || paletteItem || tool === 'floor') return
    void act(() =>
      buildGuildMapEdge(edge.orientation, edge.x, edge.y, tool as 'wall' | 'door' | 'erase'),
    )
  }

  async function placeRoomAt(x: number, y: number) {
    if (!placingType) return
    const typeId = placingType
    await act(async () => {
      await addGuildMapRoom({ typeId, x, y, w: newW, h: newH })
      placingType = null
    })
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
    placingType = null
    selectedPieceId = null
  }

  function selectFurniture(id: string) {
    selectedPieceId = id
    paletteItem = null
    placingType = null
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
    void act(async () => {
      await removeGuildFurniture(selectedPiece.id)
      selectedPieceId = null
    })
  }

  function missingText(room: GuildView['map']['rooms'][number]): string {
    if (room.active) return room.job
    const parts: string[] = []
    if (room.floors.placed < room.floors.total) {
      parts.push(`${room.floors.total - room.floors.placed} floor`)
    }
    if (room.edges.placed < room.edges.total) {
      parts.push(`${room.edges.total - room.edges.placed} wall/door`)
    }
    if (!room.doorLinked) parts.push('door to an active room')
    return parts.length ? `Needs ${parts.join(' · ')}` : 'Ready to activate'
  }

  function currentEditRotation(): number {
    return selectedPiece ? selectedPiece.rotation : newRotation
  }

  function currentEditSwatch(): string {
    return selectedPiece ? selectedPiece.swatch : newSwatch
  }
</script>

<section class="panel mt-4 p-4" style={accentStyle(ACCENT.gold)} aria-label="Guild map">
  <div class="guild-hud">
    <div class="guild-crest" aria-hidden="true">🏰</div>
    <div class="guild-hud__title">
      <strong>Guild Hall</strong>
      <span
        >{map.rooms.length} room{map.rooms.length === 1 ? '' : 's'} on the map · {activeTypes.size} active</span
      >
    </div>
    <div class="guild-resources">
      <span class="guild-resource">🏅 Fame <b>{data.fame.total}</b></span>
      <span class="guild-resource">🛋️ Comfort <b>{data.comfort.total}</b></span>
      <span class="guild-resource">✨ Score <b>{data.hallScore}</b></span>
      <span class="guild-resource">🪵 Planks <b>{data.planks}</b></span>
    </div>
  </div>

  {#if error}
    <p class="banner mb-3" style={accentStyle(ACCENT.ember)} role="alert">{error}</p>
  {/if}

  <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(270px,1fr)]">
    <div class="min-w-0">
      <div class="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 class="display text-lg text-ink-100">Expand the guild</h2>
          <p class="text-[11px] text-ink-400">
            Add a room outline, label it, then build its floors, walls and a door to an active room.
          </p>
        </div>
        <div class="guild-tools">
          {#each [{ id: 'floor', icon: '🧱', label: 'Floor' }, { id: 'wall', icon: '🧱', label: 'Wall' }, { id: 'door', icon: '🚪', label: 'Door' }, { id: 'erase', icon: '⛏️', label: 'Erase' }] as t (t.id)}
            <button
              type="button"
              class="guild-tool"
              aria-pressed={tool === t.id}
              onclick={() => selectTool(t.id as Tool)}
            >
              <span aria-hidden="true">{t.icon}</span>
              {t.label}
            </button>
          {/each}
        </div>
      </div>

      <HallMap
        {data}
        {tool}
        {paletteItem}
        {placingRoom}
        {selectedPieceId}
        {onCellClick}
        {onEdgeClick}
        onSelectFurniture={selectFurniture}
      />

      {#if placingType}
        {@const type = data.catalog.roomTypes.find((t) => t.id === placingType)}
        <div
          class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-seal-400/50 bg-seal-400/10 p-2 text-xs"
        >
          <span>
            Placing <b>{type?.icon} {type?.name}</b> ({newW}×{newH}) — tap a map cell for the
            top-left corner.
          </span>
          <button
            type="button"
            class="btn btn-ghost px-2 py-1 text-[11px]"
            onclick={() => (placingType = null)}
          >
            Cancel
          </button>
        </div>
      {/if}

      {#if paletteItem}
        <div class="mt-2 rounded-xl border border-seal-400/50 bg-seal-400/10 p-2 text-xs">
          <span class="text-ink-200">
            Placing {furnitureMap.get(paletteItem)?.icon}
            {furnitureMap.get(paletteItem)?.name}: tap a floor cell inside a room.
          </span>
        </div>
      {/if}

      {#if selectedPiece || paletteItem}
        <div
          class="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-ink-700 bg-ink-900/50 p-2"
        >
          <span class="text-[11px] text-ink-300">
            {selectedPiece
              ? `Selected: ${furnitureMap.get(selectedPiece.itemId)?.name}`
              : 'Placement style'}
          </span>
          <button type="button" class="btn btn-ghost px-2 py-1 text-[11px]" onclick={rotate}
            >Rotate 90°</button
          >
          <button type="button" class="btn btn-ghost px-2 py-1 text-[11px]" onclick={flip}
            >Flip</button
          >
          {#each data.catalog.swatches as color (color)}
            <button
              type="button"
              class="h-6 w-6 rounded-full border {currentEditSwatch() === color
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
              onclick={removeSelected}
            >
              Remove
            </button>
          {/if}
          <span class="text-[10px] text-ink-500">rotation {currentEditRotation()}°</span>
        </div>
      {/if}
    </div>

    <aside class="space-y-3">
      <div class="guild-box">
        <h3>🏗️ Add a room</h3>
        {#if availableTypes.length}
          <label class="block text-[11px] text-ink-400">
            Label
            <select class="field mt-1 w-full text-xs" bind:value={newType}>
              {#each availableTypes as type (type.id)}
                <option value={type.id}>{type.icon} {type.name} — {type.job}</option>
              {/each}
            </select>
          </label>
          <div class="mt-2 flex items-end gap-2">
            <label class="text-[11px] text-ink-400">
              Width
              <select class="field mt-1 w-16 text-xs" bind:value={newW}>
                {#each [2, 3, 4, 5, 6] as n (n)}
                  <option value={n}>{n}</option>
                {/each}
              </select>
            </label>
            <label class="text-[11px] text-ink-400">
              Height
              <select class="field mt-1 w-16 text-xs" bind:value={newH}>
                {#each [2, 3, 4, 5, 6] as n (n)}
                  <option value={n}>{n}</option>
                {/each}
              </select>
            </label>
            <button
              type="button"
              class="btn btn-primary flex-1 py-2 text-xs"
              disabled={busy}
              onclick={startPlace}
            >
              Place on map
            </button>
          </div>
          <p class="mt-1 text-[10px] text-ink-500">
            Outline first; floors and walls are built with the tools on the map.
          </p>
        {:else}
          <p class="text-[11px] text-ink-400">All room labels are already on the map.</p>
        {/if}
      </div>

      <div class="guild-box">
        <h3>🏠 Rooms</h3>
        <div class="space-y-1.5">
          {#each map.rooms as room (room.id)}
            <div class="guild-room {room.active ? 'is-active' : ''}">
              <div class="min-w-0">
                <div class="font-semibold text-ink-100">{room.icon} {room.name}</div>
                <div class="mt-0.5 text-[10px] text-ink-400">
                  {missingText(room)}
                </div>
                <div class="mt-1 text-[10px] text-ink-500">
                  floors {room.floors.placed}/{room.floors.total} · walls/doors {room.edges
                    .placed}/{room.edges.total}
                </div>
              </div>
              <span class="guild-badge {room.active ? 'is-active' : 'is-inactive'}">
                {room.active ? 'Active' : 'Inactive'}
              </span>
            </div>
          {/each}
        </div>
      </div>

      <div class="guild-box">
        <h3>🪑 Furniture</h3>
        <p class="mb-1.5 text-[10px] text-ink-500">
          Pick a piece, then tap a floor cell. Crafted in Carpentry.
        </p>
        <div class="guild-palette">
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
      </div>
    </aside>
  </div>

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
