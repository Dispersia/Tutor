<script lang="ts">
  import { onMount } from 'svelte'
  import { goto } from '$app/navigation'
  import { page } from '$app/state'
  import { href } from '#lib/paths'
  import { activeDeck, loadActiveDeck } from '#lib/activeDeck.svelte'
  import { cachedResource } from '#lib/resource.svelte'
  import { compactAgo, type HistoryCard } from '#lib/learnhistory'
  import { ACCENT } from '#lib/theme'
  import Spinner from '#lib/components/Spinner.svelte'

  const decks = $derived(activeDeck.decks)
  const selected = $derived(
    page.url.searchParams.get('deck') ?? activeDeck.id ?? decks[0]?.id ?? '',
  )
  const list = cachedResource<{ cards: HistoryCard[] }>(() =>
    selected ? `/api/decks/${selected}/history` : undefined,
  )
  const cards = $derived(list.data?.cards ?? [])
  const deck = $derived(decks.find((d) => d.id === selected))

  let open = $state<Record<string, boolean>>({})

  onMount(() => {
    if (!activeDeck.loaded) void loadActiveDeck()
  })

  function pick(e: Event) {
    const value = (e.currentTarget as HTMLSelectElement).value
    void goto(href(value ? `/learn/history?deck=${value}` : '/learn/history'), {
      replaceState: true,
    })
  }

  function toggle(cardId: string) {
    open = { ...open, [cardId]: !open[cardId] }
  }

  const scoreAccent = (score: number) => (score >= 65 ? ACCENT.jade : ACCENT.ember)

  const when = (ts: number) =>
    new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
</script>

<div class="flex items-center gap-2.5 border-b border-ink-700 pt-2 pb-2">
  <a href={href('/learn')} class="link link-btn shrink-0 text-sm">← Learn</a>
  <h1 class="display min-w-0 truncate text-2xl text-ink-100">History</h1>
  {#if decks.length > 1}
    <select value={selected} onchange={pick} aria-label="Path" class="field ml-auto w-auto text-xs">
      {#each decks as d (d.id)}
        <option value={d.id}>{d.name}</option>
      {/each}
    </select>
  {/if}
</div>

{#if !activeDeck.loaded || list.loading}
  <p class="banner mt-2 flex items-center gap-2" style="--accent: {ACCENT.azure}">
    <Spinner size={14} label="Loading history" /> Loading…
  </p>
{:else if list.error}
  <p class="banner mt-2" style="--accent: {ACCENT.ember}" role="alert">{list.error}</p>
{:else if !selected}
  <p class="empty mt-2">
    No path yet. <a class="link" href={href('/learn')}>Start one →</a>
  </p>
{:else if cards.length === 0}
  <p class="empty mt-2">No completed cards yet. Practice a path and its cards show up here.</p>
{:else}
  <p class="sub mt-2">
    {cards.length} card{cards.length === 1 ? '' : 's'}{deck ? ` · ${deck.name}` : ''}
  </p>
  <ul class="mt-2 divide-y divide-ink-800 overflow-hidden rounded-[14px] border border-ink-700">
    {#each cards as c (c.cardId)}
      {@const latest = c.versions[0]}
      <li>
        <button
          type="button"
          onclick={() => toggle(c.cardId)}
          aria-expanded={open[c.cardId]}
          class="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-ink-850"
        >
          <span class="display w-16 shrink-0 truncate text-base text-ink-100" title={c.front}
            >{c.back}</span
          >
          <span class="w-16 shrink-0 truncate text-xs text-ink-500">{c.reading}</span>
          <span
            class="min-w-0 flex-1 truncate text-xs"
            style="color: {scoreAccent(latest?.score ?? 0)}">{latest?.exercise ?? ''}</span
          >
          {#if c.learned}
            <span class="shrink-0 text-xs text-jade-400" title="Learned">✓</span>
          {/if}
          <span class="shrink-0 text-xs text-ink-500 tabular-nums"
            >{compactAgo(c.versions[0]?.at ?? 0)}</span
          >
          <span class="w-8 shrink-0 text-right text-xs text-ink-500 tabular-nums">{c.attempts}</span
          >
        </button>
        {#if open[c.cardId]}
          <ol class="bg-ink-900/60">
            {#each c.versions as v, i (i)}
              <li
                class="flex items-center gap-2.5 border-t border-ink-800 py-1.5 pr-3 pl-6 text-xs"
              >
                <span class="w-24 shrink-0 tabular-nums text-ink-500">{when(v.at)}</span>
                <span class="min-w-0 flex-1 truncate" style="color: {scoreAccent(v.score)}"
                  >{v.exercise}</span
                >
                <span class="shrink-0 tabular-nums text-ink-400">{v.score}%</span>
              </li>
            {/each}
          </ol>
        {/if}
      </li>
    {/each}
  </ul>
{/if}
<div class="h-4"></div>
