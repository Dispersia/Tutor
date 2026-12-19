<script lang="ts">
  import type { GuildView } from '#lib/guild'

  interface EdgeRef {
    orientation: 'h' | 'v'
    x: number
    y: number
  }

  interface Props {
    data: GuildView
    tool: 'floor' | 'wall' | 'door' | 'erase'
    paletteItem: string | null
    placingRoom: boolean
    selectedPieceId: string | null
    onCellClick: (x: number, y: number) => void
    onEdgeClick: (edge: EdgeRef) => void
    onSelectFurniture: (id: string) => void
  }

  let {
    data,
    tool,
    paletteItem,
    placingRoom,
    selectedPieceId,
    onCellClick,
    onEdgeClick,
    onSelectFurniture,
  }: Props = $props()

  const map = $derived(data.map)
  const furnitureMap = $derived(new Map(data.catalog.furniture.map((f) => [f.itemId, f])))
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

  const perimeter = $derived(perimeterEdges(map.rooms))

  function floorAt(x: number, y: number): string | undefined {
    return map.floors[`${x},${y}`]
  }

  function roomAt(x: number, y: number) {
    return map.rooms.find((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h)
  }

  function edgeKind(orientation: 'h' | 'v', x: number, y: number) {
    return map.edges[`${orientation}:${x}:${y}`]
  }

  function cellStyle(x: number, y: number): string {
    const floor = floorAt(x, y)
    if (floor) return `background: color-mix(in oklab, ${floor} 42%, var(--color-ink-900));`
    const room = roomAt(x, y)
    if (!room) return ''
    return `background: color-mix(in oklab, ${room.color} 8%, transparent);`
  }

  function edgeBoxStyle(edge: EdgeRef): string {
    const w = map.width
    const h = map.height
    if (edge.orientation === 'h') {
      return `left:${(edge.x / w) * 100}%;top:${(edge.y / h) * 100}%;width:${100 / w}%;height:18px;transform:translateY(-50%);`
    }
    return `left:${(edge.x / w) * 100}%;top:${(edge.y / h) * 100}%;width:18px;height:${100 / h}%;transform:translateX(-50%);`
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
    return `left:${(p.x / map.width) * 100}%;top:${(p.y / map.height) * 100}%;width:${(fp.w / map.width) * 100}%;height:${(fp.h / map.height) * 100}%;`
  }
</script>

<div class="guild-map-frame">
  <div class="guild-map-scroll">
    <div class="guild-map-inner relative w-full" style="aspect-ratio: {map.width} / {map.height};">
      <div
        class="absolute inset-0 grid"
        style="grid-template-columns: repeat({map.width}, minmax(0, 1fr)); grid-template-rows: repeat({map.height}, minmax(0, 1fr));"
      >
        {#each Array(map.height) as _, y (y)}
          {#each Array(map.width) as _, x (x)}
            <button
              type="button"
              class="border border-ink-800/60 transition-colors hover:bg-seal-400/10"
              style={cellStyle(x, y)}
              aria-label="Cell {x}, {y}"
              onclick={() => onCellClick(x, y)}
            ></button>
          {/each}
        {/each}
      </div>

      {#each map.rooms as room (room.id)}
        <div
          class="pointer-events-none absolute z-10 flex items-start p-0.5"
          style="left:{(room.x / map.width) * 100}%;top:{(room.y / map.height) *
            100}%;width:{(room.w / map.width) * 100}%;height:{(room.h / map.height) *
            100}%;color:{room.color};"
        >
          <span
            class="max-w-full truncate rounded bg-ink-950/75 px-1 text-[9px] font-semibold {room.active
              ? 'text-jade-200'
              : 'text-ink-300'}"
            title="{room.name} — click the map to build"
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
          <div class="pointer-events-none absolute z-20 p-0.5" style={pieceStyle(p)}>
            <button
              type="button"
              onclick={() => onSelectFurniture(p.id)}
              aria-label={`${f.name} at ${p.x},${p.y}`}
              class="pointer-events-auto flex h-full w-full items-center justify-center overflow-hidden rounded-md border text-xs {selectedPieceId ===
              p.id
                ? 'border-seal-200 shadow-[0_0_0_2px_color-mix(in_oklab,var(--color-seal-400)_55%,transparent)]'
                : 'border-ink-500/50'}"
              style="background: color-mix(in oklab, {p.swatch} 30%, var(--color-ink-900));"
            >
              <span
                class="text-base leading-none sm:text-lg"
                style="transform: rotate({p.rotation}deg) scaleX({p.flipped ? -1 : 1});"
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
          class="absolute z-30 flex items-center justify-center {placingRoom || paletteItem
            ? 'pointer-events-none'
            : ''}"
          style={edgeBoxStyle(edge)}
          aria-label="Edge {edge.orientation} {edge.x},{edge.y} {kind ?? 'empty'}"
          onclick={() => onEdgeClick(edge)}
        >
          <span class="pointer-events-none absolute rounded-full" style={edgeLineStyle(edge)}
          ></span>
          {#if kind === 'door'}
            <span class="relative z-10 text-[10px] leading-none" aria-hidden="true">🚪</span>
          {/if}
        </button>
      {/each}

      {#if placingRoom}
        <div
          class="pointer-events-none absolute inset-x-0 bottom-1 z-40 flex justify-center"
          aria-hidden="true"
        >
          <span class="rounded-full bg-ink-950/90 px-2 py-0.5 text-[10px] text-seal-200">
            Click a cell to place the room top-left
          </span>
        </div>
      {/if}
    </div>
  </div>
</div>

{#if tool === 'floor' || tool === 'wall' || tool === 'door' || tool === 'erase'}
  <p class="mt-1 text-[11px] text-ink-500">
    {#if tool === 'floor'}
      Floor tool: tap a cell inside a room outline (costs 1 plank).
    {:else if tool === 'erase'}
      Erase tool: tap a wall or door edge to remove it.
    {:else}
      {tool === 'wall' ? 'Wall' : 'Door'} tool: tap an edge of a room outline (costs 1 plank).
    {/if}
  </p>
{/if}
