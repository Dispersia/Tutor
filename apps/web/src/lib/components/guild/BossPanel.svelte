<script lang="ts">
  import type { ItemDTO } from '#lib/skills'
  import type { Grade, Instance } from '#lib/exercises'
  import { ACCENT, accentStyle } from '#lib/theme'
  import { combatTimeLimitMs } from '#lib/combat'
  import {
    hitGuildBoss,
    leaveGuildBoss,
    startGuildBoss,
    type BossEncounterDTO,
    type BossFightStateDTO,
    type BossRewardDTO,
    type GuildView,
  } from '#lib/guild'
  import BossLadder from './BossLadder.svelte'
  import BossFightView from './BossFightView.svelte'
  import BossOutcomeView from './BossOutcomeView.svelte'

  interface Props {
    data: GuildView
    itemMap: Map<string, ItemDTO>
    onRefresh: () => Promise<void>
  }

  let { data, itemMap, onRefresh }: Props = $props()

  const REVEAL_MS = 1000

  let encounter = $state<BossEncounterDTO | null>(null)
  let instance = $state<Instance | null>(null)
  let outcome = $state<'ongoing' | 'won' | 'lost' | null>(null)
  let reward = $state<BossRewardDTO | null>(null)
  let finalState = $state<BossFightStateDTO | null>(null)
  let result = $state<Grade | null>(null)
  let history = $state<BossEncounterDTO['history']>([])
  let busy = $state(false)
  let error = $state('')
  let selectedBossId = $state('')
  let contract = $state('standard')
  let party = $state<string[]>([])
  let inFight = $state(false)
  let finished = $state(false)
  let reveal = $state<{ correct: boolean; expected: string | null; question: string } | null>(null)
  let pendingInstance = $state<Instance | null>(null)
  let revealTimer: ReturnType<typeof setTimeout> | undefined
  let revealSeq = 0
  let timerStarted = $state(false)
  let deadline = $state(0)
  let now = $state(Date.now())
  let timeoutFired = $state(false)
  let lastPartySig = ''

  const board = $derived(data.boss)
  const selectedBoss = $derived(
    board.bosses.find((b) => b.id === selectedBossId) ??
      board.bosses.find((b) => b.unlocked) ??
      board.bosses[0] ??
      null,
  )
  const fightState = $derived(
    outcome === 'won' || outcome === 'lost' ? finalState : (encounter?.state ?? finalState),
  )
  const preview = $derived(outcome === 'ongoing' ? (encounter?.preview ?? []) : [])
  const action = $derived(outcome === 'ongoing' ? (encounter?.action ?? null) : null)
  const timeLimitMs = $derived(combatTimeLimitMs(instance?.sentence))
  const timeLeft = $derived(Math.max(0, deadline - now))
  const timeLeftSec = $derived(Math.ceil(timeLeft / 1000))
  const timePct = $derived(
    deadline > 0 ? Math.max(0, Math.min(100, (timeLeft / timeLimitMs) * 100)) : 0,
  )

  $effect(() => {
    if (finished || inFight) return
    encounter = board.encounter
    instance = board.instance
    if (encounter) {
      finalState = encounter.state
      history = encounter.history
      outcome = 'ongoing'
      inFight = true
    }
  })

  $effect(() => {
    const sig = `${board.heroes.map((h) => `${h.id}:${h.status}:${h.active}`).join('|')}`
    if (sig === lastPartySig) return
    lastPartySig = sig
    if (!party.length) {
      party = board.heroes
        .filter((h) => h.active && h.status === 'idle')
        .slice(0, 3)
        .map((h) => h.id)
    }
  })

  $effect(() => {
    if (selectedBossId || !board.bosses.length) return
    selectedBossId = board.bosses.find((b) => b.unlocked)?.id ?? board.bosses[0]!.id
  })

  $effect(() => {
    if (!timerStarted) return
    const timer = setInterval(() => (now = Date.now()), 100)
    return () => clearInterval(timer)
  })

  $effect(() => {
    if (!timerStarted || deadline === 0 || timeoutFired) return
    if (now < deadline) return
    timeoutFired = true
    if (busy) return
    void submit(null, true)
  })

  function startTimer() {
    now = Date.now()
    deadline = now + timeLimitMs
    timeoutFired = false
    timerStarted = true
  }

  function stopTimer() {
    timerStarted = false
    deadline = 0
    timeoutFired = false
  }

  function toggleParty(id: string) {
    if (party.includes(id)) party = party.filter((x) => x !== id)
    else if (party.length < 3) party = [...party, id]
  }

  function itemLabel(id: string): string {
    const item = itemMap.get(id)
    return item ? `${item.icon} ${item.name}` : id.replaceAll('_', ' ')
  }

  function applyStart(r: Awaited<ReturnType<typeof startGuildBoss>>) {
    finished = false
    inFight = true
    encounter = r.encounter
    instance = r.instance
    finalState = r.state
    outcome = 'ongoing'
    reward = null
    result = null
    history = r.encounter?.history ?? []
    reveal = null
    stopTimer()
  }

  async function startFight() {
    if (!selectedBoss || busy) return
    if (!party.length) {
      error = 'pick at least one ready hero'
      return
    }
    busy = true
    error = ''
    try {
      applyStart(await startGuildBoss(selectedBoss.id, contract, party))
      await onRefresh()
    } catch (e) {
      error = (e as Error).message
    } finally {
      busy = false
    }
  }

  function clearReveal() {
    clearTimeout(revealTimer)
    revealSeq += 1
    reveal = null
    pendingInstance = null
  }

  function completeFight() {
    instance = null
    encounter = null
    inFight = false
    finished = true
    stopTimer()
    void onRefresh()
  }

  function scheduleAdvance(terminal: boolean) {
    const seq = ++revealSeq
    clearTimeout(revealTimer)
    revealTimer = setTimeout(() => {
      if (seq !== revealSeq) return
      reveal = null
      if (terminal) return completeFight()
      instance = pendingInstance
      pendingInstance = null
      if (instance) startTimer()
      else stopTimer()
    }, REVEAL_MS)
  }

  type HitResponse = Awaited<ReturnType<typeof hitGuildBoss>>

  function applyHit(r: HitResponse): boolean {
    result = r.result
    finalState = r.state
    outcome = r.outcome
    reward = r.reward
    history = r.history
    stopTimer()
    reveal = {
      correct: r.result.correct,
      expected: r.result.expected ?? null,
      question: instance?.prompt ?? '',
    }
    pendingInstance = r.instance
    const ongoing = r.outcome === 'ongoing' && Boolean(r.encounter)
    if (ongoing && r.encounter) encounter = r.encounter
    return ongoing
  }

  async function submit(answer: unknown, timedOut = false) {
    if (!instance || busy || reveal || !encounter) return
    busy = true
    error = ''
    try {
      const r = await hitGuildBoss({
        exerciseId: instance.exerciseId,
        cardId: instance.cardId,
        answer,
        timedOut,
      })
      scheduleAdvance(!applyHit(r))
    } catch (e) {
      error = (e as Error).message
      stopTimer()
    } finally {
      busy = false
    }
  }

  function resetFight() {
    stopTimer()
    clearReveal()
    encounter = null
    instance = null
    finalState = null
    outcome = null
    reward = null
    result = null
    history = []
    inFight = false
    finished = false
  }

  async function leave() {
    if (busy) return
    busy = true
    error = ''
    try {
      await leaveGuildBoss()
      resetFight()
      await onRefresh()
    } catch (e) {
      error = (e as Error).message
    } finally {
      busy = false
    }
  }

  function returnToLadder() {
    resetFight()
    void onRefresh()
  }
</script>

<section class="panel mt-2 p-2.5" style={accentStyle(ACCENT.ember)} aria-label="Boss ladder">
  <div class="flex flex-wrap items-baseline justify-between gap-2">
    <h2 class="eyebrow" style="color: var(--accent)">Boss ladder</h2>
    <span class="text-xs text-ink-400">
      {board.reviewCount} review cards ready · answer a card for each hero turn
    </span>
  </div>

  {#if error}
    <p class="mt-2 text-xs text-ember-300" role="alert">{error}</p>
  {/if}

  {#if fightState && (outcome === 'won' || outcome === 'lost')}
    <BossOutcomeView
      {fightState}
      {outcome}
      {reward}
      {history}
      {itemLabel}
      onReturn={returnToLadder}
    />
  {:else if fightState && inFight}
    <BossFightView
      {fightState}
      {preview}
      {action}
      {reveal}
      {instance}
      {busy}
      {timerStarted}
      {timeLeftSec}
      {timePct}
      {result}
      onStart={startTimer}
      onSubmit={submit}
      onLeave={leave}
    />
  {:else}
    <BossLadder
      {board}
      {selectedBoss}
      {selectedBossId}
      {contract}
      {party}
      {busy}
      {itemLabel}
      onSelectBoss={(id) => (selectedBossId = id)}
      onToggleParty={toggleParty}
      onContract={(id) => (contract = id)}
      onStart={startFight}
    />
  {/if}
</section>
