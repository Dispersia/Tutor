<script lang="ts">
  import { ACCENT, accentStyle } from '#lib/theme'
  import type { WorkshopUpgradeView, WorkshopView } from '#lib/engagement'

  interface Props {
    workshop: WorkshopView
    busy: boolean
    error: string
    onBuy: (id: string) => void
  }

  let { workshop, busy, error, onBuy }: Props = $props()
  let selectedId = $state<string | null>(null)

  const selected = $derived<WorkshopUpgradeView>(
    workshop.upgrades.find((u) => u.id === selectedId) ??
      workshop.upgrades.find((u) => !u.owned) ??
      workshop.upgrades[0]!,
  )

  function buyNext() {
    onBuy(selected.id)
  }

  function labelFor(u: WorkshopUpgradeView): string {
    if (u.owned) return 'Built'
    if (!u.levelOk) return `Needs Lv ${u.level}`
    if (!u.canAfford) return `${u.cost} coins`
    return `${u.cost} coins`
  }
</script>

<section
  class="panel panel-accent mt-2 p-3"
  style={accentStyle(ACCENT.violet)}
  aria-label="Workshop"
>
  <div class="flex items-baseline justify-between gap-2.5">
    <h2 class="eyebrow" style="color: var(--accent)">Workshop</h2>
    <span class="text-xs text-ink-400"
      >{workshop.built}/{workshop.total} built · 🪙 {workshop.coins}</span
    >
  </div>

  <div class="mt-2 grid grid-cols-3 gap-2">
    {#each workshop.upgrades as u (u.id)}
      <button
        type="button"
        onclick={() => (selectedId = u.id)}
        class="flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center transition-colors {u.owned
          ? 'border-seal-400/50 bg-seal-400/10 text-ink-100'
          : 'border-ink-700 bg-ink-900/50 text-ink-500'}"
        style={selected.id === u.id ? `box-shadow: 0 0 0 2px ${ACCENT.violet}` : ''}
      >
        <span class="text-2xl" style={u.owned ? '' : 'filter: grayscale(1); opacity: 0.45'}
          >{u.icon}</span
        >
        <span class="text-[10px] leading-tight">{u.owned ? u.name : 'Empty plot'}</span>
      </button>
    {/each}
  </div>

  <div class="mt-2 border-t border-ink-700 pt-2">
    <p class="text-sm text-ink-200">
      <span aria-hidden="true">{selected.icon}</span>
      {selected.name}
      <span class="text-xs text-ink-400">· {labelFor(selected)}</span>
    </p>
    <p class="text-xs text-ink-400">{selected.description}</p>
    {#if !selected.owned}
      <button
        type="button"
        onclick={buyNext}
        disabled={busy || selected.locked}
        class="btn btn-primary mt-2 w-full py-2 text-xs"
        title={selected.locked ? 'Reach the level requirement and save up coins' : ''}
      >
        {#if !selected.levelOk}
          Needs {selected.skill} Lv {selected.level} (you have {selected.currentLevel})
        {:else if !selected.canAfford}
          Need {selected.cost - workshop.coins} more coins
        {:else if busy}
          Building…
        {:else}
          Build for {selected.cost} coins
        {/if}
      </button>
    {/if}
    {#if error}
      <p class="mt-2 text-xs text-ember-300" role="alert">{error}</p>
    {/if}
  </div>
</section>
