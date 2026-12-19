<script lang="ts">
  import type { GuildView } from '#lib/guild'

  interface Props {
    data: GuildView
    paletteItem: string | null
    paletteOpen: boolean
    onToggleOpen: () => void
    onPick: (itemId: string) => void
  }

  let { data, paletteItem, paletteOpen, onToggleOpen, onPick }: Props = $props()

  const map = $derived(data.map)
</script>

<div class="guild-box">
  <button
    type="button"
    class="flex w-full items-center justify-between text-left font-display text-sm text-ink-100"
    aria-expanded={paletteOpen}
    onclick={onToggleOpen}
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
          onclick={() => onPick(f.itemId)}
          title="{f.name} · +{f.comfort} comfort"
        >
          <span aria-hidden="true">{f.icon}</span>
          <span class="min-w-0 flex-1 truncate">{f.name}</span>
          <span class="text-[10px] text-ink-400">{placed}/{owned}</span>
        </button>
      {/each}
    </div>
  {/if}
</div>
