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
  let digestOpen = $state(false)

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

<div class="guild-world">
  <header class="guild-hud">
    <div class="guild-crest" aria-hidden="true">🛡️</div>
    <div class="guild-hud__title">
      <strong>Guild Hall</strong>
      <span class="hidden sm:block"
        >Build your hall, recruit heroes and challenge the boss ladder.</span
      >
    </div>
    <div class="guild-resources">
      {#if data}
        <span class="guild-resource">🏅 <b>{data.fame.total}</b> fame</span>
        <span class="guild-resource">🛋️ <b>{data.comfort.total}</b> comfort</span>
        <span class="guild-resource">🪙 <b>{data.tavern.coins}</b> coins</span>
        <span class="guild-resource">🪵 <b>{data.planks}</b> planks</span>
      {/if}
      <button
        type="button"
        class="guild-tab !px-2"
        aria-label="Refresh guild"
        disabled={busy}
        onclick={refresh}>↻</button
      >
    </div>
  </header>

  {#if error}
    <p class="banner mt-2" style={accentStyle(ACCENT.ember)} role="alert">{error}</p>
  {/if}

  {#if !data}
    <p class="banner mt-2 flex items-center gap-2" style={accentStyle(ACCENT.azure)}>
      <Spinner size={16} label="Loading guild" /> Loading…
    </p>
  {:else}
    {#if data.digest.entries.length}
      <section class="panel mt-2 px-2.5 py-1.5" aria-label="Guild digest">
        <div class="flex items-center gap-2">
          <span class="eyebrow shrink-0 text-ink-400">Digest</span>
          <span class="min-w-0 flex-1 truncate text-[11px] text-ink-300">
            {data.digest.entries.at(-1)?.text ?? data.digest.suggestion}
          </span>
          <button
            type="button"
            class="guild-tab !min-h-7 !py-0.5 !px-2 text-[10px]"
            aria-expanded={digestOpen}
            onclick={() => (digestOpen = !digestOpen)}
          >
            {digestOpen ? 'Hide' : `History ${data.digest.entries.length}`}
          </button>
          <button
            type="button"
            class="guild-tab !min-h-7 !py-0.5 !px-2 text-[10px]"
            disabled={busy}
            onclick={dismissDigest}
          >
            Dismiss
          </button>
        </div>
        {#if digestOpen}
          <p class="mt-1.5 text-[11px] text-ink-300">💡 {data.digest.suggestion}</p>
          <ul class="mt-1 space-y-0.5 text-[11px] text-ink-300">
            {#each data.digest.entries.slice(-6) as entry (entry.id)}
              <li>• {entry.text}</li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}

    <div class="guild-tabs" role="tablist" aria-label="Guild sections">
      {#each [{ id: 'hall', label: '🏛️ Map' }, { id: 'heroes', label: `🍺 Heroes ${data.tavern.heroes.length}` }, { id: 'quests', label: `📜 Quests ${data.quests.activeCount}/${data.quests.slots}` }, { id: 'boss', label: data.boss.encounter ? '💀 Boss fight' : '💀 Boss ladder' }] as t (t.id)}
        <button
          type="button"
          role="tab"
          class="guild-tab"
          aria-selected={tab === t.id}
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
</div>
