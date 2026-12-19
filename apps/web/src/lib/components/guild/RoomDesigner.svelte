<script lang="ts">
  import type { FurnitureDefDTO, GuildPlacement, RoomViewDTO } from '#lib/guild'

  interface Props {
    room: RoomViewDTO
    placements: GuildPlacement[]
    furniture: FurnitureDefDTO[]
    inventory: Record<string, number>
    swatches: string[]
    placedCounts: Map<string, number>
    paletteItem: string | null
    selectedPieceId: string | null
    dirty: boolean
    busy: boolean
    onPlace: (x: number, y: number) => void
    onSelectPiece: (p: GuildPlacement) => void
    onPalette: (itemId: string | null) => void
    onRotate: () => void
    onFlip: () => void
    onSwatch: (color: string) => void
    onRemove: () => void
    onSave: () => void
    onDiscard: () => void
  }

  let {
    room,
    placements,
    furniture,
    inventory,
    swatches,
    placedCounts,
    paletteItem,
    selectedPieceId,
    dirty,
    busy,
    onPlace,
    onSelectPiece,
    onPalette,
    onRotate,
    onFlip,
    onSwatch,
    onRemove,
    onSave,
    onDiscard,
  }: Props = $props()

  const furnitureMap = $derived(new Map(furniture.map((f) => [f.itemId, f])))
  const selectedPiece = $derived(placements.find((p) => p.id === selectedPieceId) ?? null)

  function footprintOf(itemId: string, rotation: number): { w: number; h: number } {
    const f = furnitureMap.get(itemId)
    if (!f) return { w: 1, h: 1 }
    return rotation === 90 || rotation === 270 ? { w: f.h, h: f.w } : { w: f.w, h: f.h }
  }

  function placementStyle(p: GuildPlacement): string {
    const fp = footprintOf(p.itemId, p.rotation)
    return `left:${(p.x / room.width) * 100}%;top:${(p.y / room.height) * 100}%;width:${(fp.w / room.width) * 100}%;height:${(fp.h / room.height) * 100}%;`
  }

  function swatchOf(p: GuildPlacement): string {
    return p.swatch || '#c98a5e'
  }
</script>

<div class="mt-3">
  <div class="mb-1 flex items-center justify-between text-xs text-ink-300">
    <span class="display">{room.icon} {room.name}</span>
    <span class="text-ink-400">{room.width}×{room.height} · {room.comfort.total} comfort</span>
  </div>
  <div
    class="relative w-full overflow-hidden rounded-xl border border-ink-700 bg-ink-900/50"
    style="aspect-ratio: {room.width} / {room.height};"
  >
    <div
      class="absolute inset-0 grid"
      style="grid-template-columns: repeat({room.width}, minmax(0, 1fr)); grid-template-rows: repeat({room.height}, minmax(0, 1fr));"
    >
      {#each Array(room.height) as _, y (y)}
        {#each Array(room.width) as _, x (x)}
          <button
            type="button"
            class="border border-ink-800/60 transition-colors hover:bg-seal-400/10"
            aria-label="Cell {x}, {y}"
            onclick={() => onPlace(x, y)}
          ></button>
        {/each}
      {/each}
    </div>
    {#each placements as p (p.id)}
      {@const f = furnitureMap.get(p.itemId)}
      {#if f}
        <div class="pointer-events-none absolute p-0.5" style={placementStyle(p)}>
          <button
            type="button"
            onclick={() => onSelectPiece(p)}
            aria-label={`${f.name} at ${p.x},${p.y}`}
            class="pointer-events-auto flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-lg border text-xs transition-shadow {selectedPieceId ===
            p.id
              ? 'border-seal-300 shadow-[0_0_0_2px_color-mix(in_oklab,var(--color-seal-400)_55%,transparent)]'
              : 'border-ink-600/70'}"
            style="background: color-mix(in oklab, {swatchOf(p)} 26%, var(--color-ink-900));"
          >
            <span
              class="text-lg leading-none"
              style="transform: rotate({p.rotation}deg) scaleX({p.flipped ? -1 : 1});"
              aria-hidden="true">{f.icon}</span
            >
            <span class="hidden max-w-full truncate px-1 text-[9px] text-ink-100 sm:block"
              >{f.name}</span
            >
          </button>
        </div>
      {/if}
    {/each}
  </div>

  <div class="mt-2 flex flex-wrap items-center gap-1.5">
    {#if selectedPiece}
      <span class="text-[11px] text-ink-400">
        Selected: {furnitureMap.get(selectedPiece.itemId)?.name}
      </span>
      <button type="button" class="btn btn-ghost px-2 py-1 text-[11px]" onclick={onRotate}>
        Rotate 90°
      </button>
      <button type="button" class="btn btn-ghost px-2 py-1 text-[11px]" onclick={onFlip}>
        Flip
      </button>
      {#each swatches as color (color)}
        <button
          type="button"
          class="h-6 w-6 rounded-full border {selectedPiece.swatch === color
            ? 'border-ink-100'
            : 'border-ink-600'}"
          style="background: {color};"
          aria-label="Swatch {color}"
          onclick={() => onSwatch(color)}
        ></button>
      {/each}
      <button
        type="button"
        class="btn btn-ghost px-2 py-1 text-[11px] text-ember-300"
        onclick={onRemove}
      >
        Remove
      </button>
    {/if}
  </div>

  <div class="mt-3">
    <p class="eyebrow text-ink-400">Furniture palette</p>
    <p class="text-[11px] text-ink-500">
      Pick a piece, then tap a cell to place it. Tap a placed piece to move or style it.
    </p>
    <div class="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-4">
      {#each furniture as f (f.id)}
        {@const owned = inventory[f.itemId] ?? 0}
        {@const placed = placedCounts.get(f.itemId) ?? 0}
        <button
          type="button"
          disabled={owned <= 0}
          onclick={() => onPalette(paletteItem === f.itemId ? null : f.itemId)}
          class="rounded-lg border p-1.5 text-left text-[11px] transition-colors {paletteItem ===
          f.itemId
            ? 'border-seal-400/60 bg-seal-400/10 text-ink-100'
            : owned > 0
              ? 'border-ink-700 bg-ink-900/40 text-ink-200 hover:border-ink-600'
              : 'border-ink-800 bg-ink-900/20 text-ink-500 opacity-60'}"
          title="{f.name} · {f.w}×{f.h} · comfort {f.comfort} · theme {f.theme}"
        >
          <span aria-hidden="true">{f.icon}</span>
          {f.name}
          <span class="block text-[10px] text-ink-400">
            {placed}/{owned} placed · +{f.comfort} ☺
          </span>
        </button>
      {/each}
    </div>
  </div>

  <div class="mt-3 flex gap-2">
    <button
      type="button"
      class="btn btn-primary flex-1 py-2 text-xs"
      disabled={busy || !dirty}
      onclick={onSave}
    >
      {busy ? 'Saving…' : dirty ? 'Save layout' : 'Saved'}
    </button>
    <button
      type="button"
      class="btn btn-ghost px-3 py-2 text-xs"
      disabled={busy || !dirty}
      onclick={onDiscard}
    >
      Discard
    </button>
  </div>
</div>
