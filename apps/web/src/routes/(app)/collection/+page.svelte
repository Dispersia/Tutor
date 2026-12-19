<script lang="ts">
  import { onMount } from 'svelte'
  import { cachedResource } from '#lib/resource.svelte'
  import type { CollectionView } from '#lib/engagement'
  import { ACCENT, accentStyle, tierAccent } from '#lib/theme'
  import Spinner from '#lib/components/Spinner.svelte'

  const collection = cachedResource<CollectionView>('/api/collection', { auto: false })
  const data = $derived(collection.data ?? null)
  const unlocked = $derived(data?.achievements.filter((a) => a.unlocked).length ?? 0)

  onMount(() => {
    void collection.refresh()
  })
</script>

<header class="border-b border-ink-700 pt-2 pb-2">
  <h1 class="display text-2xl text-ink-100">Collection</h1>
  <p class="sub mt-2">
    {#if data}
      {unlocked}/{data.achievements.length} achievements · {data.totalItems} items discovered · {data.totalMonsters}/{data
        .monsters.length} monsters defeated
    {:else}
      Everything you have found and defeated.
    {/if}
  </p>
</header>

{#if collection.error}
  <p class="banner mt-2" style={accentStyle(ACCENT.ember)} role="alert">{collection.error}</p>
{:else if !data}
  <p class="banner mt-2 flex items-center gap-2" style={accentStyle(ACCENT.azure)}>
    <Spinner size={16} label="Loading collection" /> Loading…
  </p>
{:else}
  <section class="mt-2" aria-label="Achievements">
    <h2 class="eyebrow text-ink-400">Achievements</h2>
    <div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {#each data.achievements as a (a.id)}
        <div
          class="rounded-xl border p-3 {a.unlocked
            ? 'border-seal-400/50 bg-seal-400/10'
            : 'border-ink-700 bg-ink-900/40 opacity-60'}"
        >
          <span class="text-xl" aria-hidden="true">{a.icon}</span>
          <p class="display mt-1 text-sm {a.unlocked ? 'text-ink-100' : 'text-ink-400'}">
            {a.name}
          </p>
          <p class="text-xs text-ink-400">{a.description}</p>
        </div>
      {/each}
    </div>
  </section>

  <section class="mt-3" aria-label="Monsters">
    <h2 class="eyebrow text-ink-400">Bestiary</h2>
    <div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {#each data.monsters as m (m.id)}
        <div
          class="rounded-xl border p-3 {m.count > 0
            ? 'border-ember-500/40 bg-ember-950/20'
            : 'border-ink-700 bg-ink-900/40 opacity-55'}"
        >
          <span class="text-xl" aria-hidden="true">{m.icon}</span>
          <p class="display mt-1 text-sm {m.count > 0 ? 'text-ink-100' : 'text-ink-400'}">
            {m.name}
          </p>
          <p class="text-xs text-ink-400">
            {#if m.count > 0}
              defeated ×{m.count}
            {:else}
              not yet defeated
            {/if}
          </p>
        </div>
      {/each}
    </div>
  </section>

  <section class="mt-3" aria-label="Items discovered">
    <h2 class="eyebrow text-ink-400">Items discovered</h2>
    {#if data.items.length === 0}
      <p class="mt-2 text-xs text-ink-400">Gather or win something to start your collection.</p>
    {:else}
      <div class="mt-2 flex flex-wrap gap-1.5">
        {#each data.items as item (item.itemId)}
          <span class="chip" style={accentStyle(tierAccent(item.tier))} title="×{item.count} found">
            <span aria-hidden="true">{item.icon}</span>
            {item.name}
            <span class="chip__have">×{item.count}</span>
          </span>
        {/each}
      </div>
    {/if}
  </section>
{/if}
