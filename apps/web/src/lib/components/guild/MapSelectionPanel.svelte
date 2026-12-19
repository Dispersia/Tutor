<script lang="ts">
  import type { GuildView } from '#lib/guild'
  import DesignSelect, { type SelectOption } from '#lib/components/DesignSelect.svelte'
  import { footprintOf, roomMissingText, type MapSelection } from '#lib/guildMap'

  type RoomView = GuildView['map']['rooms'][number]
  type PieceView = GuildView['map']['furniture'][number]

  interface Props {
    data: GuildView
    selection: MapSelection | null
    selectedRoom: RoomView | undefined
    selectedPiece: PieceView | null
    newType: string
    newTypeOptions: SelectOption[]
    labelOptions: SelectOption[]
    busy: boolean
    onNewType: (value: string) => void
    onBuildRoom: () => void
    onToggleFloor: () => void
    onEdgeAction: (kind: 'wall' | 'door' | 'erase') => void
    onRelabel: (typeId: string) => void
    onDeleteRoom: () => void
    onSelectRoom: (roomId: string) => void
    onRotate: () => void
    onFlip: () => void
    onSwatch: (color: string) => void
    onRemovePiece: () => void
  }

  let {
    data,
    selection,
    selectedRoom,
    selectedPiece,
    newType,
    newTypeOptions,
    labelOptions,
    busy,
    onNewType,
    onBuildRoom,
    onToggleFloor,
    onEdgeAction,
    onRelabel,
    onDeleteRoom,
    onSelectRoom,
    onRotate,
    onFlip,
    onSwatch,
    onRemovePiece,
  }: Props = $props()

  const map = $derived(data.map)
  const furnitureMap = $derived(new Map(data.catalog.furniture.map((f) => [f.itemId, f])))
  function edgeState(kind: 'wall' | 'door' | undefined): string {
    if (kind === 'wall') return 'Wall'
    if (kind === 'door') return 'Door'
    return 'Empty'
  }

  function furnitureCovering(x: number, y: number): string | undefined {
    const hit = map.furniture.find((p) => {
      const fp = footprintOf(furnitureMap, p.itemId, p.rotation)
      return x >= p.x && x < p.x + fp.w && y >= p.y && y < p.y + fp.h
    })
    return hit ? (furnitureMap.get(hit.itemId)?.name ?? hit.itemId) : undefined
  }
</script>

{#if selection?.kind === 'empty'}
  <div class="guild-box">
    <h3>Empty area</h3>
    <p class="text-[11px] text-ink-400">Pick a label, then build a 3×3 room here.</p>
    <div class="mt-2">
      <DesignSelect
        value={newType}
        options={newTypeOptions}
        onChange={onNewType}
        disabled={busy}
        ariaLabel="Room label"
      />
    </div>
    <button
      type="button"
      class="btn btn-primary mt-2 w-full py-1.5 text-xs"
      disabled={busy}
      onclick={onBuildRoom}
    >
      Build room here
    </button>
  </div>
{:else if selection?.kind === 'cell'}
  {@const room = selectedRoom}
  {@const floor = map.floors[`${selection.x},${selection.y}`]}
  {@const covered = furnitureCovering(selection.x, selection.y)}
  <div class="guild-box">
    <h3>Cell · {selection.x}, {selection.y}</h3>
    {#if room}
      <p class="text-[11px] text-ink-400">
        In {room.icon}
        {room.name}
      </p>
      {#if !room.active}
        <p class="mt-1 text-[10px] text-ember-300/80">{roomMissingText(room)}</p>
      {/if}
    {/if}
    {#if floor && covered}
      <p class="mt-2 text-[11px] text-ember-300/80">Move {covered} before destroying the floor.</p>
    {:else if floor}
      <button
        type="button"
        class="btn btn-ghost mt-2 w-full py-1.5 text-[11px] text-ember-300"
        disabled={busy}
        onclick={onToggleFloor}
      >
        Destroy floor · +1 plank
      </button>
    {:else}
      <button
        type="button"
        class="btn btn-primary mt-2 w-full py-1.5 text-[11px]"
        disabled={busy}
        onclick={onToggleFloor}
      >
        Build floor · 1 plank
      </button>
    {/if}
    {#if room}
      <button
        type="button"
        class="btn btn-ghost mt-1.5 w-full py-1.5 text-[11px]"
        onclick={() => onSelectRoom(room.id)}
      >
        Select whole room
      </button>
    {/if}
  </div>
{:else if selection?.kind === 'edge'}
  {@const kind = map.edges[`${selection.orientation}:${selection.x}:${selection.y}`]}
  <div class="guild-box">
    <h3>Wall edge</h3>
    <p class="text-[11px] text-ink-400">Currently: {edgeState(kind)}</p>
    <div class="mt-2 space-y-1.5">
      {#if !kind}
        <button
          type="button"
          class="btn btn-primary w-full py-1.5 text-[11px]"
          disabled={busy}
          onclick={() => onEdgeAction('wall')}
        >
          Build wall · 1 plank
        </button>
        <button
          type="button"
          class="btn btn-primary w-full py-1.5 text-[11px]"
          disabled={busy}
          onclick={() => onEdgeAction('door')}
        >
          Build door · 1 plank
        </button>
      {:else if kind === 'wall'}
        <button
          type="button"
          class="btn btn-primary w-full py-1.5 text-[11px]"
          disabled={busy}
          onclick={() => onEdgeAction('door')}
        >
          Make door
        </button>
        <button
          type="button"
          class="btn btn-ghost w-full py-1.5 text-[11px] text-ember-300"
          disabled={busy}
          onclick={() => onEdgeAction('erase')}
        >
          Destroy wall · +1 plank
        </button>
      {:else}
        <button
          type="button"
          class="btn btn-primary w-full py-1.5 text-[11px]"
          disabled={busy}
          onclick={() => onEdgeAction('wall')}
        >
          Make wall
        </button>
        <button
          type="button"
          class="btn btn-ghost w-full py-1.5 text-[11px] text-ember-300"
          disabled={busy}
          onclick={() => onEdgeAction('erase')}
        >
          Destroy door · +1 plank
        </button>
      {/if}
    </div>
  </div>
{:else if selection?.kind === 'room' && selectedRoom}
  <div class="guild-box">
    <div class="flex items-start justify-between gap-2">
      <h3>{selectedRoom.icon} {selectedRoom.name}</h3>
      <span class="guild-badge {selectedRoom.active ? 'is-active' : 'is-inactive'}">
        {selectedRoom.active ? 'Active' : 'Inactive'}
      </span>
    </div>
    {#if selectedRoom.active}
      <p class="text-[11px] text-ink-400">{selectedRoom.job}</p>
    {:else}
      <p class="text-[11px] text-ember-300/80">{roomMissingText(selectedRoom)}</p>
    {/if}
    <p class="mt-1 text-[10px] text-ink-500">
      floors {selectedRoom.floors.placed}/{selectedRoom.floors.total} · walls/doors {selectedRoom
        .edges.placed}/{selectedRoom.edges.total}
    </p>
    <div class="mt-2">
      <DesignSelect
        value={selectedRoom.typeId}
        options={labelOptions}
        onChange={onRelabel}
        disabled={busy}
        ariaLabel="Room label"
      />
    </div>
    {#if selectedRoom.typeId !== 'great_hall'}
      <button
        type="button"
        class="btn btn-ghost mt-2 w-full py-1.5 text-[11px] text-ember-300"
        disabled={busy}
        onclick={onDeleteRoom}
      >
        Remove room · refund materials
      </button>
    {/if}
  </div>
{:else if selection?.kind === 'furniture' && selectedPiece}
  <div class="guild-box">
    <h3>
      {furnitureMap.get(selectedPiece.itemId)?.icon}
      {furnitureMap.get(selectedPiece.itemId)?.name}
    </h3>
    <div class="mt-2 flex flex-wrap items-center gap-1.5">
      <button type="button" class="btn btn-ghost px-2 py-1 text-[11px]" onclick={onRotate}
        >Rotate</button
      >
      <button type="button" class="btn btn-ghost px-2 py-1 text-[11px]" onclick={onFlip}
        >Flip</button
      >
      {#each data.catalog.swatches as color (color)}
        <button
          type="button"
          class="h-5 w-5 rounded-full border {selectedPiece.swatch === color
            ? 'border-ink-100'
            : 'border-ink-600'}"
          style="background: {color};"
          aria-label="Swatch {color}"
          onclick={() => onSwatch(color)}
        ></button>
      {/each}
    </div>
    <button
      type="button"
      class="btn btn-ghost mt-2 w-full py-1.5 text-[11px] text-ember-300"
      onclick={onRemovePiece}
    >
      Remove · returns to palette
    </button>
  </div>
{:else}
  <div class="guild-box text-[11px] text-ink-400">
    Click a room, floor cell, wall edge or empty area on the map to choose an action.
  </div>
{/if}
