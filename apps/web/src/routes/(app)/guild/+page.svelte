<script lang="ts">
  import { onMount } from 'svelte'
  import { cachedResource } from '#lib/resource.svelte'
  import { useSkills } from '#lib/skills/store.svelte'
  import { ACCENT, accentStyle } from '#lib/theme'
  import { getGuild, markGuildDigestSeen, type GuildView } from '#lib/guild'
  import HallPanel from '#lib/components/guild/HallPanel.svelte'
  import HeroPanel from '#lib/components/guild/HeroPanel.svelte'
  import QuestPanel from '#lib/components/guild/QuestPanel.svelte'
  import BossPanel from '#lib/components/guild/BossPanel.svelte'
  import Spinner from '#lib/components/Spinner.svelte'

  type Tab = 'hall' | 'quests' | 'heroes' | 'boss'

  const guild = cachedResource<GuildView>('/api/guild', {
    auto: false,
    fetch: () => getGuild(),
    fallback: 'Could not load your guild.',
  })
  const board = useSkills()
  const data = $derived(guild.data ?? null)
  const itemMap = $derived(board.itemMap)

  let tab = $state<Tab>('hall')
  let busy = $state(false)
  let error = $state('')

  onMount(() => {
    void refresh()
    if (!board.data) void board.refresh()
  })

  async function refresh() {
    error = ''
    const ok = await guild.refresh()
    if (!ok) error = guild.error
    await board.refresh().catch(() => {})
  }

  async function dismissDigest() {
    if (busy || !data) return
    busy = true
    error = ''
    try {
      await markGuildDigestSeen()
      await refresh()
    } catch (e) {
      error = (e as Error).message
    } finally {
      busy = false
    }
  }
</script>

<header class="border-b border-ink-700 pt-4 pb-4">
  <div class="flex items-start justify-between gap-4">
    <div class="min-w-0">
      <h1 class="display text-3xl text-ink-100">Guild</h1>
      <p class="sub mt-2">
        {#if data}
          🏅 {data.fame.total} fame · 🛋️ {data.comfort.total} comfort · ✨ {data.hallScore} hall score
          · 🪙 {data.tavern.coins}
        {:else}
          Build the hall, recruit heroes, post quests and challenge the boss ladder.
        {/if}
      </p>
    </div>
    <button
      type="button"
      class="btn btn-ghost shrink-0 px-3 py-2 text-xs"
      disabled={busy}
      onclick={refresh}
    >
      Refresh
    </button>
  </div>
</header>

{#if error}
  <p class="banner mt-4" style={accentStyle(ACCENT.ember)} role="alert">{error}</p>
{/if}

{#if !data}
  <p class="banner mt-4 flex items-center gap-2" style={accentStyle(ACCENT.azure)}>
    <Spinner size={16} label="Loading guild" /> Loading…
  </p>
{:else}
  {#if data.digest.entries.length}
    <section
      class="panel panel-accent mt-4 p-3"
      style={accentStyle(ACCENT.gold)}
      aria-label="Guild digest"
    >
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <h2 class="eyebrow" style="color: var(--accent)">Guild digest</h2>
          <p class="mt-1 text-xs text-ink-300">💡 {data.digest.suggestion}</p>
        </div>
        <button
          type="button"
          class="btn btn-ghost shrink-0 px-2 py-1 text-[11px]"
          disabled={busy}
          onclick={dismissDigest}
        >
          Dismiss
        </button>
      </div>
      <ul class="mt-2 space-y-1 text-xs text-ink-300">
        {#each data.digest.entries.slice(-6) as entry (entry.id)}
          <li>• {entry.text}</li>
        {/each}
      </ul>
    </section>
  {/if}

  <div class="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Guild sections">
    {#each [{ id: 'hall', label: '🏛️ Hall' }, { id: 'heroes', label: `🍺 Heroes ${data.tavern.heroes.length}` }, { id: 'quests', label: `📜 Quests ${data.quests.activeCount}/${data.quests.slots}` }, { id: 'boss', label: data.boss.encounter ? '💀 Boss fight' : '💀 Boss ladder' }] as t (t.id)}
      <button
        type="button"
        role="tab"
        aria-selected={tab === t.id}
        class="btn min-h-10 px-3 py-1.5 text-xs {tab === t.id ? 'btn-primary' : 'btn-ghost'}"
        onclick={() => (tab = t.id as Tab)}
      >
        {t.label}
      </button>
    {/each}
  </div>

  {#if tab === 'hall'}
    <HallPanel {data} onRefresh={refresh} />
  {:else if tab === 'heroes'}
    <HeroPanel {data} onRefresh={refresh} />
  {:else if tab === 'quests'}
    <QuestPanel {data} {itemMap} onRefresh={refresh} />
  {:else}
    <BossPanel {data} {itemMap} onRefresh={refresh} />
  {/if}
{/if}
