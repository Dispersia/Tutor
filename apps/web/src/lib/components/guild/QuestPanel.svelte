<script lang="ts">
  import type { ItemDTO } from '#lib/skills'
  import DesignSelect from '#lib/components/DesignSelect.svelte'
  import DesignToggle from '#lib/components/DesignToggle.svelte'
  import DesignStepper from '#lib/components/DesignStepper.svelte'
  import { ACCENT, accentStyle } from '#lib/theme'
  import { postGuildQuest, settleGuildQuests, type GuildView, type QuestViewDTO } from '#lib/guild'

  interface Props {
    data: GuildView
    itemMap: Map<string, ItemDTO>
    onRefresh: () => Promise<void>
  }

  let { data, itemMap, onRefresh }: Props = $props()

  let regionId = $state('')
  let kind = $state<'gather' | 'hunt' | 'explore'>('gather')
  let target = $state('')
  let difficulty = $state(1)
  let duration = $state('standard')
  let party = $state<'locals' | 'heroes'>('heroes')
  let heroIds = $state<string[]>([])
  let purse = $state(20)
  let feast = $state(false)
  let busy = $state(false)
  let error = $state('')
  let now = $state(Date.now())

  const quests = $derived(data.quests)
  const selectedRegion = $derived(
    quests.regions.find((r) => r.id === regionId) ?? quests.regions[0] ?? null,
  )
  const targets = $derived(selectedRegion ? selectedRegion.targets[kind] : [])
  const difficultyDef = $derived(
    quests.difficulties.find((d) => d.level === difficulty) ?? quests.difficulties[0]!,
  )
  const eligibleHeroes = $derived(data.tavern.heroes.filter((h) => h.active && h.status === 'idle'))

  $effect(() => {
    const timer = setInterval(() => (now = Date.now()), 1000)
    return () => clearInterval(timer)
  })

  $effect(() => {
    if (regionId || !quests.regions.length) return
    const start = quests.regions.find((r) => r.unlocked) ?? quests.regions[0]!
    regionId = start.id
    target = start.targets[kind][0] ?? ''
    purse = Math.max(purse, difficultyDef.minPurse)
  })

  function pickRegion(id: string) {
    const region = quests.regions.find((r) => r.id === id)
    if (!region) return
    regionId = id
    target = region.targets[kind][0] ?? ''
  }

  function pickKind(next: 'gather' | 'hunt' | 'explore') {
    kind = next
    target = selectedRegion?.targets[next][0] ?? ''
  }

  function pickDifficulty(level: number) {
    difficulty = level
    const def = quests.difficulties.find((d) => d.level === level)
    if (def && party === 'locals') purse = Math.max(purse, def.minPurse)
  }

  function toggleHero(id: string) {
    heroIds = heroIds.includes(id) ? heroIds.filter((x) => x !== id) : [...heroIds, id]
  }

  function itemLabel(id: string): string {
    const item = itemMap.get(id)
    return item ? `${item.icon} ${item.name}` : id.replaceAll('_', ' ')
  }

  function lootText(list: { item: string; count: number }[]): string {
    return list.map((l) => `${itemLabel(l.item)} ×${l.count}`).join(', ')
  }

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

  function postBody(regionId: string) {
    return {
      kind,
      region: regionId,
      target,
      difficulty,
      duration,
      party,
      heroIds: party === 'heroes' ? heroIds : [],
      purse: party === 'locals' ? purse : 0,
      feast,
    }
  }

  function post() {
    if (!selectedRegion) return
    if (party === 'heroes' && !heroIds.length) {
      error = 'pick at least one idle hero'
      return
    }
    void act(async () => {
      await postGuildQuest(postBody(selectedRegion.id))
      heroIds = []
    })
  }

  function remainingMs(q: QuestViewDTO): number {
    return Math.max(0, q.endsAt - now)
  }

  function timeLabel(ms: number): string {
    const s = Math.ceil(ms / 1000)
    if (s < 60) return `${s}s`
    return `${Math.floor(s / 60)}m ${s % 60}s`
  }

  function progressPct(q: QuestViewDTO): number {
    if (!q.durationMs) return 100
    return Math.min(100, Math.max(0, ((now - q.startedAt) / q.durationMs) * 100))
  }
</script>

<section class="panel mt-2 p-2.5" style={accentStyle(ACCENT.azure)} aria-label="Quest board">
  <div class="flex flex-wrap items-baseline justify-between gap-2">
    <h2 class="eyebrow" style="color: var(--accent)">Quest board</h2>
    <span class="text-xs text-ink-400">
      {quests.activeCount}/{quests.slots} slots · comfort bonus +{quests.comfortBonus} yield
    </span>
  </div>

  {#if error}
    <p class="mt-2 text-xs text-ember-300" role="alert">{error}</p>
  {/if}

  <div class="mt-2">
    <p class="eyebrow text-ink-400">Regions</p>
    <div class="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
      {#each quests.regions as region (region.id)}
        <button
          type="button"
          disabled={!region.unlocked}
          onclick={() => pickRegion(region.id)}
          class="rounded-xl border p-2 text-left text-xs transition-colors {regionId === region.id
            ? 'border-seal-400/60 bg-seal-400/10 text-ink-100'
            : region.unlocked
              ? 'border-ink-700 bg-ink-900/40 text-ink-200 hover:border-ink-600'
              : 'border-ink-800 bg-ink-900/20 text-ink-500 opacity-60'}"
        >
          <span class="display block text-sm">{region.icon} {region.name}</span>
          <span class="block text-[11px] text-ink-400">
            {region.unlocked ? region.description : region.lockReason}
          </span>
        </button>
      {/each}
    </div>
  </div>

  <div class="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
    <div>
      <p class="eyebrow text-ink-400">Objective</p>
      <div class="mt-1 flex gap-1.5">
        {#each quests.kinds as k (k.kind)}
          <button
            type="button"
            class="btn min-h-9 flex-1 px-2 py-1.5 text-[11px] {kind === k.kind
              ? 'btn-primary'
              : 'btn-ghost'}"
            onclick={() => pickKind(k.kind as 'gather' | 'hunt' | 'explore')}
          >
            {k.icon}
            {k.name}
          </button>
        {/each}
      </div>
      <div class="mt-2 text-[11px] text-ink-400">
        Target
        <div class="mt-1">
          <DesignSelect
            value={target}
            options={targets.map((t) => ({ value: t, label: t.replaceAll('_', ' ') }))}
            onChange={(value) => (target = value)}
            ariaLabel="Quest target"
          />
        </div>
      </div>
    </div>
    <div>
      <p class="eyebrow text-ink-400">Draft</p>
      <div class="mt-1 grid grid-cols-2 gap-2">
        <div class="text-[11px] text-ink-400">
          Difficulty
          <div class="mt-1">
            <DesignSelect
              value={String(difficulty)}
              options={quests.difficulties.map((d) => ({
                value: String(d.level),
                label: `${d.name} · Lv ${d.levelReq} · ${d.fame} fame`,
              }))}
              onChange={(value) => pickDifficulty(Number(value))}
              ariaLabel="Quest difficulty"
            />
          </div>
        </div>
        <div class="text-[11px] text-ink-400">
          Duration
          <div class="mt-1">
            <DesignSelect
              value={duration}
              options={quests.durations.map((d) => ({ value: d.id, label: d.name }))}
              onChange={(value) => (duration = value)}
              ariaLabel="Quest duration"
            />
          </div>
        </div>
      </div>
      <div class="mt-2 flex gap-1.5">
        <button
          type="button"
          class="btn min-h-9 flex-1 px-2 py-1.5 text-[11px] {party === 'heroes'
            ? 'btn-primary'
            : 'btn-ghost'}"
          onclick={() => (party = 'heroes')}
        >
          Your heroes
        </button>
        <button
          type="button"
          class="btn min-h-9 flex-1 px-2 py-1.5 text-[11px] {party === 'locals'
            ? 'btn-primary'
            : 'btn-ghost'}"
          onclick={() => (party = 'locals')}
        >
          Locals
        </button>
      </div>
    </div>
  </div>

  {#if quests.feastAvailable}
    <div class="mt-2">
      <DesignToggle
        checked={feast}
        label={`Dining Hall feast · ${quests.feastCost} cooked trout · +8% odds, +20% yield`}
        onToggle={(value) => (feast = value)}
      />
    </div>
  {/if}

  {#if party === 'heroes'}
    <div class="mt-2">
      <p class="eyebrow text-ink-400">Send heroes (1–3 idle, active)</p>
      {#if !eligibleHeroes.length}
        <p class="mt-1 text-xs text-ink-400">
          No idle active heroes — recruit or rest some at the tavern.
        </p>
      {:else}
        <div class="mt-1 flex flex-wrap gap-1.5">
          {#each eligibleHeroes as hero (hero.id)}
            <button
              type="button"
              class="btn min-h-9 px-2 py-1.5 text-[11px] {heroIds.includes(hero.id)
                ? 'btn-primary'
                : 'btn-ghost'}"
              onclick={() => toggleHero(hero.id)}
            >
              {hero.classIcon}
              {hero.name} · Lv {hero.level}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    <div class="mt-2 text-[11px] text-ink-400">
      Gold purse (min {difficultyDef.minPurse} · you have 🪙 {data.tavern.coins})
      <div class="mt-1">
        <DesignStepper
          value={purse}
          min={difficultyDef.minPurse}
          step={10}
          onChange={(value) => (purse = value)}
          ariaLabel="Gold purse"
        />
      </div>
    </div>
    <p class="mt-1 text-[11px] text-ink-500">
      Locals take the purse up front and deliver materials after the timer.
    </p>
  {/if}

  <button
    type="button"
    class="btn btn-primary mt-3 w-full py-2 text-xs"
    disabled={busy ||
      !selectedRegion ||
      !selectedRegion.unlocked ||
      quests.activeCount >= quests.slots ||
      !target}
    onclick={post}
  >
    {busy ? 'Posting…' : quests.activeCount >= quests.slots ? 'Quest board is full' : 'Post quest'}
  </button>

  <div class="mt-2 flex items-center justify-between">
    <p class="eyebrow text-ink-400">Active quests</p>
    <button
      type="button"
      class="btn btn-ghost px-2 py-1 text-[11px]"
      disabled={busy}
      onclick={() => act(() => settleGuildQuests())}
    >
      Check / settle
    </button>
  </div>
  {#if !quests.active.length}
    <p class="mt-1 text-xs text-ink-400">No quests out right now.</p>
  {:else}
    <div class="mt-1.5 space-y-2">
      {#each quests.active as q (q.id)}
        {@const ms = remainingMs(q)}
        <div class="rounded-xl border border-ink-700 bg-ink-900/40 p-2.5 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-1">
            <span class="display text-ink-100">
              {q.kind} · {q.regionName} · {q.target.replaceAll('_', ' ')}
            </span>
            <span class="text-ink-400">
              {q.party === 'heroes'
                ? `heroes ${q.heroNames.join(', ')}`
                : `locals · purse ${q.purse}`}
            </span>
          </div>
          <div class="mt-1.5 h-1.5 overflow-hidden rounded bg-ink-800">
            <i class="block h-full bg-seal-400" style="width: {progressPct(q)}%"></i>
          </div>
          <div class="mt-1 flex items-center justify-between text-[11px] text-ink-400">
            <span>{ms > 0 ? `${timeLabel(ms)} left` : 'Ready — check / settle'}</span>
            <span>{q.chance === null ? '' : `${Math.round(q.chance * 100)}% odds`}</span>
          </div>
        </div>
      {/each}
    </div>
  {/if}

  {#if quests.recent.length}
    <div class="mt-2">
      <p class="eyebrow text-ink-400">Recent stories</p>
      <div class="mt-1.5 space-y-2">
        {#each quests.recent as q (q.id)}
          <div
            class="rounded-xl border p-2.5 text-xs {q.result?.success
              ? 'border-jade-500/40 bg-jade-950/20'
              : 'border-ember-500/40 bg-ember-950/20'}"
          >
            <div class="flex flex-wrap items-center justify-between gap-1">
              <span class="display text-ink-100">{q.story?.title ?? q.templateId}</span>
              <span class="text-[11px] text-ink-400">
                {q.result?.success ? 'Success' : 'Partial'} · +{q.result?.fame ?? 0} fame · +{q
                  .result?.xp ?? 0} XP
              </span>
            </div>
            {#if q.story}
              {#each q.story.lines as line, i (i)}
                <p class="mt-1 text-[11px] text-ink-300">{line}</p>
              {/each}
            {/if}
            {#if q.result}
              <p class="mt-1 text-[11px] text-ink-400">
                Delivered: {lootText(q.result.objective) || 'nothing'}
                {#if q.result.bonus.length}
                  · Bonus: {lootText(q.result.bonus)}
                {/if}
              </p>
              {#if q.result.heroLevelUps.length}
                <p class="mt-1 text-[11px] text-jade-300">{q.result.heroLevelUps.join(' · ')}</p>
              {/if}
            {/if}
          </div>
        {/each}
      </div>
    </div>
  {/if}
</section>
